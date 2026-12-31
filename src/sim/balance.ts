/**
 * Central tuning constants for Partial Sea View.
 * All simulation, support physics, debris pool, camera, and budget numbers live here.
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

export const WALL_GRID = {
  cols: 32,
  rows: 20,
  variants: 5,
  slabRows: [7, 15] as const,
  columnCols: [9, 17, 25] as const,
  wornPatchCount: 7,
  wornPatchRadius: 2.3,
  cellDepth: 0.44,
  structuralCellDepth: 0.56,
  jitterXZ: 0.032,
  jitterY: 0.022,
} as const;

export const CELL_HP = {
  plaster_brick: 2,
  bare_brick: 1,
  concrete_slab: 3,
  column: 4,
} as const;

export const SUPPORT = {
  brickMaxOverhang: 3,
  structuralMaxOverhang: 5,
  structuralMaxHangDown: 1,
} as const;

export const VIEW_WEIGHT = {
  center: 1.5,
  mid: 1.0,
  outer: 0.6,
} as const;

export const HAMMER = {
  damage: 1,
  cooldownSeconds: 0.22,
  windupSeconds: 0.07,
  followThroughSeconds: 0.16,
  splashRadiusCells: 1.55,
  splashDamage: 0.65,
  aimForgiveRadiusCells: 0.85,
} as const;

export const DEBRIS_POOL = {
  desktop: 150,
  mobile: 60,
  sleepSettleSeconds: 2.5,
  maxAgeSeconds: 16.0,
  shrinkDurationSeconds: 0.9,
  chunksPerDirectHit: 2,
  chunksPerCollapse: 1,
  sleepLinearThreshold: 0.08,
  floorThickness: 0.24,
  floorHalfDepth: 3.22,
} as const;

export const CAMERA_PARALLAX = {
  maxOffsetX: 0.16,
  maxOffsetY: 0.09,
  smoothing: 8.0,
  minLandscapeAspect: 1.35,
  baseFov: 44.1,
  maxPortraitFov: 74,
} as const;

export const GULET_DRIFT = {
  cycleSeconds: 70,
  initialPhase: 0.48,
  bobAmplitude: 0.12,
  bobSpeed: 0.9,
} as const;
