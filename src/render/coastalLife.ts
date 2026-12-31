/**
 * Single-draw-call Aegean coastal seagulls circling over the sea & hotel roofline.
 * Uses 1 InstancedMesh + a lightweight vertex wing-flap shader hook (uTime + aPhase).
 */

import * as THREE from 'three';

export interface CoastalLifeController {
  group: THREE.Group;
  update(elapsed: number): void;
  dispose(): void;
}

interface GullOrbit {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  scale: number;
  bobAmp: number;
}

const GULL_COUNT = 6;

const GULL_ORBITS: readonly GullOrbit[] = [
  { cx: 1.5, cy: 13.8, cz: -28, rx: 14, rz: 7.5, speed: 0.24, phase: 0.2, scale: 1.05, bobAmp: 0.55 },
  { cx: 9.0, cy: 15.2, cz: -34, rx: 17, rz: 9.0, speed: 0.21, phase: 1.7, scale: 0.96, bobAmp: 0.7 },
  { cx: -3.5, cy: 12.6, cz: -24, rx: 12, rz: 6.5, speed: 0.27, phase: 3.1, scale: 1.08, bobAmp: 0.45 },
  { cx: 16.0, cy: 14.4, cz: -38, rx: 16, rz: 8.0, speed: 0.19, phase: 4.4, scale: 0.92, bobAmp: 0.6 },
  { cx: 5.5, cy: 11.4, cz: -22, rx: 10.5, rz: 5.5, speed: 0.29, phase: 5.2, scale: 1.0, bobAmp: 0.4 },
  { cx: -7.5, cy: 16.0, cz: -36, rx: 15, rz: 8.5, speed: 0.22, phase: 2.5, scale: 0.94, bobAmp: 0.65 },
];

function buildSeagullGeometry(greyMode: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const cWhite = new THREE.Color(greyMode ? '#d4d4d4' : '#f8fafc');
  const cGrey = new THREE.Color(greyMode ? '#a3a3a3' : '#94a3b8');
  const cTip = new THREE.Color(greyMode ? '#525252' : '#1e293b');
  const cBeak = new THREE.Color(greyMode ? '#b0b0b0' : '#f59e0b');

  function pushTri(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    color: THREE.Color
  ): void {
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i += 1) {
      colors.push(color.r, color.g, color.b);
    }
  }

  // Streamlined gull body (pointing +Z nose-forward).
  pushTri([0, 0.04, 0.32], [-0.08, 0.0, -0.02], [0.08, 0.0, -0.02], cWhite);
  pushTri([0, -0.04, 0.32], [0.08, 0.0, -0.02], [-0.08, 0.0, -0.02], cWhite);
  pushTri([0, 0.04, -0.34], [0.08, 0.0, -0.02], [-0.08, 0.0, -0.02], cWhite);
  // Tiny yellow beak
  pushTri([0, 0.01, 0.44], [-0.025, 0.0, 0.31], [0.025, 0.0, 0.31], cBeak);

  // Swept inner & outer wings (left & right).
  for (const side of [-1, 1] as const) {
    // Inner gull-wing dihedral
    pushTri(
      [side * 0.06, 0.02, 0.14],
      [side * 0.42, 0.09, 0.06],
      [side * 0.06, 0.0, -0.10],
      cWhite
    );
    pushTri(
      [side * 0.42, 0.09, 0.06],
      [side * 0.38, 0.08, -0.12],
      [side * 0.06, 0.0, -0.10],
      cGrey
    );
    // Swept outer wing with dark tip
    pushTri(
      [side * 0.42, 0.09, 0.06],
      [side * 0.84, 0.01, -0.16],
      [side * 0.38, 0.08, -0.12],
      cTip
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const phases = new Float32Array(GULL_COUNT);
  for (let i = 0; i < GULL_COUNT; i += 1) {
    phases[i] = GULL_ORBITS[i]!.phase * 2.3;
  }
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  return geo;
}

export function createCoastalLife(greyMode: boolean): CoastalLifeController {
  const group = new THREE.Group();
  group.name = 'COASTAL_seagulls';

  const geo = buildSeagullGeometry(greyMode);
  const uniforms = { uTime: { value: 0 } };

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        attribute float aPhase;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wingSpan = abs(transformed.x);
        float flap = sin(uTime * 4.2 + aPhase) * 0.28 + 0.05;
        transformed.y += wingSpan * wingSpan * flap;`
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, GULL_COUNT);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  group.add(mesh);

  const dummy = new THREE.Object3D();

  function update(elapsed: number): void {
    uniforms.uTime.value = elapsed;
    for (let i = 0; i < GULL_COUNT; i += 1) {
      const o = GULL_ORBITS[i]!;
      const t = elapsed * o.speed + o.phase;
      const x = o.cx + Math.cos(t) * o.rx;
      const z = o.cz + Math.sin(t) * o.rz;
      const y = o.cy + Math.sin(t * 2.0 + o.phase) * o.bobAmp;

      const vx = -Math.sin(t) * o.rx;
      const vz = Math.cos(t) * o.rz;
      const yaw = Math.atan2(vx, vz);

      dummy.position.set(x, y, z);
      dummy.rotation.set(0.03, yaw, -0.18);
      dummy.scale.setScalar(o.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose(): void {
    geo.dispose();
    mat.dispose();
  }

  update(0);
  return { group, update, dispose };
}
