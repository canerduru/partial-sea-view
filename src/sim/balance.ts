/**
 * Central tuning constants for Partial Sea View.
 * All simulation and rendering budget numbers live here.
 */

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;
export const DEFAULT_SEED = 11;

export const PIXEL_RATIO_CAP = {
  desktop: 2,
  mobile: 1.5,
} as const;

export const BUDGETS = {
  desktop: {
    triangles: 350_000,
    drawCalls: 150,
  },
  mobile: {
    triangles: 150_000,
    drawCalls: 80,
  },
} as const;

export const M0_SCENE = {
  boxSize: [2.4, 2.4, 2.4] as const,
  bobAmplitude: 0.18,
  bobSpeed: 1.4,
  spinSpeed: 0.25,
  seaLevel: 0,
  cameraFov: 44.1,
  cameraNear: 0.15,
  cameraFar: 2000,
  cameraPos: [6, 4.2, 10] as const,
  cameraTarget: [0, 1.1, 0] as const,
} as const;
