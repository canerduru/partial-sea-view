"""
Headless Blender script to generate the dressed M5 Aegean scene.
Outputs public/assets/scene.glb (Y-up for three.js), preserving every exact
object name, bound, and ANCHOR_* empty locked in docs/LAYOUT.md.

Fixes relative to reference/target-look.png:
- Real 0.85 m recessed room interiors + pleated curtains behind window glass.
- Refined bougainvillea strictly left of x <= -0.73 at z = -1.60 in camera space.
- Refined gloved hand/forearm + chamfered octagonal steel hammer head at (0, 0, 0.57).
- Balanced triangle budget (< 45,000 tris) for 60 fps desktop / 30 fps mobile.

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
OUT_GLB = os.path.join(OUT_DIR, "scene.glb")

scene = bpy.context.scene
col = scene.collection

# Palette matched to reference/blender/build_scene.py.
PAL = {
    "wall": "#d6cab4",
    "slab": "#b9b0a1",
    "core": "#8f8a82",
    "brick": "#94583f",
    "mortar": "#a79f94",
    "inner1": "#a9c4bd",
    "inner2": "#dcb79c",
    "inner3": "#d9cfae",
    "tile": "#a8674a",
    "rail": "#ece9e2",
    "dark": "#1c2328",
    "glass": "#244554",
    "frame": "#e9e6de",
    "ac": "#dcdad3",
    "acg": "#4a5055",
    "rebar": "#5e3221",
    "white": "#eceae4",
    "blue": "#3d7fc2",
    "terra": "#a9583a",
    "bract": "#d92478",
    "leaf": "#3d6b2e",
    "cyp": "#2b4a2b",
    "sand": "#dcc79a",
    "grass": "#7a8a4a",
    "steel": "#8d9499",
    "wood": "#a9773f",
    "glove": "#b58a45",
    "glove2": "#2b3238",
    "sleeve": "#7e8d9c",
    "hull": "#74401f",
    "deck": "#b98a52",
    "sail": "#f3efe4",
    "red": "#b8262c",
    "isl": "#6f7a5c",
    "beige": "#d8c7a3",
    "c0": "#d9cdb2",
    "c1": "#a9574a",
    "c2": "#5f8697",
    "rope": "#cbbf9f",
    "sea": "#0f82b8",
    "seat": "#7d2f4c",
    "t0": "#3a6ea8",
    "t1": "#c9a13e",
    "t2": "#7fae9b",
    "t3": "#c25a74",
}

MATS: dict[str, bpy.types.Material] = {}


def srgb_to_linear(hex_str: str) -> tuple[float, float, float, float]:
    c = [int(hex_str[i : i + 2], 16) / 255.0 for i in (1, 3, 5)]
    lin = [
        (x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
        for x in c
    ]
    return (lin[0], lin[1], lin[2], 1.0)


# Map detailed palette keys -> compact shader-kind material groups (cuts draw calls ~3x!).
MAT_GROUP: dict[str, tuple[str, float, float]] = {
    "wall": ("m_plaster", 0.90, 0.0),
    "inner1": ("m_plaster", 0.90, 0.0),
    "inner2": ("m_plaster", 0.90, 0.0),
    "inner3": ("m_plaster", 0.90, 0.0),
    "slab": ("m_concrete", 0.93, 0.0),
    "core": ("m_concrete", 0.93, 0.0),
    "mortar": ("m_concrete", 0.93, 0.0),
    "terra": ("m_concrete", 0.93, 0.0),
    "white": ("m_metal", 0.50, 0.06),
    "rail": ("m_metal", 0.50, 0.06),
    "frame": ("m_metal", 0.50, 0.06),
    "ac": ("m_metal", 0.50, 0.06),
    "acg": ("m_metal", 0.50, 0.06),
    "blue": ("m_metal", 0.50, 0.06),
    "tile": ("m_metal", 0.50, 0.06),
    "rebar": ("m_metal", 0.50, 0.06),
    "dark": ("m_metal", 0.50, 0.06),
    "beige": ("m_cloth", 0.95, 0.0),
    "c0": ("m_cloth", 0.95, 0.0),
    "c1": ("m_cloth", 0.95, 0.0),
    "c2": ("m_cloth", 0.95, 0.0),
    "t0": ("m_cloth", 0.95, 0.0),
    "t1": ("m_cloth", 0.95, 0.0),
    "t2": ("m_cloth", 0.95, 0.0),
    "t3": ("m_cloth", 0.95, 0.0),
    "seat": ("m_cloth", 0.95, 0.0),
    "red": ("m_cloth", 0.95, 0.0),
    "sleeve": ("m_cloth", 0.95, 0.0),
    "wood": ("m_wood", 0.54, 0.0),
    "deck": ("m_wood", 0.54, 0.0),
    "rope": ("m_wood", 0.54, 0.0),
    "leaf": ("m_foliage", 0.68, 0.0),
    "bract": ("m_foliage", 0.68, 0.0),
    "cyp": ("m_foliage", 0.68, 0.0),
    "sand": ("m_sand", 0.92, 0.0),
    "grass": ("m_sand", 0.92, 0.0),
    "glove": ("m_leather", 0.78, 0.0),
    "glove2": ("m_leather", 0.78, 0.0),
    "glass": ("glass", 0.08, 0.35),
    "steel": ("steel", 0.36, 0.86),
    "hull": ("hull", 0.28, 0.0),
    "sail": ("sail", 0.90, 0.0),
    "isl": ("isl", 0.98, 0.0),
    "sea": ("sea", 0.15, 0.0),
}


def get_mat(group_name: str, rough: float, metal: float, default_hex: str = "#ffffff") -> bpy.types.Material:
    if group_name not in MATS:
        mat = bpy.data.materials.new(group_name)
        if mat.node_tree is None:
            mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = srgb_to_linear(default_hex)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        MATS[group_name] = mat
    return MATS[group_name]


# Locked layout constants (docs/LAYOUT.md — Blender Z-up).
CP = Vector((-4.6, -14.2, 7.7))
CT = Vector((0.7, 0.0, 7.15))
CM = (
    Matrix.Translation(CP)
    @ (CT - CP).to_track_quat("-Z", "Y").to_matrix().to_4x4()
)

NB = 9
NF = 5
BW = 3.3
FH = 3.05
DEP = 5.2
X0 = -NB * BW / 2.0 + 0.6  # -14.25
HOTEL_X1 = X0 + NB * BW    # +15.45

WALL_X0 = -4.8
WALL_X1 = 8.0
WALL_Z0 = 3.05
WALL_Z1 = 11.05
WALL_Y = 0.11


class MultiMeshBuilder:
    """Builds a single multi-material Blender object with per-face material & UV."""

    def __init__(self) -> None:
        self.verts: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.face_mats: list[str] = []
        self.face_uvs: list[list[tuple[float, float]] | None] = []
        self.face_smooth: list[bool] = []

    def add_box(
        self,
        center,
        dims,
        mat: str,
        matrix: Matrix | None = None,
        smooth: bool = False,
    ) -> None:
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
        quads = (
            (i, i + 3, i + 2, i + 1),
            (i + 4, i + 5, i + 6, i + 7),
            (i, i + 1, i + 5, i + 4),
            (i + 1, i + 2, i + 6, i + 5),
            (i + 2, i + 3, i + 7, i + 6),
            (i + 3, i, i + 4, i + 7),
        )
        for q in quads:
            self.faces.append(q)
            self.face_mats.append(mat)
            self.face_uvs.append(None)
            self.face_smooth.append(smooth)

    def add_box_bounds(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        z0: float,
        z1: float,
        mat: str,
    ) -> None:
        if x1 - x0 <= 1e-4 or y1 - y0 <= 1e-4 or z1 - z0 <= 1e-4:
            return
        self.add_box(
            ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
            (x1 - x0, y1 - y0, z1 - z0),
            mat,
        )

    def add_box_minus_cutout(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        z0: float,
        z1: float,
        mat: str,
        cx0: float = WALL_X0,
        cx1: float = WALL_X1,
        cz0: float = WALL_Z0,
        cz1: float = WALL_Z1,
    ) -> None:
        if x1 <= cx0 or x0 >= cx1 or z1 <= cz0 or z0 >= cz1:
            self.add_box_bounds(x0, x1, y0, y1, z0, z1, mat)
            return
        if x0 < cx0:
            self.add_box_bounds(x0, cx0, y0, y1, z0, z1, mat)
        if x1 > cx1:
            self.add_box_bounds(cx1, x1, y0, y1, z0, z1, mat)
        mx0 = max(x0, cx0)
        mx1 = min(x1, cx1)
        if z0 < cz0:
            self.add_box_bounds(mx0, mx1, y0, y1, z0, cz0, mat)
        if z1 > cz1:
            self.add_box_bounds(mx0, mx1, y0, y1, cz1, z1, mat)

    def add_quad(
        self,
        a,
        b,
        c,
        d,
        mat: str,
        uvs: list[tuple[float, float]] | None = None,
        smooth: bool = False,
    ) -> None:
        i = len(self.verts)
        self.verts.extend([tuple(a), tuple(b), tuple(c), tuple(d)])
        self.faces.append((i, i + 1, i + 2, i + 3))
        self.face_mats.append(mat)
        self.face_uvs.append(uvs)
        self.face_smooth.append(smooth)

    def add_tri(
        self,
        a,
        b,
        c,
        mat: str,
        uvs: list[tuple[float, float]] | None = None,
        smooth: bool = False,
    ) -> None:
        i = len(self.verts)
        self.verts.extend([tuple(a), tuple(b), tuple(c)])
        self.faces.append((i, i + 1, i + 2))
        self.face_mats.append(mat)
        self.face_uvs.append(uvs)
        self.face_smooth.append(smooth)

    def add_cylinder(
        self,
        p0,
        p1,
        radius: float,
        mat: str,
        segments: int = 10,
        r2: float | None = None,
        matrix: Matrix | None = None,
        smooth: bool = True,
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
            radius2=radius if r2 is None else r2,
            depth=length,
        )
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        self._append_bmesh(bm, mat, smooth=smooth)
        bm.free()

    def add_capsule(
        self,
        p0,
        p1,
        r1: float,
        r2: float,
        mat: str,
        u_seg: int = 10,
        v_seg: int = 6,
    ) -> None:
        p0_v = Vector(p0)
        p1_v = Vector(p1)
        bm = bmesh.new()
        g1 = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=r1)
        bmesh.ops.translate(bm, verts=g1["verts"], vec=p0_v)
        g2 = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=r2)
        bmesh.ops.translate(bm, verts=g2["verts"], vec=p1_v)
        hull = bmesh.ops.convex_hull(bm, input=bm.verts)
        interior = [
            g for g in hull["geom_interior"] if isinstance(g, bmesh.types.BMVert)
        ]
        if interior:
            bmesh.ops.delete(bm, geom=interior, context="VERTS")
        self._append_bmesh(bm, mat, smooth=True)
        bm.free()

    def add_cone(
        self,
        center,
        r_bottom: float,
        r_top: float,
        height: float,
        mat: str,
        segments: int = 12,
        matrix: Matrix | None = None,
        smooth: bool = True,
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
        self._append_bmesh(bm, mat, smooth=smooth)
        bm.free()

    def add_grid(
        self,
        x0: float,
        x1: float,
        y0: float,
        y1: float,
        nx: int,
        ny: int,
        zf,
        mat: str,
        smooth: bool = True,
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
                self.face_mats.append(mat)
                self.face_uvs.append(None)
                self.face_smooth.append(smooth)

    def _append_bmesh(
        self, bm: bmesh.types.BMesh, mat: str, smooth: bool = False
    ) -> None:
        bm.verts.index_update()
        base = len(self.verts)
        self.verts.extend([tuple(v.co) for v in bm.verts])
        for f in bm.faces:
            self.faces.append(tuple(base + v.index for v in f.verts))
            self.face_mats.append(mat)
            self.face_uvs.append(None)
            self.face_smooth.append(smooth)

    def to_object(self, name: str) -> bpy.types.Object:
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)

        mat_index: dict[str, int] = {}
        use_vertex_colors = False
        for m_key in self.face_mats:
            group_name, rough, metal = MAT_GROUP[m_key]
            if group_name.startswith("m_"):
                use_vertex_colors = True
            if group_name not in mat_index:
                mat_index[group_name] = len(me.materials)
                default_hex = "#ffffff" if group_name.startswith("m_") else PAL[m_key]
                me.materials.append(get_mat(group_name, rough, metal, default_hex))

        for idx, poly in enumerate(me.polygons):
            group_name, _, _ = MAT_GROUP[self.face_mats[idx]]
            poly.material_index = mat_index[group_name]
            poly.use_smooth = self.face_smooth[idx]

        if use_vertex_colors:
            color_attr = me.color_attributes.new(
                name="Col", type="FLOAT_COLOR", domain="CORNER"
            )
            for idx, poly in enumerate(me.polygons):
                rgba = srgb_to_linear(PAL[self.face_mats[idx]])
                for loop_i in poly.loop_indices:
                    color_attr.data[loop_i].color = rgba

        if any(u is not None for u in self.face_uvs):
            uv_layer = me.uv_layers.new(name="UVMap")
            for idx, poly in enumerate(me.polygons):
                f_uv = self.face_uvs[idx]
                for local_i, loop_i in enumerate(poly.loop_indices):
                    if f_uv is not None and local_i < len(f_uv):
                        uv_layer.data[loop_i].uv = f_uv[local_i]
                    else:
                        uv_layer.data[loop_i].uv = (0.0, 0.0)

        me.update()
        obj = bpy.data.objects.new(name, me)
        col.objects.link(obj)
        return obj


def add_empty(
    name: str, matrix: Matrix, parent: bpy.types.Object | None = None
) -> bpy.types.Object:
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
    for _ in range(6):
        s += a * max(0.0, 1.0 - abs(noise.noise(Vector((x * fq + sd, y * fq, sd * 1.7))) * 2.0)) ** 1.5
        t += a
        a *= 0.5
        fq *= 2.05
    return s / t


# ---------------------------------------------------------------------------
# 1. HOTEL_facade & HOTEL_balconies
# ---------------------------------------------------------------------------
hotel = MultiMeshBuilder()
balconies = MultiMeshBuilder()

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
        "slab",
        WALL_X0,
        WALL_X1,
        WALL_Z0 + 0.01,
        WALL_Z1,
    )
    # Terracotta floor tile lip visible on intact balcony floors.
    hotel.add_box_minus_cutout(
        X0 - 0.16,
        HOTEL_X1 + 0.16,
        0.24,
        DEP - 0.22,
        z + FH,
        z + FH + 0.025,
        "tile",
        WALL_X0,
        WALL_X1,
        WALL_Z0 + 0.01,
        WALL_Z1,
    )

    for b in range(NB + 1):
        bx = X0 + b * BW
        y_start = -1.2 if b % 2 == 0 else 0.0
        hotel.add_box_minus_cutout(bx - 0.12, bx + 0.12, y_start, DEP, z, top, "wall")

    for b in range(NB):
        bx = X0 + b * BW
        cx = bx + BW * 0.5
        inner_mat = f"inner{1 + (b * 2 + f) % 3}"
        hotel.add_box_minus_cutout(bx + 0.12, bx + BW - 0.12, DEP - 0.2, DEP, z, top, inner_mat)

        # Front facade piers & lintel around recessed sliding glass door.
        wx0, wx1, wz1 = bx + 0.72, bx + BW - 0.72, z + 2.25
        hotel.add_box_minus_cutout(bx + 0.12, wx0, 0.0, 0.22, z, top, "wall")
        hotel.add_box_minus_cutout(wx1, bx + BW - 0.12, 0.0, 0.22, z, top, "wall")
        hotel.add_box_minus_cutout(wx0, wx1, 0.0, 0.22, wz1, top, "wall")

        in_cutout_x = (bx + BW) > WALL_X0 and bx < WALL_X1
        in_cutout_z = (z + FH) > WALL_Z0 and z < WALL_Z1
        if in_cutout_x and in_cutout_z:
            continue

        # Real 0.85 m recessed room interior behind the sliding glass door.
        w = wx1 - wx0
        zc = z + 1.125
        room_depth = 0.88
        hotel.add_box_bounds(wx0 - 0.04, wx0 + 0.04, 0.16, room_depth, z, wz1, inner_mat)
        hotel.add_box_bounds(wx1 - 0.04, wx1 + 0.04, 0.16, room_depth, z, wz1, inner_mat)
        hotel.add_box_bounds(wx0, wx1, 0.16, room_depth, wz1 - 0.04, wz1 + 0.04, inner_mat)
        hotel.add_box_bounds(wx0, wx1, room_depth, room_depth + 0.06, z, wz1, inner_mat)

        # Aluminum outer window frame + twin sliding door sashes.
        for px in (wx0 + 0.035, wx1 - 0.035):
            hotel.add_box((px, 0.13, zc), (0.07, 0.09, 2.25), "frame")
        for zz in (z + 0.035, wz1 - 0.035):
            hotel.add_box((cx, 0.13, zz), (w, 0.09, 0.07), "frame")
        for s_side, yy in ((-1, 0.11), (1, 0.15)):
            sx = cx + s_side * w * 0.235
            for q in (-1, 1):
                hotel.add_box((sx + q * w * 0.235, yy, zc), (0.055, 0.035, 2.12), "frame")
            for zz in (z + 0.10, wz1 - 0.10):
                hotel.add_box((sx, yy, zz), (w * 0.49, 0.035, 0.06), "frame")
            hotel.add_box((sx, yy + 0.006, zc), (w * 0.46, 0.01, 2.06), "glass")

        # Pleated curtain inside the recessed room.
        if random.random() < 0.85:
            cw = w * random.choice((0.26, 0.40, 0.52))
            side_sign = random.choice((-1, 1))
            c_mat = random.choice(("c0", "c0", "c0", "c1", "c2"))
            pleats = 10
            for q in range(pleats):
                x_a = cx + side_sign * (w * 0.5 - 0.06 - cw * q / pleats)
                x_b = cx + side_sign * (w * 0.5 - 0.06 - cw * (q + 1) / pleats)
                y_a = 0.28 + 0.045 * math.sin(q * 1.45)
                y_b = 0.28 + 0.045 * math.sin((q + 1) * 1.45)
                hotel.add_quad(
                    (x_a, y_a, z + 0.05),
                    (x_b, y_b, z + 0.05),
                    (x_b, y_b, wz1 - 0.05),
                    (x_a, y_a, wz1 - 0.05),
                    c_mat,
                    smooth=True,
                )

        # Balcony railing (top rail, bottom bar, vertical pickets).
        rail_z = z + 1.02
        balconies.add_box((cx, -1.18, rail_z), (BW - 0.06, 0.06, 0.05), "rail")
        balconies.add_box((cx, -1.18, z + 0.10), (BW - 0.06, 0.036, 0.036), "rail")
        for q in range(12):
            px = bx + 0.08 + q * (BW - 0.16) / 11.0
            balconies.add_box((px, -1.18, z + 0.56), (0.022, 0.022, 0.90), "rail")

        # Draped beach towels.
        if random.random() < 0.48:
            towel_count = random.choice((1, 2))
            for q in range(towel_count):
                t_mat = random.choice(("t0", "t1", "t2", "t3", "sail"))
                hx = bx + 0.42 + q * 1.08
                tw = 0.64
                tl = random.uniform(0.58, 0.84)
                nx_t, nz_t = 5, 4
                for ti in range(nx_t):
                    for tj in range(nz_t):
                        def tpt(ii: int, jj: int) -> tuple[float, float, float]:
                            u = jj / nz_t
                            xx = hx + tw * ii / nx_t
                            yy = -1.225 - 0.032 * u - 0.026 * u * math.sin(ii * 1.3 + q * 2 + b)
                            zz = rail_z + 0.03 - tl * u
                            return (xx, yy, zz)

                        balconies.add_quad(
                            tpt(ti, tj),
                            tpt(ti + 1, tj),
                            tpt(ti + 1, tj + 1),
                            tpt(ti, tj + 1),
                            t_mat,
                            smooth=True,
                        )

        # AC unit with recessed dark grille + horizontal louver slats.
        if random.random() < 0.54:
            ac_x = bx + BW - 0.62
            ac_z = z + (2.36 if random.random() < 0.5 else 0.44)
            balconies.add_box((ac_x, -0.20, ac_z), (0.82, 0.30, 0.56), "ac")
            balconies.add_box((ac_x - 0.10, -0.354, ac_z), (0.46, 0.012, 0.46), "acg")
            for q in range(6):
                balconies.add_box((ac_x - 0.10, -0.362, ac_z - 0.175 + q * 0.07), (0.46, 0.012, 0.014), "ac")

        # Striped Aegean awning.
        if random.random() < 0.38:
            a_mat = random.choice(("t0", "c1", "t2"))
            stripes = 10
            sw = (BW - 0.56) / stripes
            for q in range(stripes):
                xx = bx + 0.28 + (q + 0.5) * sw
                s_mat = a_mat if q % 2 == 0 else "beige"
                awning_xf = (
                    Matrix.Translation((xx, -0.65, z + 2.48))
                    @ Euler((math.radians(-21), 0.0, 0.0)).to_matrix().to_4x4()
                )
                balconies.add_box((0.0, 0.0, 0.0), (sw + 0.002, 1.32, 0.018), s_mat, awning_xf)
                # Front valance flap.
                balconies.add_box((xx, -1.26, z + 2.16), (sw + 0.002, 0.014, 0.18), s_mat)

# Roof parapet.
zt = NF * FH
hotel.add_box_bounds(X0 - 0.2, HOTEL_X1 + 0.2, -1.25, -1.05, zt, zt + 0.6, "wall")

# Subtle exposed rusty rebar stubs tucked along the cutout perimeter.
for i in range(12):
    rx = WALL_X0 + 0.5 + i * 1.05
    if rx < WALL_X1 - 0.3:
        hotel.add_cylinder((rx, 0.12, WALL_Z0), (rx + random.uniform(-0.08, 0.08), 0.04, WALL_Z0 + 0.16), 0.011, "rebar", segments=5)
for j in range(6):
    rz = WALL_Z0 + 0.9 + j * 1.15
    if rz < WALL_Z1 - 0.4:
        hotel.add_cylinder((WALL_X0, 0.11, rz), (WALL_X0 + 0.18, 0.05, rz - 0.06), 0.011, "rebar", segments=5)
        hotel.add_cylinder((WALL_X1, 0.11, rz), (WALL_X1 - 0.18, 0.05, rz - 0.06), 0.011, "rebar", segments=5)

# Burgundy balcony sofa on left intact ledge.
balconies.add_box((-4.6, 2.6, 6.42), (1.7, 0.85, 0.4), "seat")
balconies.add_box((-4.6, 2.98, 6.75), (1.7, 0.22, 0.7), "seat")

hotel.to_object("HOTEL_facade")
balconies.to_object("HOTEL_balconies")

# ---------------------------------------------------------------------------
# 2. Foreground balcony frame, shutter, and refined bougainvillea
# ---------------------------------------------------------------------------
fg_wall = MultiMeshBuilder()
fg_wall.add_box((-1.62, 0.0, -1.72), (0.50, 3.20, 0.50), "white", CM)
fg_wall.add_box((0.0, -1.24, -1.72), (4.20, 0.34, 0.62), "white", CM)
fg_wall.add_box((0.0, -1.06, -1.72), (4.20, 0.045, 0.66), "tile", CM)
fg_wall.to_object("BALCONY_wall")

shutter = MultiMeshBuilder()
shutter.add_box((-1.33, 0.10, -1.60), (0.07, 2.20, 0.10), "blue", CM)
shutter.add_box((-1.035, 0.10, -1.58), (0.055, 2.20, 0.05), "blue", CM)
for i in range(22):
    sy = -0.82 + i * (1.78 / 21.0)
    slat_xf = (
        CM
        @ Matrix.Translation((-1.18, sy, -1.58))
        @ Euler((0.6, 0.0, 0.0)).to_matrix().to_4x4()
    )
    shutter.add_box((0.0, 0.0, 0.0), (0.25, 0.052, 0.011), "blue", slat_xf)
shutter.to_object("BALCONY_shutter")

# Bougainvillea in rimmed terracotta pot — STRICTLY x <= -0.73 at z = -1.60 in camera space!
plant = MultiMeshBuilder()
pot_center_cam = Vector((-1.04, -0.88, -1.62))
pot_profile = ((0.082, -0.095), (0.118, 0.055), (0.136, 0.060), (0.136, 0.098), (0.116, 0.098))
pot_segs = 18
for j in range(len(pot_profile) - 1):
    r0, z0 = pot_profile[j]
    r1, z1 = pot_profile[j + 1]
    for i in range(pot_segs):
        a0 = i / pot_segs * math.tau
        a1 = (i + 1) / pot_segs * math.tau
        def pcam(rr: float, aa: float, yy: float) -> Vector:
            return CM @ (pot_center_cam + Vector((math.cos(aa) * rr, yy, math.sin(aa) * rr)))
        plant.add_quad(
            pcam(r0, a0, z0),
            pcam(r0, a1, z0),
            pcam(r1, a1, z1),
            pcam(r1, a0, z1),
            "terra",
            smooth=True,
        )


def clamp_cam_pt(p: Vector) -> Vector:
    # Keep every stem/leaf/bract strictly left of the wall cutout (x <= -0.73 at z ~ -1.60).
    return Vector((min(p.x, -0.74), max(p.y, -0.92), p.z))


def add_petal_cam(R: Matrix, p_cam: Vector, L: float, W: float, cup: float, mat: str) -> None:
    pts_local = (
        (0.0, 0.0, 0.0),
        (0.42, 0.38, cup * 0.4),
        (0.0, 1.0, -0.04),
        (-0.42, 0.38, cup * 0.4),
    )
    world_pts = []
    for lx, ly, lz in pts_local:
        pt = clamp_cam_pt(p_cam + (R @ Vector((lx * W, ly * L, lz * L))))
        world_pts.append(CM @ pt)
    plant.add_quad(world_pts[0], world_pts[1], world_pts[2], world_pts[3], mat, smooth=True)


stems_cam: list[list[Vector]] = []
for _ in range(20):
    ang = random.uniform(0.0, math.tau)
    q = [pot_center_cam + Vector((0.0, 0.075, 0.0))]
    d = Vector((math.cos(ang) * 0.44 - 0.14, 1.18, math.sin(ang) * 0.34)).normalized()
    for _s in range(5):
        nxt = clamp_cam_pt(q[-1] + d * 0.10)
        q.append(nxt)
        d = (d + Vector((-0.08 + math.cos(ang) * 0.08, -0.05, math.sin(ang) * 0.06)) + Vector((random.uniform(-0.14, 0.10), random.uniform(-0.10, 0.10), random.uniform(-0.10, 0.10)))).normalized()
    stems_cam.append(q)
    for k in range(len(q) - 1):
        plant.add_cylinder(CM @ q[k], CM @ q[k + 1], 0.0045, "leaf", segments=5)

for q in stems_cam:
    for s_idx in range(1, len(q)):
        for _ in range(6):
            p_c = clamp_cam_pt(
                q[s_idx].lerp(q[s_idx - 1], random.random())
                + Vector((random.gauss(0, 0.022), random.gauss(0, 0.022), random.gauss(0, 0.018)))
            )
            R = Euler((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(0, 6.28))).to_matrix()
            if random.random() < 0.36 + 0.09 * s_idx:
                L = random.uniform(0.028, 0.044)
                for t_idx in range(3):
                    add_petal_cam(
                        R @ Euler((0.72, 0.0, t_idx * 2.094)).to_matrix(),
                        p_c,
                        L,
                        L * 0.85,
                        0.28,
                        "bract",
                    )
            else:
                L = random.uniform(0.032, 0.052)
                add_petal_cam(R, p_c, L, L * 0.64, 0.14, "leaf")

plant.to_object("BALCONY_plant")

# ---------------------------------------------------------------------------
# 3. Beach, umbrellas, cypresses, sea, islands
# ---------------------------------------------------------------------------
beach = MultiMeshBuilder()
beach.add_grid(
    -90.0,
    90.0,
    -10.0,
    32.0,
    44,
    18,
    lambda x, y: (-0.05 if y < 18.0 else -0.05 - (y - 18.0) * 0.075)
    + noise.noise(Vector((x * 0.5, y * 0.5, 0.0))) * 0.08,
    "sand",
    smooth=True,
)
beach.add_grid(
    -90.0,
    90.0,
    -10.0,
    13.0,
    24,
    8,
    lambda x, y: 0.02 + noise.noise(Vector((x * 0.3, y * 0.3, 5.0))) * 0.08,
    "grass",
    smooth=True,
)
beach.to_object("BEACH_sand")

props = MultiMeshBuilder()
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
    props.add_cylinder((ux, uy, -0.3), (ux, uy, 2.2), 0.032, "wood", segments=6)
    n_u = 16
    top_v = (ux, uy, 2.35)
    rings = ((0.72, 2.18), (1.42, 1.86), (1.45, 1.72))
    ring_pts = []
    for rr, zz in rings:
        pts = []
        for i in range(n_u):
            a = i / n_u * math.tau
            sag = (1.0 - abs(math.cos(a * 4.0))) * 0.05 * (1.0 if rr > 0.8 else 0.0)
            pts.append((ux + math.cos(a) * rr * (1.0 - sag), uy + math.sin(a) * rr * (1.0 - sag), zz + sag * 0.7))
        ring_pts.append(pts)
    for i in range(n_u):
        i2 = (i + 1) % n_u
        props.add_tri(top_v, ring_pts[0][i], ring_pts[0][i2], "beige", smooth=True)
        for j in range(len(ring_pts) - 1):
            props.add_quad(ring_pts[j][i], ring_pts[j + 1][i], ring_pts[j + 1][i2], ring_pts[j][i2], "beige", smooth=True)
    for sx in (-0.8, 0.8):
        props.add_box((ux + sx, uy - 0.2, 0.12), (0.60, 1.35, 0.08), "white")
        bed_xf = (
            Matrix.Translation((ux + sx, uy - 1.05, 0.32))
            @ Euler((-0.7, 0.0, 0.0)).to_matrix().to_4x4()
        )
        props.add_box((0.0, 0.0, 0.0), (0.60, 0.70, 0.08), "white", bed_xf)

# Cypress trees built from layered leaf cards (organic silhouette, low tris).
for cx, cy, ch in ((1.2, 17.0, 5.6), (15.6, 17.0, 6.6), (17.0, 18.0, 5.0)):
    props.add_cylinder((cx, cy, -0.1), (cx, cy, 0.8), 0.14, "wood", segments=6)
    for _ in range(440):
        t = random.random() ** 0.8
        rad = 0.62 * (math.sin(min(1.0, t * 1.15 + 0.12) * math.pi) ** 0.55) * (1.0 - t * 0.55) * random.uniform(0.65, 1.0)
        ang = random.uniform(0.0, math.tau)
        p = Vector((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad, 0.3 + t * ch))
        R = Euler((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(0, 6.28))).to_matrix()
        s = 0.26 * random.uniform(0.7, 1.35)
        props.add_quad(
            p + R @ Vector((0, 0, 0)),
            p + R @ Vector((0.45 * s, 0.5 * s, 0.1 * s)),
            p + R @ Vector((0, 1.2 * s, 0)),
            p + R @ Vector((-0.45 * s, 0.5 * s, 0.1 * s)),
            "cyp",
            smooth=False,
        )
props.to_object("BEACH_props")

sea = MultiMeshBuilder()
sea.add_grid(-1500.0, 1500.0, 20.0, 3000.0, 4, 4, lambda x, y: -0.6, "sea", smooth=True)
sea.to_object("SEA_plane")

islands = MultiMeshBuilder()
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
        icx - iw, icx + iw, icy - iw * 0.55, icy + iw * 0.55, 36, 18, island_z, "isl", smooth=True
    )
islands.to_object("ISLANDS_mesh")

# ---------------------------------------------------------------------------
# 4. Hero wooden gulet (bow-first along +X) + distant boats
# ---------------------------------------------------------------------------
gulet = MultiMeshBuilder()
L_G = 11.0
ns, nr = 24, 10


def gulet_sec(t: float) -> tuple[float, float]:
    w = 1.45 * (max(0.0, math.sin(math.pi * min(1.0, t * 0.80 + 0.20))) ** 0.55)
    if t > 0.7:
        w *= max(0.02, 1.0 - (t - 0.7) * 1.4)
    w = max(w, 0.03)
    sh = 1.05 + 1.15 * (max(0.0, t - 0.45) ** 1.7) * 2.2 + 0.5 * (max(0.0, 0.3 - t) ** 1.3) * 2.0
    return w, sh


hull_grid: list[list[tuple[float, float, float]]] = []
hull_uv: list[list[tuple[float, float]]] = []
for i in range(ns + 1):
    t = i / ns
    w, sh = gulet_sec(t)
    x = -5.0 + L_G * t
    row_p = []
    row_uv = []
    for j in range(nr + 1):
        a = j / nr * 2.0 - 1.0
        s = math.copysign(abs(a) ** 0.55, a)
        zz = -0.35 + (sh + 0.35) * (abs(a) ** 1.6)
        row_p.append((x + 0.75 * max(0.0, t - 0.75) * 4.0 * 0.35 * abs(a), s * w * (0.86 + 0.14 * abs(a)), zz))
        row_uv.append((t, abs(a)))
    hull_grid.append(row_p)
    hull_uv.append(row_uv)

for i in range(ns):
    for j in range(nr):
        gulet.add_quad(
            hull_grid[i][j],
            hull_grid[i][j + 1],
            hull_grid[i + 1][j + 1],
            hull_grid[i + 1][j],
            "hull",
            uvs=[hull_uv[i][j], hull_uv[i][j + 1], hull_uv[i + 1][j + 1], hull_uv[i + 1][j]],
            smooth=True,
        )

# Deck & stern transom.
for i in range(ns):
    w0, sh0 = gulet_sec(i / ns)
    w1, sh1 = gulet_sec((i + 1) / ns)
    x0 = -5.0 + L_G * i / ns
    x1 = -5.0 + L_G * (i + 1) / ns
    gulet.add_quad((x0, -w0 * 0.97, sh0 - 0.22), (x1, -w1 * 0.97, sh1 - 0.22), (x1, w1 * 0.97, sh1 - 0.22), (x0, w0 * 0.97, sh0 - 0.22), "deck")
w_st, _ = gulet_sec(0.0)
gulet.add_quad((-5.0, -w_st, 1.4), (-5.0, w_st, 1.4), (-5.0, w_st * 0.75, 0.3), (-5.0, -w_st * 0.75, 0.3), "hull")

# White stanchions & rails.
for s_side in (-1, 1):
    for i in range(0, 14):
        t = i / 13.0
        w, sh = gulet_sec(t)
        x = -5.0 + L_G * t
        gulet.add_cylinder((x, s_side * w * 0.96, sh), (x, s_side * w * 0.96, sh + 0.42), 0.012, "white", segments=5)
        if i < 13:
            t2 = (i + 1) / 13.0
            w2, sh2 = gulet_sec(t2)
            x2 = -5.0 + L_G * t2
            gulet.add_cylinder((x, s_side * w * 0.96, sh + 0.42), (x2, s_side * w2 * 0.96, sh2 + 0.42), 0.018, "white", segments=5)
            gulet.add_cylinder((x, s_side * w * 1.0, sh + 0.02), (x2, s_side * w2 * 1.0, sh2 + 0.02), 0.04, "deck", segments=5)

# Cabin, roof, windows, stern awning.
gulet.add_box((-1.9, 0.0, 1.35), (3.2, 1.7, 0.85), "hull")
gulet.add_box((-1.9, 0.0, 1.82), (3.5, 1.95, 0.08), "white")
for q in range(4):
    gulet.add_box((-3.0 + q * 0.72, 0.0, 1.45), (0.42, 1.72, 0.3), "glass")
gulet.add_box((-4.0, 0.0, 2.75), (1.9, 2.0, 0.05), "beige")
for ax in (-4.9, -3.1):
    for ay in (-0.9, 0.9):
        gulet.add_cylinder((ax, ay, 1.1), (ax, ay, 2.75), 0.022, "wood", segments=6)

# Masts, booms, bowsprit.
gulet.add_cylinder((5.4, 0.0, 2.05), (7.7, 0.0, 2.75), 0.055, "wood", segments=6)
gulet.add_cylinder((-0.6, 0.0, 0.8), (-0.72, 0.0, 10.2), 0.068, "wood", segments=8)
gulet.add_cylinder((3.0, 0.0, 0.8), (2.88, 0.0, 9.2), 0.065, "wood", segments=8)
gulet.add_cylinder((-0.6, 0.0, 2.12), (-4.95, 0.0, 2.20), 0.05, "wood", segments=6)
gulet.add_cylinder((3.0, 0.0, 2.18), (-0.35, 0.0, 2.25), 0.045, "wood", segments=6)


def add_sail(luff0, luff1, clew, belly: float) -> None:
    A, B_, C = map(Vector, (luff0, luff1, clew))
    nu, nv = 12, 8
    pts = []
    uvs = []
    for i in range(nu + 1):
        u = i / nu
        p = A.lerp(B_, u)
        q = C.lerp(B_, u)
        q += (q - p) * 0.10 * math.sin(math.pi * u)
        rp = []
        ruv = []
        for j in range(nv + 1):
            wv = j / nv
            pt = p.lerp(q, wv)
            pt.y -= belly * math.sin(math.pi * (wv ** 0.75)) * math.sin(math.pi * min(1.0, u * 0.92 + 0.10)) * (1.0 - u * 0.35) + 0.10 * wv * u
            rp.append(tuple(pt))
            ruv.append((wv, u))
        pts.append(rp)
        uvs.append(ruv)
    for i in range(nu):
        for j in range(nv):
            gulet.add_quad(
                pts[i][j],
                pts[i][j + 1],
                pts[i + 1][j + 1],
                pts[i + 1][j],
                "sail",
                uvs=[uvs[i][j], uvs[i][j + 1], uvs[i + 1][j + 1], uvs[i + 1][j]],
                smooth=True,
            )


add_sail((-0.75, 0.0, 2.25), (-0.72, 0.0, 9.9), (-4.75, 0.0, 2.35), 0.62)
add_sail((2.86, 0.0, 2.30), (2.90, 0.0, 8.8), (-0.25, 0.0, 2.40), 0.50)
add_sail((5.50, 0.0, 2.30), (3.05, 0.0, 8.5), (3.25, -0.1, 2.15), 0.42)
add_sail((7.55, 0.0, 2.85), (3.05, 0.0, 9.0), (4.75, -0.15, 2.30), 0.50)

# Standing rigging & masthead flag.
for a, b in (
    ((-0.7, 0.0, 10.1), (-5.0, 0.0, 1.5)),
    ((-0.7, 0.0, 10.1), (2.9, 0.0, 9.1)),
    ((2.9, 0.0, 9.1), (7.65, 0.0, 2.75)),
    ((2.95, 0.0, 8.6), (5.6, 0.0, 2.2)),
):
    gulet.add_cylinder(a, b, 0.011, "rope", segments=4)
for i in range(6):
    x0_f = -0.72 - 0.9 * i / 6.0
    x1_f = -0.72 - 0.9 * (i + 1) / 6.0
    y0_f = 0.09 * math.sin(i * 0.9) * i / 6.0
    y1_f = 0.09 * math.sin((i + 1) * 0.9) * (i + 1) / 6.0
    gulet.add_quad(
        (x0_f, y0_f, 10.25),
        (x0_f, y0_f, 9.75),
        (x1_f, y1_f, 9.78),
        (x1_f, y1_f, 10.22),
        "red",
        smooth=True,
    )

gulet_obj = gulet.to_object("GULET_hull")
gulet_obj.location = (24.0, 58.0, -0.62)
gulet_obj.scale = (1.32, 1.32, 1.32)
gulet_obj.rotation_euler = (math.radians(4.0), 0.0, math.radians(-8.0))

distant = MultiMeshBuilder()
for dx, dy, ds in ((95.0, 330.0, 3.2), (210.0, 520.0, 3.4), (16.0, 620.0, 3.4)):
    distant.add_quad(
        (dx - 1.0 * ds, dy, -0.6),
        (dx + 1.2 * ds, dy, -0.6 + 0.25 * ds),
        (dx + 1.1 * ds, dy, -0.6 + 0.5 * ds),
        (dx - 1.1 * ds, dy, -0.6 + 0.45 * ds),
        "sail",
    )
    distant.add_tri(
        (dx - 0.1 * ds, dy, -0.6 + 0.6 * ds),
        (dx - 0.1 * ds, dy, -0.6 + 3.6 * ds),
        (dx - 1.1 * ds, dy, -0.6 + 0.7 * ds),
        "sail",
    )
    distant.add_tri(
        (dx + 0.05 * ds, dy, -0.6 + 3.3 * ds),
        (dx + 1.1 * ds, dy, -0.6 + 0.6 * ds),
        (dx + 0.05 * ds, dy, -0.6 + 0.6 * ds),
        "sail",
    )
distant.to_object("BOATS_distant")

# ---------------------------------------------------------------------------
# 5. HAMMER_model, SLEDGE_model, JACK_model (shared sculpted gloved hand rig)
# ---------------------------------------------------------------------------
def add_gloved_hand(
    builder: MultiMeshBuilder,
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mirror_x: bool = False,
    scale: float = 1.0,
    include_sleeve: bool = True,
) -> None:
    ox, oy, oz = offset
    sx = -1.0 if mirror_x else 1.0

    def pt(x: float, y: float, z: float) -> tuple[float, float, float]:
        return (ox + x * sx * scale, oy + y * scale, oz + z * scale)

    for i, fw in enumerate((0.0205, 0.022, 0.022, 0.019)):
        fz = -0.105 + i * 0.041
        pts = (
            pt(0.058, 0.030, fz),
            pt(0.056, -0.022, fz + 0.002),
            pt(0.020, -0.050, fz + 0.004),
            pt(-0.030, -0.045, fz + 0.004),
            pt(-0.044, -0.012, fz),
        )
        for a, b in zip(pts, pts[1:]):
            builder.add_capsule(a, b, fw * scale, fw * 0.96 * scale, "glove", u_seg=10, v_seg=5)
    builder.add_capsule(pt(0.052, 0.035, -0.030), pt(0.020, -0.038, 0.070), 0.022 * scale, 0.020 * scale, "glove", u_seg=10, v_seg=5)
    builder.add_capsule(pt(0.020, -0.038, 0.070), pt(-0.030, -0.045, 0.085), 0.020 * scale, 0.017 * scale, "glove", u_seg=10, v_seg=5)
    builder.add_capsule(pt(0.066, 0.030, -0.110), pt(0.066, 0.030, 0.030), 0.040 * scale, 0.036 * scale, "glove", u_seg=10, v_seg=6)
    builder.add_capsule(pt(0.070, 0.045, -0.100), pt(0.130, 0.090, -0.250), 0.048 * scale, 0.045 * scale, "glove", u_seg=10, v_seg=6)
    builder.add_capsule(pt(0.128, 0.088, -0.245), pt(0.160, 0.112, -0.320), 0.052 * scale, 0.058 * scale, "glove2", u_seg=10, v_seg=6)
    if include_sleeve:
        builder.add_capsule(pt(0.170, 0.120, -0.340), pt(0.360, 0.260, -0.900), 0.058 * scale, 0.075 * scale, "sleeve", u_seg=10, v_seg=6)


def add_octagonal_head(
    builder: MultiMeshBuilder,
    center_z: float,
    prof: tuple[tuple[float, float], ...],
    y_squash: float = 1.08,
) -> None:
    n_h = 8
    rings_h = []
    for px, pr in prof:
        ring = []
        for i in range(n_h):
            ang = (i + 0.5) / n_h * math.tau
            ring.append((px, math.cos(ang) * pr * y_squash, center_z + math.sin(ang) * pr * y_squash))
        rings_h.append(ring)
    for j in range(len(rings_h) - 1):
        for i in range(n_h):
            i2 = (i + 1) % n_h
            builder.add_quad(rings_h[j][i], rings_h[j][i2], rings_h[j + 1][i2], rings_h[j + 1][i], "steel", smooth=True)
    left_c = (prof[0][0], 0.0, center_z)
    right_c = (prof[-1][0], 0.0, center_z)
    for i in range(n_h):
        i2 = (i + 1) % n_h
        builder.add_tri(left_c, rings_h[0][i2], rings_h[0][i], "steel", smooth=False)
        builder.add_tri(right_c, rings_h[-1][i], rings_h[-1][i2], "steel", smooth=False)


hammer = MultiMeshBuilder()
hammer.add_cylinder((0.0, 0.0, -0.26), (0.0, 0.0, 0.62), 0.020, "wood", segments=16, r2=0.022)
add_octagonal_head(
    hammer,
    0.57,
    (
        (-0.135, 0.039),
        (-0.126, 0.048),
        (-0.085, 0.048),
        (-0.070, 0.041),
        (0.070, 0.041),
        (0.085, 0.048),
        (0.126, 0.048),
        (0.135, 0.039),
    ),
)
add_gloved_hand(hammer, offset=(0.0, 0.0, 0.0), scale=1.0, include_sleeve=True)
hammer_obj = hammer.to_object("HAMMER_model")
hammer_obj.location = (0.0, 0.0, 0.0)

# SLEDGE_model: head centered at Blender (0, 0, 0.72) -> Three.js (0, 0.72, 0).
sledge = MultiMeshBuilder()
sledge.add_cylinder((0.0, 0.0, -0.32), (0.0, 0.0, 0.79), 0.024, "wood", segments=16, r2=0.027)
# Subtle rubber collar guard below sledge head.
sledge.add_cylinder((0.0, 0.0, 0.56), (0.0, 0.0, 0.65), 0.030, "glove2", segments=12, r2=0.032)
add_octagonal_head(
    sledge,
    0.72,
    (
        (-0.175, 0.056),
        (-0.160, 0.072),
        (-0.110, 0.074),
        (-0.085, 0.066),
        (0.085, 0.066),
        (0.110, 0.074),
        (0.160, 0.072),
        (0.175, 0.056),
    ),
    y_squash=1.06,
)
add_gloved_hand(sledge, offset=(0.0, 0.0, -0.02), scale=1.08, include_sleeve=True)
sledge_obj = sledge.to_object("SLEDGE_model")
sledge_obj.location = (0.0, 0.0, 0.0)

# JACK_model: chisel tip at Blender (0, 0.34, 0.56) -> Three.js (0, 0.56, -0.34).
jack = MultiMeshBuilder()
# Industrial ochre/amber motor body + dark steel nosecone & grip collar.
jack.add_cylinder((0.0, 0.0, 0.08), (0.0, 0.0, 0.58), 0.070, "t1", segments=14, r2=0.076)
jack.add_cylinder((0.0, 0.0, 0.00), (0.0, 0.0, 0.12), 0.052, "glove2", segments=12, r2=0.060)
jack.add_cylinder((0.0, -0.04, 0.56), (0.0, 0.08, 0.56), 0.058, "steel", segments=12, r2=0.044)
# Heavy pointed steel chisel extending along Blender +Y (Three.js -Z).
jack.add_cylinder((0.0, 0.07, 0.56), (0.0, 0.34, 0.56), 0.022, "steel", segments=8, r2=0.008)
# Twin T-handles + compact symmetric sculpted leather-gloved grips (both with sleeves).
jack.add_cylinder((-0.24, -0.04, 0.62), (0.24, -0.04, 0.62), 0.020, "glove2", segments=10)
jack.add_box((0.0, -0.02, 0.59), (0.14, 0.08, 0.07), "dark")
add_gloved_hand(jack, offset=(0.17, -0.04, 0.62), mirror_x=False, scale=0.66, include_sleeve=True)
add_gloved_hand(jack, offset=(-0.17, -0.04, 0.62), mirror_x=True, scale=0.66, include_sleeve=True)
jack_obj = jack.to_object("JACK_model")
jack_obj.location = (0.0, 0.0, 0.0)

# ---------------------------------------------------------------------------
# 6. ANCHOR_* empties (exact match to docs/LAYOUT.md)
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

# Triangle count & export.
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
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=True,
)

size_bytes = os.path.getsize(OUT_GLB)
print(
    f"DRESSED_OK path={OUT_GLB} tris={total_tris} "
    f"bytes={size_bytes} kb={size_bytes / 1024:.1f}"
)
