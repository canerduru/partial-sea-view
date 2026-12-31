/**
 * Pure TypeScript worker inspection, patrol, brick-by-brick night patching,
 * and strike state for M7 (?workers=1).
 * Zero three.js, zero DOM dependencies, deterministic.
 */

import { WORKERS } from './balance';
import type { SeededRng } from './rng';
import type { PlannedPatchCell, WallState } from './wall';

export type DayNightPhase = 'day' | 'night_patch';
export type WorkerActivity = 'walk' | 'inspect' | 'patch';

export interface WorkerActor {
  id: number;
  col: number;
  row: number;
  dir: -1 | 1;
  speedCols: number;
  bobPhase: number;
  tonkTimer: number;
  activity: WorkerActivity;
  targetCol: number;
  targetRow: number;
  activityTimer: number;
  facingAngle: number;
  trowelPhase: number;
}

export interface WorkersState {
  enabled: boolean;
  dayNumber: number;
  dayElapsedSeconds: number;
  phase: DayNightPhase;
  nightTimer: number;
  openedThisDay: number;
  lastNightPatchedCount: number;
  strikesThisDay: 0 | 1 | 2 | 3;
  confiscatedSeconds: number;
  totalWorkerHits: number;
  totalPatchedBricks: number;
  workers: WorkerActor[];
  pendingPatches: PlannedPatchCell[];
  patchAccumulator: number;
  nightPatchInterval: number;
  laidThisNight: number;
}

export function createWorkersState(enabled: boolean): WorkersState {
  return {
    enabled,
    dayNumber: 1,
    dayElapsedSeconds: 0,
    phase: 'day',
    nightTimer: 0,
    openedThisDay: 0,
    lastNightPatchedCount: 0,
    strikesThisDay: 0,
    confiscatedSeconds: 0,
    totalWorkerHits: 0,
    totalPatchedBricks: 0,
    workers: [],
    pendingPatches: [],
    patchAccumulator: 0,
    nightPatchInterval: WORKERS.patchStepSeconds,
    laidThisNight: 0,
  };
}

export function findWorkerAtCell(
  state: WorkersState,
  col: number,
  row: number
): WorkerActor | null {
  if (!state.enabled || state.phase !== 'day') {
    return null;
  }
  for (const w of state.workers) {
    if (
      Math.abs(col - w.col) <= WORKERS.hitboxHalfCols &&
      Math.abs(row - w.row) <= WORKERS.hitboxHalfRows
    ) {
      return w;
    }
  }
  return null;
}

function clampCol(col: number): number {
  return Math.max(WORKERS.patrolMinCol, Math.min(WORKERS.patrolMaxCol, col));
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * Math.min(1, Math.max(0, t));
}

function pickDamageInspectCol(
  wall: WallState,
  workerId: number,
  rng?: SeededRng
): number {
  const damaged = wall.cells.filter((c) => c.stage !== 'intact');
  if (damaged.length === 0) {
    return workerId === 1 ? 12 : 22;
  }
  const idx = rng
    ? Math.floor(rng.next() * damaged.length)
    : (damaged.length * workerId) % damaged.length;
  return clampCol(damaged[idx]!.col);
}

/**
 * Ensures at least one worker exists and returns newly spawned worker IDs.
 */
export function ensureWorkersSpawned(
  state: WorkersState,
  wall: WallState,
  forceOne = false
): number[] {
  const spawned: number[] = [];
  if (!state.enabled) return spawned;

  const shouldSpawnFirst =
    forceOne || wall.brokenCells >= WORKERS.spawnMinBrokenCells;
  if (shouldSpawnFirst && state.workers.length === 0) {
    const targetCol = pickDamageInspectCol(wall, 1);
    const startCol = Math.max(WORKERS.patrolMinCol, Math.min(WORKERS.patrolMaxCol, targetCol - 4));
    state.workers.push({
      id: 1,
      col: startCol,
      row: WORKERS.patrolRow,
      dir: targetCol >= startCol ? 1 : -1,
      speedCols: WORKERS.patrolSpeedColsPerSec,
      bobPhase: 0,
      tonkTimer: 0,
      activity: 'walk',
      targetCol,
      targetRow: WORKERS.patrolRow,
      activityTimer: 0,
      facingAngle: targetCol >= startCol ? Math.PI * 0.5 : -Math.PI * 0.5,
      trowelPhase: 0,
    });
    spawned.push(1);
  }

  if (
    wall.seaViewPercent >= WORKERS.spawnMinViewPercent &&
    wall.seaViewPercent < 100 &&
    state.workers.length < WORKERS.maxActiveWorkers
  ) {
    const targetCol = pickDamageInspectCol(wall, 2);
    state.workers.push({
      id: 2,
      col: WORKERS.patrolMaxCol - 1,
      row: WORKERS.patrolRow,
      dir: -1,
      speedCols: WORKERS.patrolSpeedColsPerSec * 1.12,
      bobPhase: 1.9,
      tonkTimer: 0,
      activity: 'walk',
      targetCol,
      targetRow: WORKERS.patrolRow,
      activityTimer: 0,
      facingAngle: -Math.PI * 0.5,
      trowelPhase: 0.7,
    });
    spawned.push(2);
  }

  return spawned;
}

