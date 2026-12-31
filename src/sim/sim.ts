/**
 * Pure TypeScript simulation state and fixed-step logic.
 * Zero three.js, zero physics engine, zero DOM dependencies.
 * Deterministic for a given seed and sequence of inputs.
 */

import { DEFAULT_SEED, FIXED_DT, GULET_DRIFT, HAMMER } from './balance';
import { createRng, type SeededRng } from './rng';
import {
  createWall,
  findHittableCell,
  hitWallAt,
  type WallEvent,
  type WallState,
} from './wall';

export interface SimInput {
  aimCol: number | null;
  aimRow: number | null;
  triggerHit: boolean;
  holding: boolean;
}

export type SwingPhase = 'idle' | 'windup' | 'recover';

export type SimEvent =
  | WallEvent
  | { type: 'swing_start'; targetCol: number; targetRow: number }
  | { type: 'impact'; col: number; row: number };

export interface SimState {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  wall: WallState;
  hitCooldown: number;
  totalHits: number;
  totalCollapsedCells: number;
  swingPhase: SwingPhase;
  swingTimer: number;
  swingTargetCol: number;
  swingTargetRow: number;
  pendingHitCol: number | null;
  pendingHitRow: number | null;
  guletPhase: number;
}

export interface SimRenderSnapshot {
  tick: number;
  elapsedSeconds: number;
  swingPhase: SwingPhase;
  swingTimer: number;
  swingTargetCol: number;
  swingTargetRow: number;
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
    swingPhase: 'idle',
    swingTimer: 0,
    swingTargetCol: Math.floor(wall.cols / 2),
    swingTargetRow: Math.floor(wall.rows / 2),
    pendingHitCol: null,
    pendingHitRow: null,
    guletPhase: GULET_DRIFT.initialPhase,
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
  state.guletPhase =
    (GULET_DRIFT.initialPhase + state.elapsedSeconds / GULET_DRIFT.cycleSeconds) % 1;

  // Advance active hammer swing state machine: windup -> impact -> recover -> idle.
  if (state.swingPhase === 'windup') {
    state.swingTimer += FIXED_DT / HAMMER.windupSeconds;
    if (state.swingTimer >= 1) {
      const impactCol = state.pendingHitCol;
      const impactRow = state.pendingHitRow;
      state.pendingHitCol = null;
      state.pendingHitRow = null;
      state.swingPhase = 'recover';
      state.swingTimer = 0;

      if (impactCol !== null && impactRow !== null) {
        const wallEvents = hitWallAt(
          state.wall,
          impactCol,
          impactRow,
          HAMMER.damage,
          HAMMER.splashRadiusCells,
          HAMMER.splashDamage
        );
        if (wallEvents.length > 0) {
          state.totalHits += 1;
          events.push({ type: 'impact', col: impactCol, row: impactRow });
          for (const ev of wallEvents) {
            if (ev.type === 'chunk_collapsed') {
              state.totalCollapsedCells += ev.count;
            }
            events.push(ev);
          }
        }
      }
    }
  } else if (state.swingPhase === 'recover') {
    state.swingTimer += FIXED_DT / HAMMER.followThroughSeconds;
    if (state.swingTimer >= 1) {
      state.swingPhase = 'idle';
      state.swingTimer = 0;
    }
  }

  // Start a new swing only when idle, off cooldown, and aiming at a real alive cell.
  const wantsHit = input.triggerHit || input.holding;
  if (
    wantsHit &&
    state.hitCooldown <= 0 &&
    state.swingPhase === 'idle' &&
    input.aimCol !== null &&
    input.aimRow !== null
  ) {
    const hittable = findHittableCell(
      state.wall,
      input.aimCol,
      input.aimRow,
      HAMMER.aimForgiveRadiusCells
    );
    if (hittable) {
      state.swingPhase = 'windup';
      state.swingTimer = 0;
      state.swingTargetCol = hittable.col;
      state.swingTargetRow = hittable.row;
      state.pendingHitCol = hittable.col;
      state.pendingHitRow = hittable.row;
      state.hitCooldown = HAMMER.cooldownSeconds;
      events.push({
        type: 'swing_start',
        targetCol: hittable.col,
        targetRow: hittable.row,
      });
    }
  }

  return events;
}

export function snapshotSimForRender(state: SimState): SimRenderSnapshot {
  return {
    tick: state.tick,
    elapsedSeconds: state.elapsedSeconds,
    swingPhase: state.swingPhase,
    swingTimer: state.swingTimer,
    swingTargetCol: state.swingTargetCol,
    swingTargetRow: state.swingTargetRow,
    guletPhase: state.guletPhase,
  };
}
