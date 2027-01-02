/**
 * Pooled grey dust puffs and flying masonry chips (2 InstancedMeshes = 2 draw calls).
 */

import * as THREE from 'three';
import { PARTICLES } from '../sim/balance';
import { createRng } from '../sim/rng';

interface ParticleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  baseScale: number;
}

export interface ParticleSystem {
  group: THREE.Group;
  spawnImpact(pos: THREE.Vector3, intensity: number): void;
  spawnCollapse(pos: THREE.Vector3, intensity: number): void;
  step(dt: number): void;
  render(): void;
  clear(): void;
  dispose(): void;
}

export function createParticleSystem(
  isMobile: boolean,
  dressed: boolean = false
): ParticleSystem {
  const dustCount = isMobile ? PARTICLES.dustPoolMobile : PARTICLES.dustPoolDesktop;
  const chipCount = isMobile ? PARTICLES.chipPoolMobile : PARTICLES.chipPoolDesktop;
  const rng = createRng(404);

  const group = new THREE.Group();
  group.name = 'PARTICLES_group';

  const dustGeo = new THREE.IcosahedronGeometry(0.18, 0);
  const dustMat = new THREE.MeshStandardMaterial({
    color: dressed ? 0xdfd5c5 : 0xd8dce0,
    roughness: 1.0,
    metalness: 0.0,
    transparent: true,
    opacity: dressed ? 0.58 : 0.55,
    depthWrite: false,
  });
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
  dustMesh.frustumCulled = false;
  dustMesh.castShadow = false;
  dustMesh.receiveShadow = false;
  group.add(dustMesh);

  const chipGeo = new THREE.BoxGeometry(0.065, 0.045, 0.055);
  const chipMat = new THREE.MeshStandardMaterial({
    color: dressed ? 0xffffff : 0x707478,
    roughness: 0.9,
    metalness: 0.0,
  });
  const chipMesh = new THREE.InstancedMesh(chipGeo, chipMat, chipCount);
  chipMesh.frustumCulled = false;
  chipMesh.castShadow = false;
  chipMesh.receiveShadow = false;
  group.add(chipMesh);

  const chipTerra = new THREE.Color('#a85c42');
  const chipPlaster = new THREE.Color('#c8bda9');
  const chipHighlight = new THREE.Color('#efe7d6');

  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const dustSlots: ParticleSlot[] = [];
  const chipSlots: ParticleSlot[] = [];

  for (let i = 0; i < dustCount; i += 1) {
    dustMesh.setMatrixAt(i, zeroMat);
    dustSlots.push({
      active: false,
      age: 0,
      maxAge: PARTICLES.dustLifeSeconds,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      baseScale: 1,
    });
  }
  for (let i = 0; i < chipCount; i += 1) {
    chipMesh.setMatrixAt(i, zeroMat);
    chipSlots.push({
      active: false,
      age: 0,
      maxAge: PARTICLES.chipLifeSeconds,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      baseScale: 1,
    });
  }
  dustMesh.instanceMatrix.needsUpdate = true;
  chipMesh.instanceMatrix.needsUpdate = true;

  let dustCursor = 0;
  let chipCursor = 0;

  function emitDust(pos: THREE.Vector3, count: number, spread: number): void {
    for (let i = 0; i < count; i += 1) {
      const slot = dustSlots[dustCursor]!;
      dustCursor = (dustCursor + 1) % dustCount;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = PARTICLES.dustLifeSeconds * (0.75 + rng.next() * 0.5);
      slot.pos.set(
        pos.x + (rng.next() * 2 - 1) * spread,
        pos.y + (rng.next() * 2 - 1) * spread,
        pos.z + 0.25 + rng.next() * 0.2
      );
      slot.vel.set(
        (rng.next() * 2 - 1) * 1.1,
        0.55 + rng.next() * 1.2,
        0.8 + rng.next() * 1.5
      );
      slot.rot.set(rng.next() * 6, rng.next() * 6, rng.next() * 6);
      slot.angVel.set((rng.next() * 2 - 1) * 2, (rng.next() * 2 - 1) * 2, 0);
      slot.baseScale = 0.8 + rng.next() * 1.1;
    }
  }

  function emitChips(pos: THREE.Vector3, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const slot = chipSlots[chipCursor]!;
      chipCursor = (chipCursor + 1) % chipCount;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = PARTICLES.chipLifeSeconds * (0.7 + rng.next() * 0.6);
      slot.pos.set(
        pos.x + (rng.next() * 2 - 1) * 0.2,
        pos.y + (rng.next() * 2 - 1) * 0.2,
        pos.z + 0.3
      );
      slot.vel.set(
        (rng.next() * 2 - 1) * speed * 0.9,
        (0.5 + rng.next() * 1.1) * speed * 0.7,
        (1.0 + rng.next() * 1.4) * speed
      );
      slot.rot.set(rng.next() * 6, rng.next() * 6, rng.next() * 6);
      slot.angVel.set(
        (rng.next() * 2 - 1) * 14,
        (rng.next() * 2 - 1) * 14,
        (rng.next() * 2 - 1) * 14
      );
      slot.baseScale = 0.7 + rng.next() * 1.0;
      if (dressed) {
        const pick = rng.next();
        chipMesh.setColorAt(
          chipCursor === 0 ? chipCount - 1 : chipCursor - 1,
          pick < 0.22 ? chipHighlight : pick < 0.68 ? chipTerra : chipPlaster
        );
        if (chipMesh.instanceColor) {
          chipMesh.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  function spawnImpact(pos: THREE.Vector3, intensity: number): void {
    const dustN = Math.max(3, Math.round((isMobile ? 4 : 7) * intensity));
    const chipN = Math.max(5, Math.round((isMobile ? 6 : 11) * intensity));
    emitDust(pos, dustN, 0.28 * intensity);
    emitChips(pos, chipN, 3.6 + intensity * 1.6);
  }

  function spawnCollapse(pos: THREE.Vector3, intensity: number): void {
    const dustN = Math.max(5, Math.round((isMobile ? 6 : 12) * intensity));
    emitDust(pos, dustN, 0.75 * intensity);
  }

  function step(dt: number): void {
    for (const slot of dustSlots) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        continue;
      }
      slot.pos.addScaledVector(slot.vel, dt);
      slot.vel.multiplyScalar(0.95);
      slot.rot.x += slot.angVel.x * dt;
      slot.rot.y += slot.angVel.y * dt;
    }

    for (const slot of chipSlots) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        continue;
      }
      slot.vel.y -= 11.5 * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      slot.rot.x += slot.angVel.x * dt;
      slot.rot.y += slot.angVel.y * dt;
      slot.rot.z += slot.angVel.z * dt;
    }
  }

  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();
  const tempMat = new THREE.Matrix4();
  let hadActiveDust = false;
  let hadActiveChips = false;

  function render(): void {
    let anyDustActive = false;
    for (let i = 0; i < dustCount; i += 1) {
      const slot = dustSlots[i]!;
      if (!slot.active) {
        dustMesh.setMatrixAt(i, zeroMat);
        continue;
      }
      const p = slot.age / slot.maxAge;
      const scale = slot.baseScale * (0.55 + p * 1.45) * (1 - p * p);
      tempQuat.setFromEuler(slot.rot);
      tempScale.set(scale, scale, scale);
      tempMat.compose(slot.pos, tempQuat, tempScale);
      dustMesh.setMatrixAt(i, tempMat);
      anyDustActive = true;
    }
    if (anyDustActive || hadActiveDust) {
      dustMesh.instanceMatrix.needsUpdate = true;
    }
    hadActiveDust = anyDustActive;

    let anyChipActive = false;
    for (let i = 0; i < chipCount; i += 1) {
      const slot = chipSlots[i]!;
      if (!slot.active) {
        chipMesh.setMatrixAt(i, zeroMat);
        continue;
      }
      const p = slot.age / slot.maxAge;
      const scale = slot.baseScale * Math.max(0, 1 - Math.max(0, (p - 0.6) / 0.4));
      tempQuat.setFromEuler(slot.rot);
      tempScale.set(scale, scale, scale);
      tempMat.compose(slot.pos, tempQuat, tempScale);
      chipMesh.setMatrixAt(i, tempMat);
      anyChipActive = true;
    }
    if (anyChipActive || hadActiveChips) {
      chipMesh.instanceMatrix.needsUpdate = true;
    }
    hadActiveChips = anyChipActive;
  }

  function clear(): void {
    for (let i = 0; i < dustCount; i += 1) {
      dustSlots[i]!.active = false;
      dustMesh.setMatrixAt(i, zeroMat);
    }
    for (let i = 0; i < chipCount; i += 1) {
      chipSlots[i]!.active = false;
      chipMesh.setMatrixAt(i, zeroMat);
    }
    hadActiveDust = false;
    hadActiveChips = false;
    dustMesh.instanceMatrix.needsUpdate = true;
    chipMesh.instanceMatrix.needsUpdate = true;
  }

  function dispose(): void {
    dustGeo.dispose();
    dustMat.dispose();
    chipGeo.dispose();
    chipMat.dispose();
  }

  return { group, spawnImpact, spawnCollapse, step, render, clear, dispose };
}
