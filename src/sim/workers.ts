/**
 * Pure TypeScript 5-worker multi-floor inspection, patrol, brick-by-brick
 * night patching, and strike state for M7 (?workers=1).
 * Zero three.js, zero DOM dependencies, deterministic.
 */

import { WORKERS } from './balance';
import type { SeededRng } from './rng';
import type { PlannedPatchCell, WallState } from './wall';

export type DayNightPhase = 'day' | 'night_patch';
export type WorkerActivity = 'walk' | 'inspect' | 'patch';
export type WorkerRole =
  | 'mason'
  | 'foreman'
  | 'carrier'
  | 'scaffold_mason'
  | 'inspector';

export interface WorkerActor {
  id: number;
  role: WorkerRole;
  floor: 0 | 1;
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

export function getHomeRow(floor: 0 | 1): number {
  return floor === 1 ? WORKERS.upperPatrolRow : WORKERS.patrolRow;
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
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * Math.min(1, Math.max(0, t));
}

function pickDamageInspectCol(
  wall: WallState,
  workerId: number,
  floor: 0 | 1,
  rng?: SeededRng,
  existingCols: number[] = []
): number {
  const defaults = [8, 15, 23, 11, 21];
  const fallback = defaults[(workerId - 1) % defaults.length] ?? 15;
  const preferred = wall.cells.filter(
    (c) =>
      c.stage !== 'intact' && (floor === 1 ? c.row >= 7 : c.row <= 10)
  );
  const pool =
    preferred.length > 0
      ? preferred
      : wall.cells.filter((c) => c.stage !== 'intact');
  if (pool.length === 0) {
    return clampCol(fallback);
  }
  const spaced =
    existingCols.length > 0
      ? pool.filter((c) => existingCols.every((oc) => Math.abs(c.col - oc) >= 2.8))
      : pool;
  const finalPool = spaced.length > 0 ? spaced : pool;
  const idx = rng
    ? Math.floor(rng.next() * finalPool.length)
    : (finalPool.length * workerId + workerId * 3) % finalPool.length;
  return clampCol(finalPool[idx]!.col);
}

/**
 * Progressively spawns up to 5 multi-floor crew members and returns newly spawned IDs.
 */
export function ensureWorkersSpawned(
  state: WorkersState,
  wall: WallState,
  forceOne = false
): number[] {
  const spawned: number[] = [];
  if (!state.enabled) return spawned;

  const existingIds = new Set(state.workers.map((w) => w.id));
  const startPositions = [
    WORKERS.patrolMinCol + 1,
    WORKERS.patrolMaxCol - 1,
    WORKERS.patrolMinCol + 3,
    WORKERS.patrolMaxCol - 3,
    WORKERS.patrolMinCol + 5,
  ];

  for (let i = 0; i < WORKERS.spawnRoster.length; i += 1) {
    if (state.workers.length >= WORKERS.maxActiveWorkers) break;
    const spec = WORKERS.spawnRoster[i]!;
    if (existingIds.has(spec.id)) continue;

    const unlocked =
      (forceOne && spec.id === 1 && state.workers.length === 0) ||
      (wall.seaViewPercent < 100 &&
        ((spec.minBroken > 0 && wall.brokenCells >= spec.minBroken) ||
          (spec.minViewPct > 0 && wall.seaViewPercent >= spec.minViewPct)));

    if (!unlocked) continue;

    const sameFloorCols = state.workers
      .filter((ow) => ow.floor === spec.floor)
      .map((ow) => ow.col);
    const targetCol = pickDamageInspectCol(
      wall,
      spec.id,
      spec.floor,
      undefined,
      sameFloorCols
    );
    const homeRow = getHomeRow(spec.floor);
    const startCol =
      spec.id === 1
        ? clampCol(targetCol - 4)
        : startPositions[i] ?? spec.defaultCol;
    const dir: -1 | 1 = targetCol >= startCol ? 1 : -1;

    state.workers.push({
      id: spec.id,
      role: spec.role,
      floor: spec.floor,
      col: startCol,
      row: homeRow,
      dir,
      speedCols: WORKERS.patrolSpeedColsPerSec * spec.speedMult,
      bobPhase: i * 1.37,
      tonkTimer: 0,
      activity: 'walk',
      targetCol,
      targetRow: homeRow,
      activityTimer: 0,
      facingAngle: dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      trowelPhase: i * 0.8,
    });
    existingIds.add(spec.id);
    spawned.push(spec.id);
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

  // Do not start the day clock while the player has not broken a single brick yet.
  if (wall.brokenCells > 0 || state.openedThisDay > 0) {
    state.dayElapsedSeconds += dt;
  }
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

    const homeRow = getHomeRow(w.floor);
    w.row += (homeRow - w.row) * Math.min(1, dt * 6);

    if (w.activity === 'inspect') {
      w.activityTimer -= dt;
      // Face the wall (toward -Z in Three.js -> facingAngle PI).
      w.facingAngle = lerpAngle(w.facingAngle, Math.PI, dt * 7);
      w.trowelPhase += dt * 3.2;
      // Maintain gentle lateral separation while inspecting so workers never overlap.
      let sepCol = w.col;
      for (const other of state.workers) {
        if (other.id === w.id || other.floor !== w.floor) continue;
        const gap = sepCol - other.col;
        if (Math.abs(gap) < 2.2) {
          const pushDir = gap === 0 ? (w.id > other.id ? 1 : -1) : Math.sign(gap);
          sepCol += pushDir * (2.2 - Math.abs(gap)) * 0.14;
        }
      }
      w.col = clampCol(sepCol);
      if (w.activityTimer <= 0) {
        w.activity = 'walk';
        const sameFloorCols = state.workers
          .filter((ow) => ow.id !== w.id && ow.floor === w.floor)
          .map((ow) => ow.col);
        w.targetCol = pickDamageInspectCol(
          wall,
          w.id,
          w.floor,
          rng,
          sameFloorCols
        );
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
      w.activityTimer =
        WORKERS.inspectDurationSeconds * (0.85 + (rng ? rng.next() * 0.3 : 0.15));
      continue;
    }

    w.dir = dx >= 0 ? 1 : -1;
    let nextCol = w.col + w.dir * w.speedCols * dt;

    // Gentle same-floor lateral spacing so crew members don't overlap.
    const minSep = 2.4;
    for (const other of state.workers) {
      if (other.id === w.id || other.floor !== w.floor) continue;
      const gap = nextCol - other.col;
      if (Math.abs(gap) < minSep) {
        const pushDir = gap >= 0 ? 1 : -1;
        nextCol += pushDir * (minSep - Math.abs(gap)) * 0.12;
      }
    }

    w.col = clampCol(nextCol);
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
 * Advances night brick-laying choreography: distributes pending patches across
 * all active workers round-robin and lays bricks one by one at nightPatchInterval.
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
    const target =
      state.pendingPatches.length > 0
        ? state.pendingPatches[i % state.pendingPatches.length]
        : undefined;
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
      const idx =
        state.workers.length > 0
          ? (state.laidThisNight + ready.length) % state.workers.length
          : 0;
      const workerId = state.workers[idx]?.id ?? 1;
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