/**
 * Falling debris pool powered by Rapier (@dimforge/rapier3d-compat).
 * Kept completely outside src/sim/ so simulation remains pure and deterministic.
 * Falls back cleanly to a lightweight ballistic updater if Rapier WASM fails.
 */

import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { DEBRIS_POOL, FIXED_DT } from '../sim/balance';
import { createRng } from '../sim/rng';
import type { CellMaterial } from '../sim/wall';
import { createDressedMaterial } from './shaders/surface';

interface DebrisBody {
  active: boolean;
  meshIndex: number;
  slotIndex: number;
  age: number;
  sleepTime: number;
  shrinking: boolean;
  shrinkTimer: number;
  baseScale: THREE.Vector3;
  prevPos: THREE.Vector3;
  currPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currQuat: THREE.Quaternion;
  rapierBody: RAPIER.RigidBody | null;
  fallbackVel: THREE.Vector3;
  fallbackAngVel: THREE.Vector3;
  color: THREE.Color;
}

export interface DebrisController {
  group: THREE.Group;
  readonly poolSize: number;
  readonly usingRapier: boolean;
  spawnChunk(
    position: THREE.Vector3,
    impactPos: THREE.Vector3,
    material: CellMaterial,
    cause: 'hit' | 'collapse' | 'surprise'
  ): void;
  stepPhysics(dt?: number): void;
  renderInterpolated(alpha: number): void;
  getActiveCount(): number;
  clear(): void;
  dispose(): void;
}

const GREY_DEBRIS_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#8a8a8a'),
  bare_brick: new THREE.Color('#6f6f6f'),
  patch_brick: new THREE.Color('#969696'),
  concrete_slab: new THREE.Color('#787878'),
  column: new THREE.Color('#666666'),
};

const DRESSED_DEBRIS_COLORS: Record<CellMaterial, THREE.Color> = {
  plaster_brick: new THREE.Color('#b66a4b'),
  bare_brick: new THREE.Color('#9c4a30'),
  patch_brick: new THREE.Color('#d49b7a'),
  concrete_slab: new THREE.Color('#9c9487'),
  column: new THREE.Color('#878075'),
};

function createDebrisGeo(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const geo = new THREE.BoxGeometry(0.24, 0.16, 0.18, 1, 1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.72 + rng.next() * 0.5),
      pos.getY(i) * (0.72 + rng.next() * 0.5),
      pos.getZ(i) * (0.72 + rng.next() * 0.5)
    );
  }
  const faceted = geo.toNonIndexed();
  geo.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

