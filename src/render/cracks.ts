/**
 * Pooled procedural crack decals overlaid on cracked wall cells (1 InstancedMesh = 1 draw call).
 * Strictly greyscale charcoal lines on transparent CanvasTexture.
 */

import * as THREE from 'three';
import { CRACK_DECALS, WALL_GRID } from '../sim/balance';
import type { WallState } from '../sim/wall';

export interface CrackDecalController {
  mesh: THREE.InstancedMesh;
  sync(
    wall: WallState,
    getCellWorldCenter: (col: number, row: number) => THREE.Vector3,
    cellWidth: number,
    cellHeight: number
  ): void;
  clear(): void;
  dispose(): void;
}

function createCrackTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(26, 26, 28, 0.92)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const cx = size * 0.5;
    const cy = size * 0.5;
    const branches = [
      [
        [cx, cy],
        [cx - 20, cy - 18],
        [cx - 42, cy - 14],
        [cx - 56, cy - 30],
      ],
      [
        [cx, cy],
        [cx + 16, cy - 22],
        [cx + 38, cy - 38],
        [cx + 50, cy - 52],
      ],
      [
        [cx, cy],
        [cx + 22, cy + 12],
        [cx + 46, cy + 8],
        [cx + 58, cy + 28],
      ],
      [
        [cx, cy],
        [cx - 12, cy + 24],
        [cx - 34, cy + 40],
        [cx - 44, cy + 56],
      ],
      [
        [cx - 20, cy - 18],
        [cx - 18, cy - 42],
      ],
      [
        [cx + 22, cy + 12],
        [cx + 18, cy + 38],
      ],
    ];

    branches.forEach((pts, idx) => {
      ctx.beginPath();
      ctx.lineWidth = idx < 4 ? 4.2 : 2.5;
      pts.forEach(([x, y], pIdx) => {
        if (pIdx === 0) ctx.moveTo(x!, y!);
        else ctx.lineTo(x!, y!);
      });
      ctx.stroke();
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createCrackDecals(isMobile: boolean): CrackDecalController {
  const poolSize = isMobile ? CRACK_DECALS.poolMobile : CRACK_DECALS.poolDesktop;
  const geo = new THREE.PlaneGeometry(1, 1);
  const texture = createCrackTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, poolSize);
  mesh.name = 'WALL_crack_decals';
  mesh.frustumCulled = false;

  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < poolSize; i += 1) {
    mesh.setMatrixAt(i, zeroMat);
  }
  mesh.instanceMatrix.needsUpdate = true;

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  const tempMat = new THREE.Matrix4();

  function sync(
    wall: WallState,
    getCellWorldCenter: (col: number, row: number) => THREE.Vector3,
    cellWidth: number,
    cellHeight: number
  ): void {
    let slot = 0;
    for (const cell of wall.cells) {
      if (cell.stage !== 'cracked' || slot >= poolSize) {
        continue;
      }
      const center = getCellWorldCenter(cell.col, cell.row);
      const isStructural =
        cell.material === 'concrete_slab' || cell.material === 'column';
      const depth = isStructural
        ? WALL_GRID.structuralCellDepth
        : WALL_GRID.cellDepth;
      pos.set(
        center.x + cell.jitterX,
        center.y + cell.jitterY,
        center.z + cell.jitterZ + depth * 0.45 + 0.015
      );
      euler.set(0, 0, cell.rotStep * (Math.PI * 0.5));
      quat.setFromEuler(euler);
      const crackScale = 0.85 + (1 - cell.hp / cell.maxHp) * 0.35;
      scale.set(cellWidth * crackScale, cellHeight * crackScale, 1);
      tempMat.compose(pos, quat, scale);
      mesh.setMatrixAt(slot, tempMat);
      slot += 1;
    }

    for (let i = slot; i < poolSize; i += 1) {
      mesh.setMatrixAt(i, zeroMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function clear(): void {
    for (let i = 0; i < poolSize; i += 1) {
      mesh.setMatrixAt(i, zeroMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose(): void {
    geo.dispose();
    texture.dispose();
    mat.dispose();
  }

  return { mesh, sync, clear, dispose };
}
