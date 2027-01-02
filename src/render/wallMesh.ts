/**
 * Breakable 32x20 wall renderer (Faz 3):
 * - Variant 0: flush intact plaster/slab/column box (12 tris) eliminating grid tile seams.
 * - Variants 1..4: jagged 3-course staggered masonry clusters (~36–60 tris each) used on
 *   cracked cells and EVERY frontier cell adjacent to a gone opening (0 extra draw calls!).
 * - Compact mesh.count per variant so gone cells cost 0 GPU vertices.
 * - Exposed bent rusty rebar rods protruding from broken structural concrete edges (+1 draw call).
 * - Growing low-poly rubble mound along the lower balcony ledge (+1 draw call).
 */

import * as THREE from 'three';
import { WALL_GRID } from '../sim/balance';
import { createRng } from '../sim/rng';
import type { CellMaterial, WallCell, WallEvent, WallState } from '../sim/wall';
import { createDressedMaterial } from './shaders/surface';

export interface WallBounds {
  origin: THREE.Vector3; // min (x, y, z)
  extent: THREE.Vector3; // max (x, y, z)
}

export interface WallRaycastHit {
  col: number;
  row: number;
  worldPoint: THREE.Vector3;
}

export interface WallMeshController {
  group: THREE.Group;
  cellWidth: number;
  cellHeight: number;
  planeZ: number;
  syncAll(wall: WallState): void;
  applyEvents(wall: WallState, events: WallEvent[]): void;
  getCellWorldCenter(col: number, row: number): THREE.Vector3;
  raycastWall(raycaster: THREE.Raycaster): WallRaycastHit | null;
  dispose(): void;
}

// Neutral greyscale palette for ?grey=1 blockout comparison.
const GREY_INTACT_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#c2c2c2'),
  bare_brick: new THREE.Color('#8f8f8f'),
  patch_brick: new THREE.Color('#a8a8a8'),
  concrete_slab: new THREE.Color('#9c9c9c'),
  column: new THREE.Color('#888888'),
};

const GREY_CRACKED_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#707070'),
  bare_brick: new THREE.Color('#5a5a5a'),
  patch_brick: new THREE.Color('#868686'),
  concrete_slab: new THREE.Color('#666666'),
  column: new THREE.Color('#585858'),
};

// Dressed Aegean palette: warm cream plaster over terracotta hollow brick & concrete.
const DRESSED_INTACT_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#d8ccb6'),
  bare_brick: new THREE.Color('#b86d4c'),
  patch_brick: new THREE.Color('#e6b89c'),
  concrete_slab: new THREE.Color('#b3aa9c'),
  column: new THREE.Color('#a39b8e'),
};

const DRESSED_FRONTIER_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#c46842'),
  bare_brick: new THREE.Color('#9d462b'),
  patch_brick: new THREE.Color('#d89c79'),
  concrete_slab: new THREE.Color('#9d9486'),
  column: new THREE.Color('#8c8478'),
};

const DRESSED_CRACKED_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#b5583a'),
  bare_brick: new THREE.Color('#863e28'),
  patch_brick: new THREE.Color('#c88e6e'),
  concrete_slab: new THREE.Color('#7c766d'),
  column: new THREE.Color('#746e66'),
};

