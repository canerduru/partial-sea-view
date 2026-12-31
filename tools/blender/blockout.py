"""
Headless Blender script to generate the strictly grey M1 blockout scene.
Outputs public/assets/blockout.glb (Y-up for three.js) with final object
names and ANCHOR_* empties derived from reference/blender/build_scene.py.

Run via:
  npm run assets
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector, noise

random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "assets")
os.makedirs(OUT_DIR, exist_ok=True)
OUT_GLB = os.path.join(OUT_DIR, "blockout.glb")

scene = bpy.context.scene
col = scene.collection

# Single neutral grey material for all M1 blockout meshes.
MAT_GREY = bpy.data.materials.new("MAT_grey")
if MAT_GREY.node_tree is None:
    MAT_GREY.use_nodes = True
bsdf = MAT_GREY.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.42, 0.42, 0.42, 1.0)
bsdf.inputs["Roughness"].default_value = 0.85
bsdf.inputs["Metallic"].default_value = 0.0

# Scene layout constants (Blender Z-up; matches reference/blender/build_scene.py).
CP = Vector((-4.6, -14.2, 7.7))
CT = Vector((0.7, 0.0, 7.15))
CM = (
    Matrix.Translation(CP)
    @ (CT - CP).to_track_quat("-Z", "Y").to_matrix().to_4x4()
)

# Hotel grid constants.
NB = 9
NF = 5
BW = 3.3
FH = 3.05
DEP = 5.2
X0 = -NB * BW / 2.0 + 0.6  # -14.25
HOTEL_X1 = X0 + NB * BW    # +15.45

# Breakable wall opening bounds (Blender Z-up).
WALL_X0 = -4.8
WALL_X1 = 8.0   # width 12.8 m
WALL_Z0 = 3.05
WALL_Z1 = 11.05 # height 8.0 m
WALL_Y = 0.11


class MeshBuilder:
    def __init__(self) -> None:
        self.verts: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []

    def add_box(self, center, dims, matrix: Matrix | None = None) -> None:
        dx, dy, dz = dims
        cx, cy, cz = center
        i = len(self.verts)
        corners = (
            (-0.5, -0.5, -0.5),
            (0.5, -0.5, -0.5),
            (0.5, 0.5, -0.5),
            (-0.5, 0.5, -0.5),
            (-0.5, -0.5, 0.5),
            (0.5, -0.5, 0.5),
            (0.5, 0.5, 0.5),
            (-0.5, 0.5, 0.5),
        )
        for sx, sy, sz in corners:
            p = Vector((cx + sx * dx, cy + sy * dy, cz + sz * dz))
            if matrix is not None:
                p = matrix @ p
            self.verts.append((p.x, p.y, p.z))
        self.faces.extend(
            [
                (i, i + 3, i + 2, i + 1),
                (i + 4, i + 5, i + 6, i + 7),
                (i, i + 1, i + 5, i + 4),
                (i + 1, i + 2, i + 6, i + 5),
                (i + 2, i + 3, i + 7, i + 6),
                (i + 3, i, i + 4, i + 7),
            ]
        )

    def add_box_bounds(
        self, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float
    ) -> None:
        if x1 - x0 <= 1e-4 or y1 - y0 <= 1e-4 or z1 - z0 <= 1e-4:
            return
        self.add_box(
            ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
            (x1 - x0, y1 - y0, z1 - z0),
        )

    def add_box_minus_cutout(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        z0: float,
        z1: float,
        cx0: float = WALL_X0,
        cx1: float = WALL_X1,
        cz0: float = WALL_Z0,
        cz1: float = WALL_Z1,
    ) -> None:
        """Adds an axis-aligned box with the [cx0..cx1, cz0..cz1] opening carved out."""
        # No overlap with cutout.
        if x1 <= cx0 or x0 >= cx1 or z1 <= cz0 or z0 >= cz1:
            self.add_box_bounds(x0, x1, y0, y1, z0, z1)
            return

        # Left segment.
        if x0 < cx0:
            self.add_box_bounds(x0, cx0, y0, y1, z0, z1)
        # Right segment.
        if x1 > cx1:
            self.add_box_bounds(cx1, x1, y0, y1, z0, z1)
        # Middle horizontal span split below/above cutout.
        mx0 = max(x0, cx0)
        mx1 = min(x1, cx1)
        if z0 < cz0:
            self.add_box_bounds(mx0, mx1, y0, y1, z0, cz0)
        if z1 > cz1:
            self.add_box_bounds(mx0, mx1, y0, y1, cz1, z1)

    def add_cylinder(
        self, p0, p1, radius: float, segments: int = 10, matrix: Matrix | None = None
    ) -> None:
        p0_v = Vector(p0)
        p1_v = Vector(p1)
        delta = p1_v - p0_v
        length = delta.length
        if length < 1e-4:
            return
        mid = (p0_v + p1_v) * 0.5
        rot = delta.to_track_quat("Z", "Y").to_matrix().to_4x4()
        xf = Matrix.Translation(mid) @ rot
        if matrix is not None:
            xf = matrix @ xf

        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segments,
            radius1=radius,
            radius2=radius,
            depth=length,
        )
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        self._append_bmesh(bm)
        bm.free()

    def add_cone(
        self,
        center,
        r_bottom: float,
        r_top: float,
        height: float,
        segments: int = 12,
        matrix: Matrix | None = None,
    ) -> None:
        xf = Matrix.Translation(Vector(center))
        if matrix is not None:
            xf = matrix @ xf
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segments,
            radius1=r_bottom,
            radius2=r_top,
            depth=height,
        )
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        self._append_bmesh(bm)
        bm.free()

    def add_icosphere(
        self, center, radius: float, subdivisions: int = 1, scale=(1.0, 1.0, 1.0), matrix: Matrix | None = None
    ) -> None:
        xf = (
            Matrix.Translation(Vector(center))
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        )
        if matrix is not None:
            xf = matrix @ xf
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        self._append_bmesh(bm)
        bm.free()

    def add_quad(self, a, b, c, d) -> None:
        i = len(self.verts)
        self.verts.extend([tuple(a), tuple(b), tuple(c), tuple(d)])
        self.faces.append((i, i + 1, i + 2, i + 3))

    def add_tri(self, a, b, c) -> None:
        i = len(self.verts)
        self.verts.extend([tuple(a), tuple(b), tuple(c)])
        self.faces.append((i, i + 1, i + 2))

    def add_grid(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        nx: int,
        ny: int,
        zf,
    ) -> None:
        base = len(self.verts)
        for j in range(ny + 1):
            y = y0 + (y1 - y0) * j / ny
            for i in range(nx + 1):
                x = x0 + (x1 - x0) * i / nx
                self.verts.append((x, y, zf(x, y)))
        for j in range(ny):
            for i in range(nx):
                a = base + j * (nx + 1) + i
                self.faces.append((a, a + 1, a + nx + 2, a + nx + 1))

    def _append_bmesh(self, bm: bmesh.types.BMesh) -> None:
        bm.verts.index_update()
        base = len(self.verts)
        self.verts.extend([tuple(v.co) for v in bm.verts])
        self.faces.extend([tuple(base + v.index for v in f.verts) for f in bm.faces])

    def to_object(self, name: str, smooth: bool = False) -> bpy.types.Object:
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        me.materials.append(MAT_GREY)
        if smooth:
            me.shade_smooth()
        me.update()
        obj = bpy.data.objects.new(name, me)
        col.objects.link(obj)
        return obj


def add_empty(name: str, matrix: Matrix, parent: bpy.types.Object | None = None) -> bpy.types.Object:
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.5
    col.objects.link(e)
    if parent is not None:
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.matrix_basis = matrix
    else:
        e.matrix_world = matrix
    return e


def ridge(x: float, y: float, sd: float) -> float:
    s = 0.0
    a = 1.0
    fq = 1.0
    t = 0.0
    for _ in range(5):
        s += a * max(0.0, 1.0 - abs(noise.noise(Vector((x * fq + sd, y * fq, sd * 1.7))) * 2.0)) ** 1.5
        t += a
        a *= 0.5
        fq *= 2.05
    return s / t


# ---------------------------------------------------------------------------
# 1. HOTEL_facade (5-story hotel cleanly surrounding the breakable cutout)
# ---------------------------------------------------------------------------
hotel = MeshBuilder()
balconies = MeshBuilder()

for f in range(NF):
    z = f * FH
    top = z + FH - 0.24
    # Slab: keep f=0 slab (z=2.81..3.05) solid underneath the cutout so debris piles on it.
    hotel.add_box_minus_cutout(
        X0 - 0.2,
        HOTEL_X1 + 0.2,
        -1.25,
        DEP,
        top,
        z + FH,
        WALL_X0,
        WALL_X1,
        WALL_Z0 + 0.01,
        WALL_Z1,
    )

    # Bay dividing walls (skip inside cutout so opening stays completely clear).
    for b in range(NB + 1):
        bx = X0 + b * BW
        y_start = -1.2 if b % 2 == 0 else 0.0
        hotel.add_box_minus_cutout(bx - 0.12, bx + 0.12, y_start, DEP, z, top)

    for b in range(NB):
        bx = X0 + b * BW
        cx = bx + BW * 0.5
        # Rear room wall (carved cleanly out behind breakable opening).
        hotel.add_box_minus_cutout(bx + 0.12, bx + BW - 0.12, DEP - 0.2, DEP, z, top)

        # Front facade piers & lintel around recessed sliding door.
        wx0, wx1, wz1 = bx + 0.72, bx + BW - 0.72, z + 2.25
        hotel.add_box_minus_cutout(bx + 0.12, wx0, 0.0, 0.22, z, top)
        hotel.add_box_minus_cutout(wx1, bx + BW - 0.12, 0.0, 0.22, z, top)
        hotel.add_box_minus_cutout(wx0, wx1, 0.0, 0.22, wz1, top)

        # Determine if this bay is clear of the breakable opening.
        in_cutout_x = (bx + BW) > WALL_X0 and bx < WALL_X1
        in_cutout_z = (z + FH) > WALL_Z0 and z < WALL_Z1
        if in_cutout_x and in_cutout_z:
            # Skip static window/railing props inside the breakable wall area.
            continue

        # Recessed window glass/frame block on intact bays.
        hotel.add_box_bounds(wx0, wx1, 0.11, 0.16, z + 0.04, wz1 - 0.04)

        # Balcony railing (top rail + bottom bar + end/mid posts).
        rail_z = z + 1.02
        balconies.add_box((cx, -1.18, rail_z), (BW - 0.06, 0.06, 0.05))
        balconies.add_box((cx, -1.18, z + 0.10), (BW - 0.06, 0.04, 0.04))
        for p_idx in range(3):
            px = bx + 0.08 + p_idx * (BW - 0.16) / 2.0
            balconies.add_box((px, -1.18, z + 0.56), (0.04, 0.04, 0.90))

        # Finished-hotel details (all grey in M1): towels, AC boxes, awnings.
        if random.random() < 0.48:
            towel_count = random.choice((1, 2))
            for q in range(towel_count):
                hx = bx + 0.55 + q * 1.15
                t_len = random.uniform(0.58, 0.82)
                balconies.add_box(
                    (hx, -1.24, rail_z - t_len * 0.5 + 0.02),
                    (0.62, 0.04, t_len),
                )
        if random.random() < 0.52:
            ac_x = bx + BW - 0.62
            ac_z = z + (2.36 if random.random() < 0.5 else 0.44)
            balconies.add_box((ac_x, -0.20, ac_z), (0.82, 0.30, 0.56))
        if random.random() < 0.36:
            awning_xf = (
                Matrix.Translation((cx, -0.65, z + 2.48))
                @ Euler((math.radians(-21), 0.0, 0.0)).to_matrix().to_4x4()
            )
            balconies.add_box((0.0, 0.0, 0.0), (BW - 0.55, 1.32, 0.05), awning_xf)

# Roof parapet.
zt = NF * FH
hotel.add_box_bounds(X0 - 0.2, HOTEL_X1 + 0.2, -1.25, -1.05, zt, zt + 0.6)

# Keep a simple balcony seat silhouette on the left intact ledge.
balconies.add_box((-4.6, 2.6, 6.42), (1.7, 0.85, 0.4))
balconies.add_box((-4.6, 2.98, 6.75), (1.7, 0.22, 0.7))

hotel.to_object("HOTEL_facade")
balconies.to_object("HOTEL_balconies")

# ---------------------------------------------------------------------------
# 2. Foreground balcony frame, shutter, and plant (camera space via CM)
# ---------------------------------------------------------------------------
fg_wall = MeshBuilder()
fg_wall.add_box((-1.62, 0.0, -1.72), (0.50, 3.20, 0.50), CM)
fg_wall.add_box((0.0, -1.00, -1.72), (4.20, 0.30, 0.62), CM)
fg_wall.to_object("BALCONY_wall")

shutter = MeshBuilder()
shutter.add_box((-1.33, 0.10, -1.60), (0.07, 2.20, 0.10), CM)
shutter.add_box((-1.035, 0.10, -1.58), (0.055, 2.20, 0.05), CM)
for i in range(16):
    sy = -0.80 + i * (1.74 / 15.0)
    slat_xf = (
        CM
        @ Matrix.Translation((-1.18, sy, -1.58))
        @ Euler((0.6, 0.0, 0.0)).to_matrix().to_4x4()
    )
    shutter.add_box((0.0, 0.0, 0.0), (0.25, 0.055, 0.014), slat_xf)
shutter.to_object("BALCONY_shutter")

plant = MeshBuilder()
pot_xf = CM @ Matrix.Translation((-1.02, -0.88, -1.62)) @ Euler((math.radians(90), 0.0, 0.0)).to_matrix().to_4x4()
plant.add_cone((0.0, 0.0, 0.0), 0.09, 0.135, 0.19, segments=12, matrix=pot_xf)
# Simplified bougainvillea canopy blobs framing the bottom-left corner
# strictly left of the breakable wall (fx + rad * sx <= -0.72 at z = -1.60).
foliage_offsets = (
    (-1.00, -0.70, -1.60, 0.115, (1.1, 0.9, 0.9)),
    (-1.12, -0.57, -1.58, 0.115, (1.2, 1.0, 0.85)),
    (-0.92, -0.60, -1.60, 0.105, (1.1, 0.95, 0.85)),
    (-0.84, -0.68, -1.62, 0.095, (1.2, 0.85, 0.85)),
    (-1.00, -0.45, -1.58, 0.105, (1.0, 1.0, 0.8)),
    (-0.88, -0.48, -1.59, 0.098, (1.1, 0.9, 0.85)),
    (-0.82, -0.78, -1.63, 0.080, (1.2, 0.8, 0.8)),
    (-1.16, -0.74, -1.60, 0.105, (1.0, 1.0, 0.85)),
    (-1.06, -0.34, -1.57, 0.085, (1.0, 0.9, 0.8)),
    (-0.94, -0.80, -1.60, 0.100, (1.1, 0.85, 0.85)),
    (-0.86, -0.58, -1.61, 0.075, (1.0, 0.9, 0.8)),
    (-1.08, -0.84, -1.60, 0.092, (1.0, 0.8, 0.8)),
)
for fx, fy, fz, rad, sc in foliage_offsets:
    plant.add_icosphere((fx, fy, fz), rad, subdivisions=1, scale=sc, matrix=CM)
plant.to_object("BALCONY_plant")

# ---------------------------------------------------------------------------
# 3. Beach, umbrellas, cypresses, sea, islands
# ---------------------------------------------------------------------------
beach = MeshBuilder()
beach.add_grid(
    -90.0,
    90.0,
    -10.0,
    32.0,
    24,
    8,
    lambda x, y: -0.05 if y < 18.0 else -0.05 - (y - 18.0) * 0.075,
)
beach.to_object("BEACH_sand")

props = MeshBuilder()
umbrella_coords = (
    (5.4, 20.2),
    (8.4, 20.7),
    (11.6, 20.1),
    (14.8, 20.7),
    (2.2, 20.5),
    (18.0, 20.4),
    (7.0, 23.2),
    (10.2, 23.4),
    (13.2, 23.1),
)
for ux, uy in umbrella_coords:
    props.add_cylinder((ux, uy, -0.3), (ux, uy, 2.2), 0.035, segments=6)
    props.add_cone((ux, uy, 2.02), 1.44, 0.06, 0.62, segments=8)
    for sx in (-0.8, 0.8):
        props.add_box((ux + sx, uy - 0.2, 0.12), (0.60, 1.35, 0.08))
        bed_xf = (
            Matrix.Translation((ux + sx, uy - 1.05, 0.32))
            @ Euler((-0.7, 0.0, 0.0)).to_matrix().to_4x4()
        )
        props.add_box((0.0, 0.0, 0.0), (0.60, 0.70, 0.08), bed_xf)

for cx, cy, ch in ((1.2, 17.0, 5.6), (15.6, 17.0, 6.6), (17.0, 18.0, 5.0)):
    props.add_cylinder((cx, cy, -0.1), (cx, cy, 0.6), 0.16, segments=6)
    props.add_cone((cx, cy, 0.5 + ch * 0.5), 0.72, 0.08, ch, segments=8)
props.to_object("BEACH_props")

sea = MeshBuilder()
sea.add_grid(-1500.0, 1500.0, 20.0, 3000.0, 2, 2, lambda x, y: -0.6)
sea.to_object("SEA_plane")

islands = MeshBuilder()
for icx, icy, iw, ih, isd in (
    (-190.0, 1050.0, 520.0, 175.0, 1.3),
    (520.0, 1250.0, 560.0, 150.0, 4.1),
    (150.0, 1700.0, 900.0, 170.0, 7.7),
):
    def island_z(x: float, y: float, cx=icx, cy=icy, w=iw, h=ih, sd=isd) -> float:
        d = math.hypot((x - cx) / w, (y - cy) / (w * 0.55))
        e = max(0.0, 1.0 - d)
        return -3.0 + h * (e ** 0.85) * (0.35 + 1.0 * ridge(x / w * 1.5, y / w * 1.5, sd))

    islands.add_grid(
        icx - iw, icx + iw, icy - iw * 0.55, icy + iw * 0.55, 24, 12, island_z
    )
islands.to_object("ISLANDS_mesh", smooth=True)

# ---------------------------------------------------------------------------
# 4. Gulet hero boat + distant boat silhouettes
# ---------------------------------------------------------------------------
gulet = MeshBuilder()
gulet.add_box((0.5, 0.0, 0.55), (10.6, 2.8, 1.45))
# Tapered bow block.
gulet.add_cone(
    (6.7, 0.0, 0.72),
    1.15,
    0.15,
    2.4,
    segments=6,
    matrix=Euler((0.0, math.radians(90), 0.0)).to_matrix().to_4x4(),
)
gulet.add_box((-1.9, 0.0, 1.55), (3.4, 1.85, 0.82))
gulet.add_box((-4.0, 0.0, 2.75), (1.9, 2.0, 0.08))
# Masts and booms.
gulet.add_cylinder((-0.6, 0.0, 0.8), (-0.72, 0.0, 10.2), 0.08, segments=8)
gulet.add_cylinder((3.0, 0.0, 0.8), (2.88, 0.0, 9.2), 0.08, segments=8)
gulet.add_cylinder((-0.6, 0.0, 2.15), (-4.95, 0.0, 2.22), 0.06, segments=6)
gulet.add_cylinder((3.0, 0.0, 2.20), (-0.35, 0.0, 2.26), 0.06, segments=6)
gulet.add_cylinder((5.4, 0.0, 1.9), (7.7, 0.0, 2.75), 0.06, segments=6)
# Three crisp triangular sails.
gulet.add_tri((-0.75, 0.0, 2.25), (-0.72, 0.0, 9.9), (-4.75, 0.0, 2.35))
gulet.add_tri((2.86, 0.0, 2.30), (2.90, 0.0, 8.8), (-0.25, 0.0, 2.40))
gulet.add_tri((7.55, 0.0, 2.85), (3.05, 0.0, 9.0), (4.75, -0.15, 2.30))

gulet_obj = gulet.to_object("GULET_hull")
gulet_obj.location = (24.0, 58.0, -0.62)
gulet_obj.scale = (1.32, 1.32, 1.32)
gulet_obj.rotation_euler = (math.radians(4.0), 0.0, math.radians(-8.0))

distant = MeshBuilder()
for dx, dy, ds in ((95.0, 330.0, 3.2), (210.0, 520.0, 3.4), (16.0, 620.0, 3.4)):
    distant.add_quad(
        (dx - 1.0 * ds, dy, -0.6),
        (dx + 1.2 * ds, dy, -0.6 + 0.25 * ds),
        (dx + 1.1 * ds, dy, -0.6 + 0.5 * ds),
        (dx - 1.1 * ds, dy, -0.6 + 0.45 * ds),
    )
    distant.add_tri(
        (dx - 0.1 * ds, dy, -0.6 + 0.6 * ds),
        (dx - 0.1 * ds, dy, -0.6 + 3.6 * ds),
        (dx - 1.1 * ds, dy, -0.6 + 0.7 * ds),
    )
    distant.add_tri(
        (dx + 0.05 * ds, dy, -0.6 + 3.3 * ds),
        (dx + 1.1 * ds, dy, -0.6 + 0.6 * ds),
        (dx + 0.05 * ds, dy, -0.6 + 0.6 * ds),
    )
distant.to_object("BOATS_distant")

# ---------------------------------------------------------------------------
# 5. Standalone hammer + simple hand/forearm at local origin (mounted in code)
# ---------------------------------------------------------------------------
hammer = MeshBuilder()
hammer.add_cylinder((0.0, 0.0, -0.26), (0.0, 0.0, 0.62), 0.022, segments=10)
hammer.add_cylinder((-0.135, 0.0, 0.57), (0.135, 0.0, 0.57), 0.048, segments=8)
# Simplified gloved fist + forearm cylinder.
hammer.add_icosphere((0.02, -0.01, -0.03), 0.068, subdivisions=1, scale=(1.15, 0.95, 1.35))
hammer.add_cylinder((0.08, 0.05, -0.10), (0.34, 0.25, -0.82), 0.062, segments=8)
hammer_obj = hammer.to_object("HAMMER_model")
hammer_obj.location = (0.0, 0.0, 0.0)

# ---------------------------------------------------------------------------
# 6. ANCHOR_* empties (single source of truth for game code)
# ---------------------------------------------------------------------------
anchor_cam = add_empty("ANCHOR_camera", CM)
add_empty("ANCHOR_camera_target", Matrix.Translation(CT))
add_empty("ANCHOR_wall_origin", Matrix.Translation((WALL_X0, WALL_Y, WALL_Z0)))
add_empty("ANCHOR_wall_extent", Matrix.Translation((WALL_X1, WALL_Y, WALL_Z1)))
add_empty("ANCHOR_debris_floor", Matrix.Translation((1.6, 1.975, WALL_Z0)))
add_empty("ANCHOR_gulet_path_01", Matrix.Translation((-22.0, 58.0, -0.62)))
add_empty("ANCHOR_gulet_path_02", Matrix.Translation((74.0, 58.0, -0.62)))

hammer_local_xf = (
    Matrix.Translation((0.74, -0.52, -1.62))
    @ Euler((math.radians(-14.0), math.radians(-30.0), math.radians(-30.0))).to_matrix().to_4x4()
)
add_empty("ANCHOR_hammer", hammer_local_xf, parent=anchor_cam)

# Count triangles across all meshes.
total_tris = 0
for obj in bpy.data.objects:
    if obj.type == "MESH":
        obj.data.calc_loop_triangles()
        total_tris += len(obj.data.loop_triangles)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=False,
    export_yup=True,
    export_materials="EXPORT",
)

size_bytes = os.path.getsize(OUT_GLB)
print(
    f"BLOCKOUT_OK path={OUT_GLB} tris={total_tris} "
    f"bytes={size_bytes} kb={size_bytes / 1024:.1f}"
)
