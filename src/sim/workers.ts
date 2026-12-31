/**
 * Pure TypeScript worker patrol & strike state for M7 (?workers=1).
 * Zero three.js, zero DOM dependencies, deterministic.
 */

import { WORKERS } from './balance';

export type DayNightPhase = 'day' | 'night_patch';

export interface WorkerActor {
  id: number;
  col: number;
  row: number;
  dir: -1 | 1;
  speedCols: number;
  bobPhase: number;
  tonkTimer: number;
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

export function stepWorkersPatrol(
  state: WorkersState,
  seaViewPercent: number,
  dt: number
): void {
  if (!state.enabled || state.phase !== 'day') {
    return;
  }

  state.dayElapsedSeconds += dt;
  if (state.confiscatedSeconds > 0) {
    state.confiscatedSeconds = Math.max(0, state.confiscatedSeconds - dt);
  }

  // Spawn workers along the lower slab once a first opening appears.
  if (
    seaViewPercent >= WORKERS.spawnMinViewPercent &&
    seaViewPercent < 100 &&
    state.workers.length < WORKERS.maxActiveWorkers
  ) {
    if (state.workers.length === 0) {
      state.workers.push({
        id: 1,
        col: 12,
        row: WORKERS.patrolRow,
        dir: 1,
        speedCols: WORKERS.patrolSpeedColsPerSec,
        bobPhase: 0,
        tonkTimer: 0,
      });
    } else if (seaViewPercent >= 18) {
      state.workers.push({
        id: 2,
        col: 23,
        row: WORKERS.patrolRow,
        dir: -1,
        speedCols: WORKERS.patrolSpeedColsPerSec * 1.15,
        bobPhase: 2.1,
        tonkTimer: 0,
      });
    }
  }

  for (const w of state.workers) {
    if (w.tonkTimer > 0) {
      w.tonkTimer = Math.max(0, w.tonkTimer - dt);
      continue;
    }
    w.col += w.dir * w.speedCols * dt;
    w.bobPhase += dt * 7.2;
    if (w.col <= WORKERS.patrolMinCol) {
      w.col = WORKERS.patrolMinCol;
      w.dir = 1;
    } else if (w.col >= WORKERS.patrolMaxCol) {
      w.col = WORKERS.patrolMaxCol;
      w.dir = -1;
    }
  }
}

export function cloneWorkersForRender(state: WorkersState): WorkersState {
  return {
    ...state,
    workers: state.workers.map((w) => ({ ...w })),
  };
}