export async function createDebrisPool(
  isMobile: boolean,
  floorAnchor: THREE.Vector3,
  seed: number = 707,
  dressed: boolean = false
): Promise<DebrisController> {
  const debrisColors = dressed ? DRESSED_DEBRIS_COLORS : GREY_DEBRIS_COLORS;
  const poolSize = isMobile ? DEBRIS_POOL.mobile : DEBRIS_POOL.desktop;
  const rng = createRng(seed);

  let world: RAPIER.World | null = null;
  let usingRapier = false;

  try {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
    world.timestep = FIXED_DT;

    // Static catch slab matching HOTEL_facade lower floor slab exactly
    // (y_bl in [-1.25, 5.20] -> z_three centered at -1.975, half-depth 3.22).
    const floorBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        floorAnchor.x,
        floorAnchor.y - DEBRIS_POOL.floorThickness * 0.5,
        floorAnchor.z
      )
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        14.5,
        DEBRIS_POOL.floorThickness * 0.5,
        DEBRIS_POOL.floorHalfDepth
      )
        .setFriction(0.85)
        .setRestitution(0.12),
      floorBody
    );

    // Side bay catch curbs aligned with the slab depth so rubble piles cleanly.
    for (const side of [-1, 1] as const) {
      const curbBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(
          floorAnchor.x + side * 6.9,
          floorAnchor.y + 3.5,
          floorAnchor.z
        )
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.35, 3.8, DEBRIS_POOL.floorHalfDepth)
          .setFriction(0.7),
        curbBody
      );
    }

    usingRapier = true;
  } catch (err) {
    console.warn('Rapier init failed; using fallback ballistic debris.', err);
    world = null;
    usingRapier = false;
  }

  const group = new THREE.Group();
  group.name = 'DEBRIS_pool';

  const mat = dressed
    ? createDressedMaterial('DEBRIS_mat', 0xffffff, 'concrete', 0.94, 0.0, isMobile)
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.0,
      });

  const variantCount = 3;
  const perVariant = Math.ceil(poolSize / variantCount);
  const geos: THREE.BufferGeometry[] = [];
  const meshes: THREE.InstancedMesh[] = [];
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  for (let v = 0; v < variantCount; v += 1) {
    const geo = createDebrisGeo(900 + v * 53);
    geos.push(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, perVariant);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (let s = 0; s < perVariant; s += 1) {
      mesh.setMatrixAt(s, zeroMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    meshes.push(mesh);
  }

  const bodies: DebrisBody[] = [];
  for (let i = 0; i < poolSize; i += 1) {
    const meshIndex = i % variantCount;
    const slotIndex = Math.floor(i / variantCount);
    let rapierBody: RAPIER.RigidBody | null = null;

    if (world) {
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, -100, 0)
        .setLinearDamping(0.35)
        .setAngularDamping(0.45)
        .setCanSleep(true);
      rapierBody = world.createRigidBody(desc);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.11, 0.08, 0.09)
          .setDensity(1.8)
          .setFriction(0.85)
          .setRestitution(0.15),
        rapierBody
      );
      rapierBody.setEnabled(false);
    }

    bodies.push({
      active: false,
      meshIndex,
      slotIndex,
      age: 0,
      sleepTime: 0,
      shrinking: false,
      shrinkTimer: 0,
      baseScale: new THREE.Vector3(1, 1, 1),
      prevPos: new THREE.Vector3(0, -100, 0),
      currPos: new THREE.Vector3(0, -100, 0),
      prevQuat: new THREE.Quaternion(),
      currQuat: new THREE.Quaternion(),
      rapierBody,
      fallbackVel: new THREE.Vector3(),
      fallbackAngVel: new THREE.Vector3(),
      color: new THREE.Color('#808080'),
    });
  }

  let cursor = 0;
  let activeCount = 0;

  function pickBody(): DebrisBody {
    // 1. Prefer an inactive slot first.
    for (let offset = 0; offset < poolSize; offset += 1) {
      const idx = (cursor + offset) % poolSize;
      const body = bodies[idx]!;
      if (!body.active) {
        cursor = (idx + 1) % poolSize;
        return body;
      }
    }
    // 2. Prefer an already-shrinking body so mid-air chunks keep falling.
    let bestShrinking: DebrisBody | null = null;
    for (const body of bodies) {
      if (body.shrinking && (!bestShrinking || body.shrinkTimer > bestShrinking.shrinkTimer)) {
        bestShrinking = body;
      }
    }
    if (bestShrinking) {
      return bestShrinking;
    }
    // 3. Next, recycle the longest-sleeping body.
    let bestSleeping: DebrisBody | null = null;
    for (const body of bodies) {
      if (body.sleepTime > 0 && (!bestSleeping || body.sleepTime > bestSleeping.sleepTime)) {
        bestSleeping = body;
      }
    }
    if (bestSleeping) {
      return bestSleeping;
    }
    // 4. Last resort: recycle the oldest active body.
    let oldest = bodies[0]!;
    for (const body of bodies) {
      if (body.age > oldest.age) {
        oldest = body;
      }
    }
    return oldest;
  }

  function spawnChunk(
    position: THREE.Vector3,
    impactPos: THREE.Vector3,
    material: CellMaterial,
    cause: 'hit' | 'collapse' | 'surprise'
  ): void {
    const body = pickBody();
    if (!body.active) {
      activeCount += 1;
    }

    body.active = true;
    body.age = 0;
    body.sleepTime = 0;
    body.shrinking = false;
    body.shrinkTimer = 0;

    const scaleFactor = cause === 'collapse' ? 0.9 + rng.next() * 0.55 : 0.65 + rng.next() * 0.55;
    body.baseScale.set(
      scaleFactor * (0.85 + rng.next() * 0.35),
      scaleFactor * (0.75 + rng.next() * 0.4),
      scaleFactor * (0.8 + rng.next() * 0.35)
    );

    const sx = position.x + (rng.next() * 2 - 1) * 0.14;
    const sy = position.y + (rng.next() * 2 - 1) * 0.14;
    const sz = position.z + (rng.next() * 2 - 1) * 0.18 + 0.12;

    const euler = new THREE.Euler(
      rng.next() * Math.PI * 2,
      rng.next() * Math.PI * 2,
      rng.next() * Math.PI * 2
    );
    body.prevPos.set(sx, sy, sz);
    body.currPos.set(sx, sy, sz);
    body.prevQuat.setFromEuler(euler);
    body.currQuat.copy(body.prevQuat);

    // Outward velocity slightly biased toward the balcony (+Z in Three.js)
    // so most rubble lands and piles on the lower hotel slab.
    const dx = sx - impactPos.x;
    const dy = sy - impactPos.y;
    const outBias = cause === 'hit' ? 0.9 + rng.next() * 1.4 : 0.15 + rng.next() * 0.75;
    const vx = dx * (cause === 'hit' ? 0.85 : 0.2) + (rng.next() * 2 - 1) * 1.1;
    const vy = (cause === 'hit' ? 0.9 + dy * 0.3 : 0.15) + rng.next() * 1.0;
    const vz = outBias + (rng.next() * 2 - 1) * 0.6;

    const ax = (rng.next() * 2 - 1) * 7.5;
    const ay = (rng.next() * 2 - 1) * 7.5;
    const az = (rng.next() * 2 - 1) * 7.5;

    if (body.rapierBody) {
      body.rapierBody.setEnabled(true);
      body.rapierBody.setTranslation({ x: sx, y: sy, z: sz }, true);
      body.rapierBody.setRotation(
        {
          x: body.currQuat.x,
          y: body.currQuat.y,
          z: body.currQuat.z,
          w: body.currQuat.w,
        },
        true
      );
      body.rapierBody.setLinvel({ x: vx, y: vy, z: vz }, true);
      body.rapierBody.setAngvel({ x: ax, y: ay, z: az }, true);
      body.rapierBody.wakeUp();
    } else {
      body.fallbackVel.set(vx, vy, vz);
      body.fallbackAngVel.set(ax, ay, az);
    }

    body.color.copy(debrisColors[material]);
    const mesh = meshes[body.meshIndex];
    if (mesh) {
      mesh.setColorAt(body.slotIndex, body.color);
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  function deactivateBody(body: DebrisBody): void {
    if (!body.active) {
      return;
    }
    body.active = false;
    body.shrinking = false;
    body.shrinkTimer = 0;
    activeCount = Math.max(0, activeCount - 1);
    if (body.rapierBody) {
      body.rapierBody.setEnabled(false);
    }
    const mesh = meshes[body.meshIndex];
    if (mesh) {
      mesh.setMatrixAt(body.slotIndex, zeroMat);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  const deltaQuat = new THREE.Quaternion();
  const deltaEuler = new THREE.Euler();

  function stepPhysics(dt: number = FIXED_DT): void {
    if (world) {
      world.timestep = dt;
      world.step();
    }

    for (const body of bodies) {
      if (!body.active) {
        continue;
      }

      body.prevPos.copy(body.currPos);
      body.prevQuat.copy(body.currQuat);
      body.age += dt;

      if (body.rapierBody) {
        const t = body.rapierBody.translation();
        const r = body.rapierBody.rotation();
        const lv = body.rapierBody.linvel();
        body.currPos.set(t.x, t.y, t.z);
        body.currQuat.set(r.x, r.y, r.z, r.w);

        const speed = Math.hypot(lv.x, lv.y, lv.z);
        if (speed < DEBRIS_POOL.sleepLinearThreshold) {
          body.sleepTime += dt;
        } else {
          body.sleepTime = 0;
        }
      } else {
        body.fallbackVel.y -= 9.81 * dt;
        body.currPos.addScaledVector(body.fallbackVel, dt);
        if (body.currPos.y < floorAnchor.y + 0.08) {
          body.currPos.y = floorAnchor.y + 0.08;
          body.fallbackVel.y *= -0.2;
          body.fallbackVel.x *= 0.72;
          body.fallbackVel.z *= 0.72;
          body.fallbackAngVel.multiplyScalar(0.65);
        }
        deltaEuler.set(
          body.fallbackAngVel.x * dt,
          body.fallbackAngVel.y * dt,
          body.fallbackAngVel.z * dt
        );
        deltaQuat.setFromEuler(deltaEuler);
        body.currQuat.premultiply(deltaQuat).normalize();
      }

      if (
        !body.shrinking &&
        (body.sleepTime >= DEBRIS_POOL.sleepSettleSeconds ||
          body.age >= DEBRIS_POOL.maxAgeSeconds)
      ) {
        body.shrinking = true;
        body.shrinkTimer = 0;
      }

      if (body.shrinking) {
        body.shrinkTimer += dt;
      }

      if (
        body.currPos.y < -15 ||
        body.shrinkTimer >= DEBRIS_POOL.shrinkDurationSeconds
      ) {
        deactivateBody(body);
      }
    }
  }

  const interpPos = new THREE.Vector3();
  const interpQuat = new THREE.Quaternion();
  const interpScale = new THREE.Vector3();
  const tempMat = new THREE.Matrix4();

  function renderInterpolated(alpha: number): void {
    const t = Math.max(0, Math.min(1, alpha));
    const dirty = new Uint8Array(variantCount);

    for (const body of bodies) {
      if (!body.active) {
        continue;
      }

      interpPos.lerpVectors(body.prevPos, body.currPos, t);
      interpQuat.slerpQuaternions(body.prevQuat, body.currQuat, t);

      const shrink = body.shrinking
        ? Math.max(0, 1 - body.shrinkTimer / DEBRIS_POOL.shrinkDurationSeconds)
        : 1;

      interpScale.copy(body.baseScale).multiplyScalar(shrink);
      tempMat.compose(interpPos, interpQuat, interpScale);

      const mesh = meshes[body.meshIndex];
      if (mesh) {
        mesh.setMatrixAt(body.slotIndex, tempMat);
        dirty[body.meshIndex] = 1;
      }
    }

    for (let v = 0; v < variantCount; v += 1) {
      if (dirty[v] === 1) {
        meshes[v]!.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function clear(): void {
    for (const body of bodies) {
      if (body.active) {
        deactivateBody(body);
      }
    }
    cursor = 0;
  }

  function dispose(): void {
    for (const geo of geos) {
      geo.dispose();
    }
    mat.dispose();
    if (world) {
      world.free();
      world = null;
    }
  }

  return {
    group,
    poolSize,
    usingRapier,
    spawnChunk,
    stepPhysics,
    renderInterpolated,
    getActiveCount: () => activeCount,
    clear,
    dispose,
  };
}
