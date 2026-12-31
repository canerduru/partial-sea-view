/**
 * Pure TypeScript simulation state and fixed-step logic.
 * No three.js, no DOM, deterministic for a given seed and step count.
 */

import { DEFAULT_SEED, FIXED_DT, M0_SCENE } from './balance';
import { createRng, type SeededRng } from './rng';

export interface SimState {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  boxY: number;
  boxRotY: number;
  initialOffset: number;
}

export interface Sim {
  state: SimState;
  rng: SeededRng;
}

function computeBoxY(elapsedSeconds: number, initialOffset: number): number {
  const halfHeight = M0_SCENE.boxSize[1] / 2;
  const phase = elapsedSeconds * M0_SCENE.bobSpeed + initialOffset;
  return M0_SCENE.seaLevel + halfHeight * 0.85 + Math.sin(phase) * M0_SCENE.bobAmplitude;
}

function computeBoxRotY(elapsedSeconds: number, initialOffset: number): number {
  return initialOffset + elapsedSeconds * M0_SCENE.spinSpeed;
}

export function createSim(seed: number = DEFAULT_SEED): Sim {
  const normalizedSeed = seed | 0;
  const rng = createRng(normalizedSeed);
  const initialOffset = rng.next() * Math.PI * 2;
  const elapsedSeconds = 0;

  return {
    rng,
    state: {
      seed: normalizedSeed,
      tick: 0,
      elapsedSeconds,
      boxY: computeBoxY(elapsedSeconds, initialOffset),
      boxRotY: computeBoxRotY(elapsedSeconds, initialOffset),
      initialOffset,
    },
  };
}

export function stepSim(sim: Sim): void {
  const { state } = sim;
  state.tick += 1;
  state.elapsedSeconds = state.tick * FIXED_DT;
  state.boxY = computeBoxY(state.elapsedSeconds, state.initialOffset);
  state.boxRotY = computeBoxRotY(state.elapsedSeconds, state.initialOffset);
}

export function cloneSimState(state: SimState): SimState {
  return { ...state };
}