function mergeNonIndexed(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    raw.dispose();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

function createFlushBlockGeometry(): THREE.BufferGeometry {
  const base = new THREE.BoxGeometry(1.0, 1.0, 1.0, 1, 1, 1);
  const nonIndexed = base.toNonIndexed();
  base.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

/**
 * Builds a jagged 3-course staggered masonry cluster (36 tris) for torn edges
 * and cracked bricks so holes look ragged instead of like a flat pixel grid.
 */
function createJaggedClusterVariant(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const subBoxes: THREE.BufferGeometry[] = [];
  const courseH = 1 / 3;

  for (let c = 0; c < 3; c += 1) {
    const w = 0.88 + rng.next() * 0.34;
    const h = courseH * (0.94 + rng.next() * 0.16);
    const d = 0.82 + rng.next() * 0.34;
    const box = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
    const xOff = (rng.next() * 2 - 1) * 0.16;
    const yOff = -0.5 + (c + 0.5) * courseH + (rng.next() * 2 - 1) * 0.025;
    const zOff = (rng.next() * 2 - 1) * 0.09;
    box.rotateZ((rng.next() * 2 - 1) * 0.045);
    box.translate(xOff, yOff, zOff);
    subBoxes.push(box);
  }

  return mergeNonIndexed(subBoxes);
}

function createBentRebarGeometry(): THREE.BufferGeometry {
  const seg1 = new THREE.CylinderGeometry(0.013, 0.014, 0.24, 5);
  seg1.rotateZ(Math.PI * 0.5);
  seg1.translate(0.11, 0, 0);

  const seg2 = new THREE.CylinderGeometry(0.012, 0.013, 0.16, 5);
  seg2.rotateZ(Math.PI * 0.24);
  seg2.rotateY(0.32);
  seg2.translate(0.26, 0.05, 0.02);

  return mergeNonIndexed([seg1, seg2]);
}

function createRubbleMoundGeometry(width: number, dressed: boolean): THREE.BufferGeometry {
  const segX = 24;
  const segZ = 5;
  const depth = 0.92;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const rng = createRng(515);
  const cTerra = new THREE.Color(dressed ? '#ad5636' : '#808080');
  const cPlaster = new THREE.Color(dressed ? '#cbbba0' : '#9c9c9c');
  const cConc = new THREE.Color(dressed ? '#8e8679' : '#6c6c6c');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = Math.abs(x) / Math.max(0.001, width * 0.5);
    const v = Math.abs(z) / Math.max(0.001, depth * 0.5);
    const edgeFalloff = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
    const ridge =
      0.55 +
      0.32 * Math.sin(x * 1.15 + 0.4) +
      0.22 * Math.cos(x * 2.4 - 0.8) +
      (rng.next() - 0.5) * 0.24;
    const h = Math.max(0, edgeFalloff * ridge);
    pos.setY(i, h);

    const pick = rng.next();
    if (pick < 0.48) tmp.copy(cTerra);
    else if (pick < 0.8) tmp.copy(cPlaster);
    else tmp.copy(cConc);
    colors.push(tmp.r, tmp.g, tmp.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const faceted = geo.toNonIndexed();
  geo.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

function isFrontierCell(wall: WallState, cell: WallCell): boolean {
  const { cols, rows, cells } = wall;
  const { col, row } = cell;
  if (col > 0 && cells[row * cols + (col - 1)]?.stage === 'gone') return true;
  if (col < cols - 1 && cells[row * cols + (col + 1)]?.stage === 'gone') return true;
  if (row > 0 && cells[(row - 1) * cols + col]?.stage === 'gone') return true;
  if (row < rows - 1 && cells[(row + 1) * cols + col]?.stage === 'gone') return true;
  return false;
}

export interface WallMeshOptions {
  dressed?: boolean;
  isMobile?: boolean;
}

export function createWallMesh(
  bounds: WallBounds,
  initialWall: WallState,
  options: WallMeshOptions = {}
): WallMeshController {
  const { dressed = false, isMobile = false } = options;
  const intactPalette = dressed ? DRESSED_INTACT_COLORS : GREY_INTACT_COLORS;
  const frontierPalette = dressed ? DRESSED_FRONTIER_COLORS : GREY_INTACT_COLORS;
  const crackedPalette = dressed ? DRESSED_CRACKED_COLORS : GREY_CRACKED_COLORS;

  const { cols, rows } = initialWall;
  const wallWidth = bounds.extent.x - bounds.origin.x;
  const wallHeight = bounds.extent.y - bounds.origin.y;
  const cellWidth = wallWidth / cols;
  const cellHeight = wallHeight / rows;
  const planeZ = (bounds.origin.z + bounds.extent.z) * 0.5;

  const group = new THREE.Group();
  group.name = 'WALL_breakable';

  const material = dressed
    ? createDressedMaterial(
        'WALL_breakable_mat',
        0xffffff,
        'plaster',
        0.92,
        0.0,
        isMobile
      )
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.0,
      });

  const variantCount = WALL_GRID.variants;
  const variantGeos: THREE.BufferGeometry[] = [];
  const variantMeshes: THREE.InstancedMesh[] = [];

  for (let v = 0; v < variantCount; v += 1) {
    const geo =
      v === 0
        ? createFlushBlockGeometry()
        : createJaggedClusterVariant(1001 + v * 59);
    variantGeos.push(geo);
    const mesh = new THREE.InstancedMesh(geo, material, initialWall.totalCells);
    mesh.name = `WALL_variant_${v}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    variantMeshes.push(mesh);
  }

  // Exposed bent rebar whiskers on broken concrete slab / column edges (+1 draw call).
  const maxRebars = isMobile ? 48 : 96;
  const rebarGeo = createBentRebarGeometry();
  const rebarMat = new THREE.MeshStandardMaterial({
    color: dressed ? 0x5c2f1f : 0x4b4b4b,
    roughness: 0.82,
    metalness: 0.52,
  });
  const rebarMesh = new THREE.InstancedMesh(rebarGeo, rebarMat, maxRebars);
  rebarMesh.name = 'WALL_bent_rebar';
  rebarMesh.castShadow = false;
  rebarMesh.receiveShadow = false;
  rebarMesh.frustumCulled = false;
  rebarMesh.count = 0;
  group.add(rebarMesh);

  // Growing balcony rubble pile along the lower slab lip (+1 draw call).
  const rubbleGeo = createRubbleMoundGeometry(wallWidth * 0.92, dressed);
  const rubbleMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
  });
  const rubbleMesh = new THREE.Mesh(rubbleGeo, rubbleMat);
  rubbleMesh.name = 'WALL_rubble_mound';
  rubbleMesh.position.set(
    (bounds.origin.x + bounds.extent.x) * 0.5,
    bounds.origin.y + 0.045,
    bounds.extent.z + 0.42
  );
  rubbleMesh.scale.set(1, 0.001, 1);
  rubbleMesh.visible = false;
  rubbleMesh.castShadow = false;
  rubbleMesh.receiveShadow = true;
  group.add(rubbleMesh);

  const tempPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();
  const tempMatrix = new THREE.Matrix4();
  const tempEuler = new THREE.Euler();
  const variantCursors = new Int32Array(variantCount);

  function getCellWorldCenter(col: number, row: number): THREE.Vector3 {
    return new THREE.Vector3(
      bounds.origin.x + (col + 0.5) * cellWidth,
      bounds.origin.y + (row + 0.5) * cellHeight,
      planeZ
    );
  }

  function rebuildWall(wall: WallState): void {
    variantCursors.fill(0);
    let rebarCount = 0;

    for (const cell of wall.cells) {
      if (cell.stage === 'gone') {
        continue;
      }

      const isStructural =
        cell.material === 'concrete_slab' || cell.material === 'column';
      const frontier = isFrontierCell(wall, cell);
      const isCracked = cell.stage === 'cracked';
      const isStarterPeephole =
        dressed &&
        wall.brokenCells === 0 &&
        wall.weakSpotIndex === cell.index &&
        !isStructural;
      const isExposedBrick =
        dressed && cell.material === 'bare_brick' && !isStructural;
      const useJagged =
        (isCracked || frontier || isExposedBrick || isStarterPeephole) &&
        !isStructural;
      const variantIdx = isStarterPeephole
        ? 1
        : useJagged
          ? 1 + (cell.variant % (variantCount - 1))
          : 0;

      const mesh = variantMeshes[variantIdx]!;
      const slot = variantCursors[variantIdx]!;
      variantCursors[variantIdx] = slot + 1;

      const baseDepth = isStructural
        ? WALL_GRID.structuralCellDepth
        : WALL_GRID.cellDepth;
      const isRecessedBrick =
        isExposedBrick && !isStarterPeephole && !isCracked && !frontier;
      const stageDepth = isStarterPeephole
        ? 0.85
        : isCracked
          ? 0.88
          : isRecessedBrick
            ? 0.94
            : 1.0;

      // Flush interior cells sit cleanly aligned without waffle shadow seams.
      const jx = useJagged ? cell.jitterX : 0;
      const jy = useJagged ? cell.jitterY : 0;
      const jz = isStructural
        ? 0
        : useJagged
          ? cell.jitterZ
          : cell.jitterZ * 0.25;

      const zOffset = isStarterPeephole
        ? -0.05
        : isCracked
          ? -0.04
          : isRecessedBrick
            ? -0.035
            : 0;
      tempPos.set(
        bounds.origin.x +
          (cell.col + 0.5) * cellWidth +
          (isStarterPeephole ? -0.15 * cellWidth : jx),
        bounds.origin.y +
          (cell.row + 0.5) * cellHeight +
          (isStarterPeephole ? -0.14 * cellHeight : jy),
        planeZ + jz + zOffset
      );

      if (useJagged) {
        const zRot = (cell.rotStep % 2 === 0 ? 1 : -1) * 0.06;
        const yRot = cell.rotStep >= 2 ? Math.PI : 0;
        tempEuler.set(0, yRot, zRot);
      } else {
        tempEuler.set(0, 0, 0);
      }
      tempQuat.setFromEuler(tempEuler);

      const xyScaleX = isStarterPeephole
        ? 0.58
        : useJagged
          ? isCracked
            ? 0.98
            : isRecessedBrick
              ? 1.02
              : 1.04
          : 1.012;
      const xyScaleY = isStarterPeephole ? 0.56 : xyScaleX;
      tempScale.set(
        cellWidth * xyScaleX,
        cellHeight * xyScaleY,
        baseDepth * stageDepth
      );
      tempMatrix.compose(tempPos, tempQuat, tempScale);
      mesh.setMatrixAt(slot, tempMatrix);

      const color = isCracked
        ? crackedPalette[cell.material]
        : frontier && cell.material === 'plaster_brick'
          ? frontierPalette[cell.material]
          : intactPalette[cell.material];
      mesh.setColorAt(slot, color);

      // Emit bent steel rebar whiskers from surviving concrete faces into adjacent holes.
      if (isStructural && frontier && rebarCount < maxRebars) {
        const dirs: Array<[number, number, number]> = [
          [1, 0, 0],
          [-1, 0, Math.PI],
          [0, 1, Math.PI * 0.5],
          [0, -1, -Math.PI * 0.5],
        ];
        for (const [dc, dr, angle] of dirs) {
          if (rebarCount >= maxRebars) break;
          const nc = cell.col + dc;
          const nr = cell.row + dr;
          if (nc < 0 || nc >= wall.cols || nr < 0 || nr >= wall.rows) continue;
          const neighbor = wall.cells[nr * wall.cols + nc];
          if (!neighbor || neighbor.stage !== 'gone') continue;

          const rods = cell.rotStep % 2 === 0 ? 2 : 1;
          for (let r = 0; r < rods && rebarCount < maxRebars; r += 1) {
            const perp = (r === 0 ? -0.09 : 0.09) + cell.jitterY;
            tempPos.set(
              bounds.origin.x + (cell.col + 0.5 + dc * 0.45) * cellWidth + (dr !== 0 ? perp : 0),
              bounds.origin.y + (cell.row + 0.5 + dr * 0.45) * cellHeight + (dc !== 0 ? perp : 0),
              planeZ + (r === 0 ? -0.08 : 0.08)
            );
            tempEuler.set(
              (cell.rotStep - 1.5) * 0.14,
              (r === 0 ? 1 : -1) * 0.18,
              angle + (r === 0 ? -0.1 : 0.12)
            );
            tempQuat.setFromEuler(tempEuler);
            const lenScale = 0.85 + ((cell.index + r * 3) % 5) * 0.12;
            tempScale.set(lenScale, 1, 1);
            tempMatrix.compose(tempPos, tempQuat, tempScale);
            rebarMesh.setMatrixAt(rebarCount, tempMatrix);
            rebarCount += 1;
          }
        }
      }
    }

    for (let v = 0; v < variantCount; v += 1) {
      const mesh = variantMeshes[v]!;
      mesh.count = variantCursors[v]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }

    rebarMesh.count = rebarCount;
    rebarMesh.instanceMatrix.needsUpdate = true;

    // Scale growing rubble mound proportionally to broken cells.
    const ratio = wall.totalCells > 0 ? wall.brokenCells / wall.totalCells : 0;
    if (wall.brokenCells <= 0) {
      rubbleMesh.visible = false;
    } else {
      rubbleMesh.visible = true;
      const eased = Math.sqrt(Math.min(1, ratio));
      rubbleMesh.scale.set(
        0.24 + eased * 0.72,
        0.16 + eased * 0.56,
        0.48 + eased * 0.52
      );
    }
  }

  function syncAll(wall: WallState): void {
    rebuildWall(wall);
  }

  function applyEvents(wall: WallState, events: WallEvent[]): void {
    if (events.length === 0) {
      return;
    }
    const needsRebuild = events.some(
      (ev) => ev.type === 'cell_damaged' || ev.type === 'cell_broken'
    );
    if (needsRebuild) {
      rebuildWall(wall);
    }
  }

  const wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ);
  const hitPoint = new THREE.Vector3();

  function raycastWall(raycaster: THREE.Raycaster): WallRaycastHit | null {
    const intersected = raycaster.ray.intersectPlane(wallPlane, hitPoint);
    if (!intersected) {
      return null;
    }
    if (
      hitPoint.x < bounds.origin.x ||
      hitPoint.x > bounds.extent.x ||
      hitPoint.y < bounds.origin.y ||
      hitPoint.y > bounds.extent.y
    ) {
      return null;
    }
    const col = Math.min(
      cols - 1,
      Math.max(0, Math.floor((hitPoint.x - bounds.origin.x) / cellWidth))
    );
    const row = Math.min(
      rows - 1,
      Math.max(0, Math.floor((hitPoint.y - bounds.origin.y) / cellHeight))
    );
    return {
      col,
      row,
      worldPoint: hitPoint.clone(),
    };
  }

  function dispose(): void {
    for (const geo of variantGeos) {
      geo.dispose();
    }
    rebarGeo.dispose();
    rebarMat.dispose();
    rubbleGeo.dispose();
    rubbleMat.dispose();
    material.dispose();
  }

  syncAll(initialWall);

  return {
    group,
    cellWidth,
    cellHeight,
    planeZ,
    syncAll,
    applyEvents,
    getCellWorldCenter,
    raycastWall,
    dispose,
  };
}
