/**
 * Renders the 32x20 breakable wall using 5 pre-broken grey chunk variants
 * via InstancedMesh (5 draw calls total), driven solely by sim WallState.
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
  bare_brick: new THREE.Color('#b05638'),
  patch_brick: new THREE.Color('#e6b89c'),
  concrete_slab: new THREE.Color('#b3aa9c'),
  column: new THREE.Color('#a39b8e'),
};

const DRESSED_CRACKED_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#b5583a'),
  bare_brick: new THREE.Color('#863e28'),
  patch_brick: new THREE.Color('#c88e6e'),
  concrete_slab: new THREE.Color('#7c766d'),
  column: new THREE.Color('#746e66'),
};

function createBrokenBlockVariant(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  // Crisp low-poly masonry block (12 tris/cell) with slight per-variant size/skew.
  const w = 1.0 + (rng.next() * 2 - 1) * 0.05;
  const h = 1.0 + (rng.next() * 2 - 1) * 0.05;
  const d = 0.96 + (rng.next() * 2 - 1) * 0.08;
  const base = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  const pos = base.attributes.position as THREE.BufferAttribute;

  // Slightly taper edges along X/Y per variant without warping front quads diagonally.
  const topScale = 0.97 + rng.next() * 0.06;
  const bottomScale = 0.97 + rng.next() * 0.06;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const scaleX = y > 0 ? topScale : bottomScale;
    pos.setXYZ(i, x * scaleX, y, z);
  }

  const faceted = base.toNonIndexed();
  base.dispose();
  faceted.computeVertexNormals();
  return faceted;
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
  const cellInstanceSlot = new Int32Array(initialWall.totalCells);
  const variantCounts = new Int32Array(variantCount);

  for (const cell of initialWall.cells) {
    const slot = variantCounts[cell.variant] ?? 0;
    cellInstanceSlot[cell.index] = slot;
    variantCounts[cell.variant] = slot + 1;
  }

  for (let v = 0; v < variantCount; v += 1) {
    const geo = createBrokenBlockVariant(1001 + v * 37);
    variantGeos.push(geo);
    const count = Math.max(1, variantCounts[v] ?? 0);
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.name = `WALL_variant_${v}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    variantMeshes.push(mesh);
  }

  const tempPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();
  const tempMatrix = new THREE.Matrix4();
  const tempEuler = new THREE.Euler();

  function getCellWorldCenter(col: number, row: number): THREE.Vector3 {
    return new THREE.Vector3(
      bounds.origin.x + (col + 0.5) * cellWidth,
      bounds.origin.y + (row + 0.5) * cellHeight,
      planeZ
    );
  }

  function updateCellInstance(cell: WallCell): boolean {
    const mesh = variantMeshes[cell.variant];
    const slot = cellInstanceSlot[cell.index];
    if (!mesh || slot === undefined) {
      return false;
    }

    if (cell.stage === 'gone') {
      tempMatrix.makeScale(0, 0, 0);
      mesh.setMatrixAt(slot, tempMatrix);
      return true;
    }

    const isStructural =
      cell.material === 'concrete_slab' || cell.material === 'column';
    const baseDepth = isStructural
      ? WALL_GRID.structuralCellDepth
      : WALL_GRID.cellDepth;
    const stageScale = cell.stage === 'cracked' ? 0.88 : 1.0;

    tempPos.set(
      bounds.origin.x + (cell.col + 0.5) * cellWidth + cell.jitterX,
      bounds.origin.y + (cell.row + 0.5) * cellHeight + cell.jitterY,
      planeZ + cell.jitterZ + (cell.stage === 'cracked' ? -0.04 : 0)
    );
    const isEdge = cell.col === 0 || cell.col === cols - 1 || cell.row === 0 || cell.row === rows - 1;
    // Keep organic rotation variations subtle so the torn wall reads cleanly.
    const zRot = isEdge
      ? 0
      : (cell.rotStep % 2 === 0 ? 1 : -1) * (cell.rotStep * 0.045 - 0.06);
    const yRot = cell.rotStep >= 2 ? Math.PI : 0;
    tempEuler.set(0, yRot, isStructural ? zRot * 0.35 : zRot);
    tempQuat.setFromEuler(tempEuler);

    tempScale.set(
      cellWidth * (cell.stage === 'cracked' ? 0.97 : 1.065),
      cellHeight * (cell.stage === 'cracked' ? 0.97 : 1.065),
      baseDepth * stageScale
    );
    tempMatrix.compose(tempPos, tempQuat, tempScale);
    mesh.setMatrixAt(slot, tempMatrix);

    const color =
      cell.stage === 'cracked'
        ? crackedPalette[cell.material]
        : intactPalette[cell.material];
    mesh.setColorAt(slot, color);
    return true;
  }

  function markAllMeshesDirty(dirtyMask: Uint8Array): void {
    for (let v = 0; v < variantMeshes.length; v += 1) {
      if (dirtyMask[v] === 1) {
        const mesh = variantMeshes[v];
        if (!mesh) {
          continue;
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  function syncAll(wall: WallState): void {
    const dirty = new Uint8Array(variantCount);
    for (const cell of wall.cells) {
      if (updateCellInstance(cell)) {
        dirty[cell.variant] = 1;
      }
    }
    markAllMeshesDirty(dirty);
  }

  function applyEvents(wall: WallState, events: WallEvent[]): void {
    if (events.length === 0) {
      return;
    }
    const dirty = new Uint8Array(variantCount);
    for (const ev of events) {
      if (ev.type === 'cell_damaged' || ev.type === 'cell_broken') {
        const cell = wall.cells[ev.index];
        if (cell && updateCellInstance(cell)) {
          dirty[cell.variant] = 1;
        }
      }
    }
    markAllMeshesDirty(dirty);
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
