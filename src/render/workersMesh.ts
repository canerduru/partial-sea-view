/**
 * Realistic articulated construction worker rig for M7 (?workers=1).
 * Uses a single vertex-colored MeshStandardMaterial per limb (shared across both
 * workers) so proportions, hi-vis vest stripes, tool belt, hard hat visor, boots,
 * mortar bucket, mason's trowel, and night scaffold stay well within budgets.
 * Zero injury, zero blood.
 */

import * as THREE from 'three';
import { WORKERS } from '../sim/balance';
import type { WorkersState } from '../sim/workers';

export interface WorkersMeshController {
  group: THREE.Group;
  sync(
    workers: WorkersState,
    wallOrigin: THREE.Vector3,
    cellWidth: number,
    cellHeight: number,
    planeFrontZ: number,
    hidden: boolean
  ): void;
  getWorkerWorldCenter(workerId: number): THREE.Vector3 | null;
  dispose(): void;
}

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: string;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const tempColor = new THREE.Color();
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const vec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    part.geo.dispose();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }

    euler.set(...(part.rot ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    vec.set(...(part.pos ?? [0, 0, 0]));
    scaleVec.set(...(part.scale ?? [1, 1, 1]));
    mat.compose(vec, quat, scaleVec);
    g.applyMatrix4(mat);

    const posAttr = g.attributes.position as THREE.BufferAttribute;
    const normAttr = g.attributes.normal as THREE.BufferAttribute;
    tempColor.set(part.color);

    for (let i = 0; i < posAttr.count; i += 1) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      colors.push(tempColor.r, tempColor.g, tempColor.b);
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return merged;
}

function buildTorsoGeo(): THREE.BufferGeometry {
  return mergeColoredParts([
    // Work shirt core + shoulders
    { geo: new THREE.BoxGeometry(0.42, 0.56, 0.25), color: '#8f9aa6', pos: [0, 0.28, 0] },
    // Hi-vis orange safety vest
    { geo: new THREE.BoxGeometry(0.445, 0.44, 0.275), color: '#ea580c', pos: [0, 0.29, 0] },
    // Reflective neon-yellow horizontal bands
    { geo: new THREE.BoxGeometry(0.455, 0.048, 0.285), color: '#facc15', pos: [0, 0.18, 0] },
    { geo: new THREE.BoxGeometry(0.455, 0.048, 0.285), color: '#facc15', pos: [0, 0.34, 0] },
    // Reflective vertical shoulder straps
    { geo: new THREE.BoxGeometry(0.052, 0.32, 0.286), color: '#facc15', pos: [-0.14, 0.38, 0] },
    { geo: new THREE.BoxGeometry(0.052, 0.32, 0.286), color: '#facc15', pos: [0.14, 0.38, 0] },
    // Shirt collar
    { geo: new THREE.CylinderGeometry(0.09, 0.11, 0.08, 10), color: '#7c8794', pos: [0, 0.56, 0] },
    // Leather tool belt + buckle + right pouch
    { geo: new THREE.BoxGeometry(0.445, 0.068, 0.278), color: '#3b2a1e', pos: [0, 0.03, 0] },
    { geo: new THREE.BoxGeometry(0.08, 0.058, 0.03), color: '#cbd5e1', pos: [0, 0.03, 0.145] },
    { geo: new THREE.BoxGeometry(0.11, 0.13, 0.085), color: '#5b3f2b', pos: [0.22, -0.02, 0.04] },
  ]);
}

function buildHeadGeo(): THREE.BufferGeometry {
  return mergeColoredParts([
    // Neck
    { geo: new THREE.CylinderGeometry(0.062, 0.072, 0.09, 10), color: '#cfa078', pos: [0, 0.03, 0] },
    // Sculpted head + nose + ears + mustache
    { geo: new THREE.SphereGeometry(0.138, 12, 10), color: '#d8a47f', pos: [0, 0.175, 0], scale: [0.92, 1.06, 0.98] },
    { geo: new THREE.BoxGeometry(0.038, 0.046, 0.052), color: '#cc936b', pos: [0, 0.165, 0.132] },
    { geo: new THREE.BoxGeometry(0.032, 0.056, 0.036), color: '#cf9770', pos: [-0.128, 0.17, 0] },
    { geo: new THREE.BoxGeometry(0.032, 0.056, 0.036), color: '#cf9770', pos: [0.128, 0.17, 0] },
    { geo: new THREE.BoxGeometry(0.085, 0.024, 0.022), color: '#423026', pos: [0, 0.122, 0.125] },
    // Brows
    { geo: new THREE.BoxGeometry(0.046, 0.014, 0.018), color: '#3b2b22', pos: [-0.046, 0.212, 0.122] },
    { geo: new THREE.BoxGeometry(0.046, 0.014, 0.018), color: '#3b2b22', pos: [0.046, 0.212, 0.122] },
    // Yellow safety hard hat shell + center ridge + curved visor brim + nape band
    {
      geo: new THREE.SphereGeometry(0.162, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56),
      color: '#f5c518',
      pos: [0, 0.228, 0],
      scale: [0.98, 0.96, 1.04],
    },
    { geo: new THREE.BoxGeometry(0.036, 0.036, 0.24), color: '#eab308', pos: [0, 0.365, -0.005] },
    { geo: new THREE.CylinderGeometry(0.176, 0.184, 0.022, 14), color: '#eab308', pos: [0, 0.225, 0.01] },
    { geo: new THREE.BoxGeometry(0.17, 0.018, 0.095), color: '#f5c518', pos: [0, 0.22, 0.165], rot: [0.12, 0, 0] },
    { geo: new THREE.BoxGeometry(0.16, 0.028, 0.04), color: '#1e293b', pos: [0, 0.195, -0.135] },
  ]);
}

function buildLegGeo(): THREE.BufferGeometry {
  // Pivot sits at hip (y = 0); extends down to boot sole (y = -0.84).
  return mergeColoredParts([
    // Upper trouser thigh
    { geo: new THREE.BoxGeometry(0.165, 0.38, 0.185), color: '#2f3e52', pos: [0, -0.19, 0] },
    // Lower trouser shin
    { geo: new THREE.BoxGeometry(0.148, 0.34, 0.168), color: '#2b394c', pos: [0, -0.54, 0] },
    // Reinforced work knee patch
    { geo: new THREE.BoxGeometry(0.122, 0.115, 0.024), color: '#475569', pos: [0, -0.40, 0.09] },
    // Leather work boot ankle + toe box + thick sole
    { geo: new THREE.BoxGeometry(0.148, 0.12, 0.19), color: '#4a3323', pos: [0, -0.75, 0.01] },
    { geo: new THREE.BoxGeometry(0.148, 0.08, 0.13), color: '#3b281b', pos: [0, -0.77, 0.12] },
    { geo: new THREE.BoxGeometry(0.156, 0.032, 0.29), color: '#1e1916', pos: [0, -0.824, 0.055] },
  ]);
}

function buildLeftArmGeo(): THREE.BufferGeometry {
  // Pivot at left shoulder (y = 0); forearm carries a grey mortar bucket.
  return mergeColoredParts([
    // Rolled shirt sleeve
    { geo: new THREE.CylinderGeometry(0.068, 0.062, 0.22, 8), color: '#8f9aa6', pos: [0, -0.09, 0] },
    // Forearm
    { geo: new THREE.CylinderGeometry(0.052, 0.046, 0.26, 8), color: '#d8a47f', pos: [0, -0.31, 0.03], rot: [-0.22, 0, 0] },
    // Leather work glove
    { geo: new THREE.BoxGeometry(0.085, 0.095, 0.09), color: '#b58a45', pos: [0, -0.46, 0.06] },
    // Mortar bucket hanging from gloved hand
    { geo: new THREE.CylinderGeometry(0.145, 0.112, 0.28, 12), color: '#64748b', pos: [0, -0.68, 0.06] },
    { geo: new THREE.CylinderGeometry(0.132, 0.132, 0.024, 12), color: '#9ca3af', pos: [0, -0.555, 0.06] },
    { geo: new THREE.CylinderGeometry(0.152, 0.152, 0.022, 12), color: '#334155', pos: [0, -0.54, 0.06] },
  ]);
}

function buildRightArmGeo(): THREE.BufferGeometry {
  // Pivot at right shoulder (y = 0); gloved hand holds a wooden-handled steel trowel (mala).
  return mergeColoredParts([
    // Rolled shirt sleeve
    { geo: new THREE.CylinderGeometry(0.068, 0.062, 0.22, 8), color: '#8f9aa6', pos: [0, -0.09, 0] },
    // Forearm
    { geo: new THREE.CylinderGeometry(0.052, 0.046, 0.27, 8), color: '#d8a47f', pos: [0, -0.30, 0.04], rot: [-0.28, 0, 0] },
    // Leather work glove
    { geo: new THREE.BoxGeometry(0.085, 0.095, 0.09), color: '#b58a45', pos: [0, -0.45, 0.09] },
    // Mason's trowel handle + cranked neck + diamond steel blade
    { geo: new THREE.CylinderGeometry(0.02, 0.022, 0.14, 8), color: '#8c5a2b', pos: [0, -0.44, 0.18], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.BoxGeometry(0.016, 0.045, 0.06), color: '#94a3b8', pos: [0, -0.43, 0.27] },
    { geo: new THREE.BoxGeometry(0.11, 0.012, 0.19), color: '#cbd5e1', pos: [0, -0.415, 0.37], rot: [-0.08, 0, 0] },
  ]);
}

function buildScaffoldGeo(): THREE.BufferGeometry {
  // Deck top sits at y = 0; legs drop down to ground y = -6.0 (clipped cleanly by slab).
  const h = 4.6;
  const parts: ColoredPart[] = [
    // Wooden deck planks
    { geo: new THREE.BoxGeometry(1.75, 0.08, 0.72), color: '#9c7248', pos: [0, -0.04, 0] },
    // Toe-board edge
    { geo: new THREE.BoxGeometry(1.75, 0.12, 0.04), color: '#825b37', pos: [0, 0.06, 0.34] },
    // Four vertical galvanized steel standards
    { geo: new THREE.CylinderGeometry(0.03, 0.03, h, 6), color: '#94a3b8', pos: [-0.82, -h * 0.5 + 0.8, -0.32] },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, h, 6), color: '#94a3b8', pos: [0.82, -h * 0.5 + 0.8, -0.32] },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, h, 6), color: '#94a3b8', pos: [-0.82, -h * 0.5 + 0.8, 0.32] },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, h, 6), color: '#94a3b8', pos: [0.82, -h * 0.5 + 0.8, 0.32] },
    // Guardrail + midrail
    { geo: new THREE.BoxGeometry(1.7, 0.035, 0.035), color: '#cbd5e1', pos: [0, 0.82, 0.32] },
    { geo: new THREE.BoxGeometry(1.7, 0.035, 0.035), color: '#cbd5e1', pos: [0, 0.42, 0.32] },
    // Diagonal X-brace
    { geo: new THREE.BoxGeometry(2.1, 0.025, 0.025), color: '#64748b', pos: [0, -0.85, 0.32], rot: [0, 0, 0.62] },
    { geo: new THREE.BoxGeometry(2.1, 0.025, 0.025), color: '#64748b', pos: [0, -0.85, 0.32], rot: [0, 0, -0.62] },
  ];
  return mergeColoredParts(parts);
}