export function stepWorkersPatrol(
  state: WorkersState,
  wall: WallState,
  dt: number,
  rng?: SeededRng
): number[] {
  if (!state.enabled || state.phase !== 'day') {
    return [];
  }

  state.dayElapsedSeconds += dt;
  if (state.confiscatedSeconds > 0) {
    state.confiscatedSeconds = Math.max(0, state.confiscatedSeconds - dt);
  }

  const spawnedIds =
    wall.seaViewPercent < 100 ? ensureWorkersSpawned(state, wall) : [];

  for (const w of state.workers) {
    if (w.tonkTimer > 0) {
      w.tonkTimer = Math.max(0, w.tonkTimer - dt);
      w.facingAngle = lerpAngle(w.facingAngle, 0, dt * 6);
      continue;
    }

    w.row += (WORKERS.patrolRow - w.row) * Math.min(1, dt * 6);

    if (w.activity === 'inspect') {
      w.activityTimer -= dt;
      // Face the wall (toward -Z in Three.js -> facingAngle PI).
      w.facingAngle = lerpAngle(w.facingAngle, Math.PI, dt * 7);
      w.trowelPhase += dt * 3.2;
      if (w.activityTimer <= 0) {
        w.activity = 'walk';
        w.targetCol = pickDamageInspectCol(wall, w.id, rng);
        if (Math.abs(w.targetCol - w.col) < 2.2) {
          w.targetCol = clampCol(w.col + (w.dir > 0 ? 5 : -5));
        }
      }
      continue;
    }

    // Walk toward damaged hole column.
    const dx = w.targetCol - w.col;
    if (Math.abs(dx) <= 0.35) {
      w.col = w.targetCol;
      w.activity = 'inspect';
      w.activityTimer = WORKERS.inspectDurationSeconds * (0.85 + (rng ? rng.next() * 0.3 : 0.15));
      continue;
    }

    w.dir = dx >= 0 ? 1 : -1;
    w.col = clampCol(w.col + w.dir * w.speedCols * dt);
    w.bobPhase += dt * 8.4;
    const walkYaw = w.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    w.facingAngle = lerpAngle(w.facingAngle, walkYaw, dt * 10);
  }

  return spawnedIds;
}

export interface ReadyPatch {
  brick: PlannedPatchCell;
  workerId: number;
}

/**
 * Advances night brick-laying choreography: moves worker(s) directly to each
 * upcoming brick (raising onto scaffold when row >= 3.5) and emits bricks one
 * by one at nightPatchInterval.
 */
export function stepWorkersNightPatch(
  state: WorkersState,
  dt: number
): ReadyPatch[] {
  const ready: ReadyPatch[] = [];
  if (!state.enabled || state.phase !== 'night_patch') {
    return ready;
  }

  state.nightTimer -= dt;
  const next = state.pendingPatches[0];

  for (let i = 0; i < state.workers.length; i += 1) {
    const w = state.workers[i]!;
    const target = state.pendingPatches[Math.min(i, state.pendingPatches.length - 1)];
    if (target) {
      w.targetCol = target.col;
      w.targetRow = Math.max(WORKERS.patrolRow, target.row);
      const dx = w.targetCol - w.col;
      w.dir = dx >= 0 ? 1 : -1;
      w.col += dx * Math.min(1, dt * 7.5);
      w.row += (w.targetRow - w.row) * Math.min(1, dt * 7.5);
      w.activity = 'patch';
      w.facingAngle = lerpAngle(w.facingAngle, Math.PI, dt * 9);
      w.trowelPhase += dt * 14.0;
    } else {
      w.activity = 'inspect';
      w.trowelPhase += dt * 2.0;
    }
  }

  if (next) {
    state.patchAccumulator += dt;
    while (
      state.pendingPatches.length > 0 &&
      state.patchAccumulator >= state.nightPatchInterval
    ) {
      state.patchAccumulator -= state.nightPatchInterval;
      const brick = state.pendingPatches.shift()!;
      const workerId = state.workers[0]?.id ?? 1;
      ready.push({ brick, workerId });
    }
  }

  return ready;
}

export function cloneWorkersForRender(state: WorkersState): WorkersState {
  return {
    ...state,
    workers: state.workers.map((w) => ({ ...w })),
    pendingPatches: [...state.pendingPatches],
  };
}
