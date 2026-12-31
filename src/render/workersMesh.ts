/**
 * Stylized low-poly construction worker meshes for M7 (?workers=1).
 * Max 2 workers, shared materials (<=4), comic springy hard-hat bounce on tonk.
 * Zero injury, zero blood; hidden unless ?workers=1 and phase === 'day'.
 */

import * as THREE from 'three';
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

interface WorkerRig {
  root: THREE.Group;
  helmet: THREE.Mesh;
}

export function createWorkersMesh(): WorkersMeshController {
  const group = new THREE.Group();
  group.name = 'WORKERS_group';

  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0xf5c518,
    roughness: 0.35,
    metalness: 0.08,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.78,
    metalness: 0.0,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.88,
    metalness: 0.0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd6a57c,
    roughness: 0.82,
    metalness: 0.0,
  });

  const legsGeo = new THREE.BoxGeometry(0.36, 0.72, 0.24);
  const torsoGeo = new THREE.BoxGeometry(0.46, 0.56, 0.28);
  const headGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const helmetGeo = new THREE.SphereGeometry(
    0.22,
    12,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.62
  );
  const brimGeo = new THREE.CylinderGeometry(0.24, 0.25, 0.03, 12);

  const rigs = new Map<number, WorkerRig>();

  function getOrCreateRig(id: number): WorkerRig {
    const existing = rigs.get(id);
    if (existing) return existing;

    const root = new THREE.Group();
    root.name = `WORKER_${id}`;

    const legs = new THREE.Mesh(legsGeo, pantsMat);
    legs.position.y = 0.36;
    legs.castShadow = true;
    root.add(legs);

    const torso = new THREE.Mesh(torsoGeo, vestMat);
    torso.position.y = 1.0;
    torso.castShadow = true;
    root.add(torso);

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.44;
    head.castShadow = true;
    root.add(head);

    const helmet = new THREE.Mesh(helmetGeo, helmetMat);
    helmet.position.y = 1.48;
    helmet.castShadow = true;
    const brim = new THREE.Mesh(brimGeo, helmetMat);
    brim.position.y = 0.0;
    helmet.add(brim);
    root.add(helmet);

    group.add(root);
    const rig = { root, helmet };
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
    const visible = workers.enabled && workers.phase === 'day' && !hidden;
    group.visible = visible;
    if (!visible) return;

    const seen = new Set<number>();
    for (const w of workers.workers) {
      seen.add(w.id);
      const rig = getOrCreateRig(w.id);
      rig.root.visible = true;

      const x = wallOrigin.x + (w.col + 0.5) * cellWidth;
      const walkBob = w.tonkTimer > 0 ? 0 : Math.abs(Math.sin(w.bobPhase)) * 0.06;
      rig.root.position.set(x, wallOrigin.y + walkBob, planeFrontZ + 0.55);
      rig.root.rotation.y = w.dir > 0 ? Math.PI * 0.16 : -Math.PI * 0.16;

      if (w.tonkTimer > 0) {
        const wobble = Math.sin(w.tonkTimer * 32) * 0.35 * (w.tonkTimer / 0.75);
        rig.helmet.rotation.set(wobble, 0, wobble * 0.8);
        rig.helmet.position.y = 1.54 + Math.abs(wobble) * 0.18;
      } else {
        rig.helmet.rotation.set(0, 0, 0);
        rig.helmet.position.y = 1.48;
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
      rig.root.position.y + 1.0,
      rig.root.position.z
    );
  }

  function dispose(): void {
    legsGeo.dispose();
    torsoGeo.dispose();
    headGeo.dispose();
    helmetGeo.dispose();
    brimGeo.dispose();
    helmetMat.dispose();
    vestMat.dispose();
    pantsMat.dispose();
    skinMat.dispose();
  }

  return { group, sync, getWorkerWorldCenter, dispose };
}