interface WorkerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  scaffold: THREE.Mesh;
}

export function createWorkersMesh(isMobile = false): WorkersMeshController {
  const group = new THREE.Group();
  group.name = 'WORKERS_group';

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
  });

  const torsoGeo = buildTorsoGeo();
  const headGeo = buildHeadGeo();
  const legGeo = buildLegGeo();
  const leftArmGeo = buildLeftArmGeo();
  const rightArmGeo = buildRightArmGeo();
  const scaffoldGeo = buildScaffoldGeo();

  const cast = !isMobile;
  const rigs = new Map<number, WorkerRig>();

  function getOrCreateRig(id: number): WorkerRig {
    const existing = rigs.get(id);
    if (existing) return existing;

    const root = new THREE.Group();
    root.name = `WORKER_${id}`;

    const body = new THREE.Group();
    root.add(body);

    const torso = new THREE.Mesh(torsoGeo, sharedMat);
    torso.position.y = 0.84;
    torso.castShadow = cast;
    body.add(torso);

    const head = new THREE.Mesh(headGeo, sharedMat);
    head.position.set(0, 1.4, 0);
    head.castShadow = cast;
    body.add(head);

    const leftLeg = new THREE.Mesh(legGeo, sharedMat);
    leftLeg.position.set(-0.11, 0.84, 0);
    leftLeg.castShadow = cast;
    body.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, sharedMat);
    rightLeg.position.set(0.11, 0.84, 0);
    rightLeg.castShadow = cast;
    body.add(rightLeg);

    const leftArm = new THREE.Mesh(leftArmGeo, sharedMat);
    leftArm.position.set(-0.275, 1.33, 0);
    leftArm.castShadow = cast;
    body.add(leftArm);

    const rightArm = new THREE.Mesh(rightArmGeo, sharedMat);
    rightArm.position.set(0.275, 1.33, 0);
    rightArm.castShadow = cast;
    body.add(rightArm);

    const scaffold = new THREE.Mesh(scaffoldGeo, sharedMat);
    scaffold.position.set(0, 0, 0);
    scaffold.visible = false;
    scaffold.castShadow = cast;
    scaffold.receiveShadow = true;
    root.add(scaffold);

    group.add(root);
    const rig: WorkerRig = {
      root,
      body,
      head,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      scaffold,
    };
    rigs.set(id, rig);
    return rig;
  }

  function sync(
    workers: WorkersState,
    wallOrigin: THREE.Vector3,
    cellWidth: number,
    cellHeight: number,
    planeFrontZ: number,
    hidden: boolean
  ): void {
    const visible = workers.enabled && !hidden;
    group.visible = visible;
    if (!visible) return;

    const seen = new Set<number>();
    for (const w of workers.workers) {
      seen.add(w.id);
      const rig = getOrCreateRig(w.id);
      rig.root.visible = true;

      const x = wallOrigin.x + (w.col + 0.5) * cellWidth;
      const elevationRows = Math.max(0, w.row - WORKERS.patrolRow);
      const footY = wallOrigin.y + elevationRows * cellHeight;
      const isWalking = w.activity === 'walk' && w.tonkTimer <= 0;
      const walkBob = isWalking ? Math.abs(Math.sin(w.bobPhase)) * 0.055 : 0;

      rig.root.position.set(x, footY, planeFrontZ + 0.62);
      rig.body.position.y = walkBob;
      rig.body.rotation.y = w.facingAngle;

      // Show rolling steel scaffold under boots whenever elevated above the slab.
      rig.scaffold.visible = elevationRows >= 0.45;

      if (w.tonkTimer > 0) {
        // Comic springy helmet-tonk recoil (no injury, no blood).
        const tNorm = w.tonkTimer / WORKERS.tonkDurationSeconds;
        const wobble = Math.sin(w.tonkTimer * 34) * 0.32 * tNorm;
        rig.head.rotation.set(wobble, 0, wobble * 0.85);
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = -0.3;
        rig.rightArm.rotation.x = -0.45;
      } else if (w.activity === 'patch') {
        // Active mason trowel slap toward the wall!
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = -0.25;
        rig.rightArm.rotation.x = -1.15 + Math.sin(w.trowelPhase) * 0.42;
        rig.head.rotation.set(-0.22 + Math.sin(w.trowelPhase * 0.5) * 0.08, 0, 0);
      } else if (w.activity === 'inspect') {
        // Hands steady, looking up at the damaged hole with slight head scan.
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = -0.08;
        rig.rightArm.rotation.x = -0.42 + Math.sin(w.trowelPhase) * 0.12;
        rig.head.rotation.set(-0.36, Math.sin(w.trowelPhase * 0.45) * 0.34, 0);
      } else {
        // Natural striding gait.
        const stride = Math.sin(w.bobPhase) * 0.52;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = -stride * 0.28;
        rig.rightArm.rotation.x = -stride * 0.48;
        rig.head.rotation.set(0, 0, 0);
      }
    }

    for (const [id, rig] of rigs.entries()) {
      if (!seen.has(id)) {
        rig.root.visible = false;
      }
    }
  }

  function getWorkerWorldCenter(workerId: number): THREE.Vector3 | null {
    const rig = rigs.get(workerId);
    if (!rig || !group.visible || !rig.root.visible) return null;
    return new THREE.Vector3(
      rig.root.position.x,
      rig.root.position.y + 1.05,
      rig.root.position.z
    );
  }

  function dispose(): void {
    torsoGeo.dispose();
    headGeo.dispose();
    legGeo.dispose();
    leftArmGeo.dispose();
    rightArmGeo.dispose();
    scaffoldGeo.dispose();
    sharedMat.dispose();
  }

  return { group, sync, getWorkerWorldCenter, dispose };
}
