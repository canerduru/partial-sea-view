/**
 * Central tuning constants for Partial Sea View.
 * All simulation, support physics, economy, tools, feel, and budget numbers live here.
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
  bare_brick: 3,
  plaster_brick: 5,
  patch_brick: 1,
  concrete_slab: 13,
  column: 18,
} as const;

export const CELL_SCRAP = {
  bare_brick: 2,
  plaster_brick: 3,
  patch_brick: 6,
  concrete_slab: 8,
  column: 10,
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

export const TOOLS = {
  hammer: {
    id: 'hammer' as const,
    cost: 0,
    damage: 3.1,
    splashRadius: 1.25,
    splashDamage: 1.0,
    cooldownSeconds: 0.34,
    windupSeconds: 0.07,
    followThroughSeconds: 0.14,
    freezeFrames: 2,
    cameraKick: 0.045,
    holdToUse: true,
    aimForgiveRadiusCells: 0.85,
  },
  sledgehammer: {
    id: 'sledgehammer' as const,
    cost: 480,
    damage: 4.9,
    splashRadius: 1.65,
    splashDamage: 1.6,
    cooldownSeconds: 0.62,
    windupSeconds: 0.14,
    followThroughSeconds: 0.22,
    freezeFrames: 5,
    cameraKick: 0.14,
    holdToUse: true,
    aimForgiveRadiusCells: 0.85,
  },
  jackhammer: {
    id: 'jackhammer' as const,
    cost: 1250,
    damage: 2.2,
    splashRadius: 1.35,
    splashDamage: 0.72,
    cooldownSeconds: 0.19,
    windupSeconds: 0.03,
    followThroughSeconds: 0.08,
    freezeFrames: 1,
    cameraKick: 0.055,
    holdToUse: true,
    aimForgiveRadiusCells: 0.85,
  },
} as const;

export const PASSIVES = {
  heavy_head: {
    id: 'heavy_head' as const,
    cost: 75,
    damageMultiplier: 1.35,
  },
  salvage_bonus: {
    id: 'salvage_bonus' as const,
    cost: 220,
    scrapMultiplier: 1.35,
    collapseBonusRate: 0.65,
    weakSpotDamageMult: 1.75,
  },
} as const;

export const WEAK_SPOT = {
  baseDamageMult: 1.45,
  bonusScrap: 10,
} as const;

export const COLLAPSE_BONUS = {
  minChunkSize: 4,
  baseScrapRate: 0.5,
} as const;

export const SURPRISES = {
  styrofoamCount: 2,
  styrofoamBlastRadius: 2.4,
  copperPipeCount: 1,
  copperPipeScrap: 85,
} as const;

export const FOR_SALE_TIERS = [
  { id: 'no_sea_view', minPct: 0, maxPct: 15, minPrice: 120_000, maxPrice: 165_000 },
  { id: 'partial_sea_view', minPct: 15, maxPct: 50, minPrice: 165_000, maxPrice: 260_000 },
  { id: 'sea_view', minPct: 50, maxPct: 90, minPrice: 260_000, maxPrice: 410_000 },
  { id: 'full_sea_view', minPct: 90, maxPct: 100, minPrice: 410_000, maxPrice: 520_000 },
] as const;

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

export const PARTICLES = {
  dustPoolDesktop: 90,
  dustPoolMobile: 40,
  chipPoolDesktop: 70,
  chipPoolMobile: 30,
  dustLifeSeconds: 0.85,
  chipLifeSeconds: 0.55,
} as const;

export const CRACK_DECALS = {
  poolDesktop: 180,
  poolMobile: 90,
} as const;

export const CAMERA_PARALLAX = {
  maxOffsetX: 0.16,
  maxOffsetY: 0.09,
  portraitBaseLookY: 1.55,
  touchLookMinX: -5.4,
  touchLookMaxX: 6.2,
  touchLookMinY: -2.8,
  touchLookMaxY: 2.8,
  smoothing: 8.0,
  minLandscapeAspect: 1.35,
  baseFov: 44.1,
  minUltrawideFov: 36,
  maxPortraitFov: 90,
} as const;

export const GULET_DRIFT = {
  cycleSeconds: 70,
  initialPhase: 0.48,
  bobAmplitude: 0.12,
  bobSpeed: 0.9,
} as const;

export const WORKERS = {
  dayDurationSeconds: 55,
  nightTransitionSeconds: 2.8,
  minNightSeconds: 2.4,
  maxNightSeconds: 4.8,
  patchStepSeconds: 0.24,
  inspectDurationSeconds: 2.8,
  maxPatchFractionOfDay: 0.2,
  spawnMinBrokenCells: 1,
  spawnMinViewPercent: 10,
  maxActiveWorkers: 5,
  patrolRow: 1.6,
  upperPatrolRow: 8.6,
  patrolMinCol: 3,
  patrolMaxCol: 28,
  patrolSpeedColsPerSec: 2.3,
  hitboxHalfCols: 1.0,
  hitboxHalfRows: 1.85,
  strike1ScrapLossRatio: 0.1,
  strike2ScrapLossRatio: 0.25,
  strike2ConfiscateSeconds: 6,
  tonkDurationSeconds: 0.75,
  spawnRoster: [
    { id: 1, role: 'mason' as const, floor: 0 as const, minBroken: 1, minViewPct: 0, speedMult: 1.0, defaultCol: 8 },
    { id: 2, role: 'foreman' as const, floor: 0 as const, minBroken: 6, minViewPct: 0, speedMult: 0.9, defaultCol: 15 },
    { id: 3, role: 'carrier' as const, floor: 0 as const, minBroken: 0, minViewPct: 10, speedMult: 1.12, defaultCol: 23 },
    { id: 4, role: 'scaffold_mason' as const, floor: 1 as const, minBroken: 0, minViewPct: 22, speedMult: 0.96, defaultCol: 11 },
    { id: 5, role: 'inspector' as const, floor: 1 as const, minBroken: 0, minViewPct: 38, speedMult: 1.06, defaultCol: 21 },
  ] as const,
} as const;
