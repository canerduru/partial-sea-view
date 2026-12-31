/**
 * Pure TypeScript simulation state and fixed-step logic.
 * Zero three.js, zero Rapier, zero DOM dependencies.
 * Deterministic for a given seed and sequence of inputs.
 */

import { DEFAULT_SEED, FIXED_DT, GULET_DRIFT, HAMMER } from './balance';
import { createRng, type SeededRng } from './rng';
import { createWall, hitWallAt, type WallEvent, type WallState } from './wall';

export interface SimInput {
  aimCol: number | null;
  aimRow: number | null;
  triggerHit: boolean;
  holding: boolean;
}

export type SimEvent = WallEvent;

export interface SimState {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  wall: WallState;
  hitCooldown: number;
  totalHits: number;
  totalCollapsedCells: number;
  swingProgress: number;
  swingTargetCol: number;
  swingTargetRow: number;
  guletPhase: number;
}

export interface SimRenderSnapshot {
  tick: number;
  elapsedSeconds: number;
  swingProgress: number;
  guletPhase: number;
}

export interface Sim {
  state: SimState;
  rng: SeededRng;
}

const EMPTY_INPUT: SimInput = {
  aimCol: null,
  aimRow: null,
  triggerHit: false,
  holding: false,
};

function buildInitialState(seed: number, rng: SeededRng): SimState {
  const wall = createWall(rng);
  return {
    seed,
    tick: 0,
    elapsedSeconds: 0,
    wall,
    hitCooldown: 0,
    totalHits: 0,
    totalCollapsedCells: 0,
    swingProgress: 0,
    swingTargetCol: Math.floor(wall.cols / 2),
    swingTargetRow: Math.floor(wall.rows / 2),
    guletPhase: 0,
  };
}

export function createSim(seed: number = DEFAULT_SEED): Sim {
  const normalizedSeed = seed | 0;
  const rng = createRng(normalizedSeed);
  return {
    rng,
    state: buildInitialState(normalizedSeed, rng),
  };
}

export function resetSim(sim: Sim, seed?: number): void {
  const nextSeed = seed !== undefined ? seed | 0 : sim.state.seed;
  sim.rng = createRng(nextSeed);
  sim.state = buildInitialState(nextSeed, sim.rng);
}

export function stepSim(sim: Sim, input: SimInput = EMPTY_INPUT): SimEvent[] {
  const { state } = sim;
  const events: SimEvent[] = [];

  state.tick += 1;
  state.elapsedSeconds = state.tick * FIXED_DT;
  state.hitCooldown = Math.max(0, state.hitCooldown - FIXED_DT);
  state.guletPhase = (state.elapsedSeconds / GULET_DRIFT.cycleSeconds) % 1;

  if (state.swingProgress > 0) {
    state.swingProgress = Math.max(
      0,
      state.swingProgress - FIXED_DT / HAMMER.swingDurationSeconds
    );
  }

  const wantsHit = input.triggerHit || input.holding;
  if (
    wantsHit &&
    state.hitCooldown <= 0 &&
    input.aimCol !== null &&
    input.aimRow !== null
  ) {
    const wallEvents = hitWallAt(
      state.wall,
      input.aimCol,
      input.aimRow,
      HAMMER.damage,
      HAMMER.splashRadiusCells,
      HAMMER.splashDamage
    );

    if (wallEvents.length > 0) {
      state.hitCooldown = HAMMER.cooldownSeconds;
      state.totalHits += 1;
      state.swingProgress = 1;
      state.swingTargetCol = input.aimCol;
      state.swingTargetRow = input.aimRow;

      for (const ev of wallEvents) {
        if (ev.type === 'chunk_collapsed') {
          state.totalCollapsedCells += ev.count;
        }
        events.push(ev);
      }
    }
  }

  return events;
}

export function snapshotSimForRender(state: SimState): SimRenderSnapshot {
  return {
    tick: state.tick,
    elapsedSeconds: state.elapsedSeconds,
    swingProgress: state.swingProgress,
    guletPhase: state.guletPhase,
  };
}
