/**
 * Pure TypeScript simulation state and fixed-step logic.
 * Zero three.js, zero physics engine, zero DOM dependencies.
 * Deterministic for a given seed and sequence of inputs.
 */

import { DEFAULT_SEED, FIXED_DT, GULET_DRIFT, WORKERS } from './balance';
import {
  buyUpgrade,
  computeScrapForEvents,
  createEconomyState,
  equipTool,
  getEffectiveToolStats,
  type EconomyState,
  type ToolId,
  type UpgradeId,
} from './economy';
import { createRng, type SeededRng } from './rng';
import {
  createWall,
  findHittableCell,
  hitWallAt,
  placePatchBrick,
  planNightPatches,
  type CellMaterial,
  type WallEvent,
  type WallState,
} from './wall';
import {
  cloneWorkersForRender,
  createWorkersState,
  ensureWorkersSpawned,
  findWorkerAtCell,
  getHomeRow,
  stepWorkersNightPatch,
  stepWorkersPatrol,
  type WorkersState,
} from './workers';

export interface SimInput {
  aimCol: number | null;
  aimRow: number | null;
  triggerHit: boolean;
  holding: boolean;
}

export type SwingPhase = 'idle' | 'windup' | 'recover';

export type SimEvent =
  | WallEvent
  | { type: 'swing_start'; toolId: ToolId; targetCol: number; targetRow: number }
  | {
      type: 'impact';
      toolId: ToolId;
      col: number;
      row: number;
      material: CellMaterial;
      freezeFrames: number;
      cameraKick: number;
      isWeakSpot: boolean;
    }
  | {
      type: 'scrap_gained';
      amount: number;
      baseScrap: number;
      collapseBonus: number;
      weakSpotBonus: number;
      surpriseBonus: number;
      col: number;
      row: number;
    }
  | { type: 'upgrade_bought'; id: UpgradeId; cost: number }
  | { type: 'tool_equipped'; toolId: ToolId }
  | { type: 'ending_reached'; completionSeconds: number }
  | { type: 'ending_chosen'; choice: 'sell' | 'keep' }
  | { type: 'full_game_interest_recorded' }
  | {
      type: 'worker_hit';
      strike: 1 | 2 | 3;
      workerId: number;
      col: number;
      row: number;
      scrapLost: number;
      confiscatedSeconds: number;
      endedDay: boolean;
    }
  | {
      type: 'night_started';
      dayNumber: number;
      patchedCount: number;
      patchedIndices: number[];
    }
  | { type: 'day_started'; dayNumber: number; patchedCount: number }
  | { type: 'worker_arrived'; workerId: number }
  | {
      type: 'brick_patched';
      index: number;
      col: number;
      row: number;
      workerId: number;
    };

export interface SimOptions {
  workersEnabled?: boolean;
}

export interface SimState {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  wall: WallState;
  economy: EconomyState;
  workers: WorkersState;
  hitCooldown: number;
  impactFreezeTicks: number;
  totalHits: number;
  totalCollapsedCells: number;
  swingPhase: SwingPhase;
  swingTimer: number;
  swingTool: ToolId;
  swingTargetCol: number;
  swingTargetRow: number;
  pendingHitCol: number | null;
  pendingHitRow: number | null;
  pendingWorkerId: number | null;
  guletPhase: number;
}

export interface SimRenderSnapshot {
  tick: number;
  elapsedSeconds: number;
  swingPhase: SwingPhase;
  swingTimer: number;
  swingTool: ToolId;
  swingTargetCol: number;
  swingTargetRow: number;
  impactFreezeTicks: number;
  guletPhase: number;
  workers: WorkersState;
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

function buildInitialState(
  seed: number,
  rng: SeededRng,
  workersEnabled: boolean
): SimState {
  const wall = createWall(rng);
  const economy = createEconomyState();
  const workers = createWorkersState(workersEnabled);
  return {
    seed,
    tick: 0,
    elapsedSeconds: 0,
    wall,
    economy,
    workers,
    hitCooldown: 0,
    impactFreezeTicks: 0,
    totalHits: 0,
    totalCollapsedCells: 0,
    swingPhase: 'idle',
    swingTimer: 0,
    swingTool: economy.activeTool,
    swingTargetCol: Math.floor(wall.cols / 2),
    swingTargetRow: Math.floor(wall.rows / 2),
    pendingHitCol: null,
    pendingHitRow: null,
    pendingWorkerId: null,
    guletPhase: GULET_DRIFT.initialPhase,
  };
}

export function createSim(
  seed: number = DEFAULT_SEED,
  options: SimOptions = {}
): Sim {
  const normalizedSeed = seed | 0;
  const rng = createRng(normalizedSeed);
  return {
    rng,
    state: buildInitialState(normalizedSeed, rng, Boolean(options.workersEnabled)),
  };
}

export function resetSim(
  sim: Sim,
  seed?: number,
  options?: SimOptions
): void {
  const nextSeed = seed !== undefined ? seed | 0 : sim.state.seed;
  const keepWorkers =
    options?.workersEnabled !== undefined
      ? options.workersEnabled
      : sim.state.workers.enabled;
  sim.rng = createRng(nextSeed);
  sim.state = buildInitialState(nextSeed, sim.rng, keepWorkers);
}

function triggerNightPatch(sim: Sim, events: SimEvent[]): void {
  const { state, rng } = sim;
  const planned = planNightPatches(
    state.wall,
    state.workers.openedThisDay,
    rng
  );
  const rawDuration = planned.length * WORKERS.patchStepSeconds + 0.8;
  const duration = Math.max(
    WORKERS.minNightSeconds,
    Math.min(WORKERS.maxNightSeconds, rawDuration)
  );
  state.workers.phase = 'night_patch';
  state.workers.nightTimer = duration;
  state.workers.pendingPatches = planned;
  state.workers.patchAccumulator = 0;
  state.workers.laidThisNight = 0;
  state.workers.nightPatchInterval =
    planned.length > 0 ? (duration - 0.55) / planned.length : 1;
  state.workers.lastNightPatchedCount = planned.length;
  if (planned.length > 0) {
    ensureWorkersSpawned(state.workers, state.wall, true);
  }
  state.swingPhase = 'idle';
  state.swingTimer = 0;
  state.pendingHitCol = null;
  state.pendingHitRow = null;
  state.pendingWorkerId = null;
  events.push({
    type: 'night_started',
    dayNumber: state.workers.dayNumber,
    patchedCount: planned.length,
    patchedIndices: planned.map((p) => p.index),
  });
}

export function purchaseUpgrade(sim: Sim, id: UpgradeId): SimEvent[] {
  const res = buyUpgrade(sim.state.economy, id);
  if (!res.ok) {
    return [];
  }
  return [{ type: 'upgrade_bought', id, cost: res.cost }];
}

export function selectTool(sim: Sim, toolId: ToolId): SimEvent[] {
  if (!equipTool(sim.state.economy, toolId)) {
    return [];
  }
  return [{ type: 'tool_equipped', toolId }];
}

export function chooseEnding(sim: Sim, choice: 'sell' | 'keep'): SimEvent[] {
  if (sim.state.economy.endingPhase !== 'choosing') {
    return [];
  }
  sim.state.economy.endingPhase = choice === 'sell' ? 'sold' : 'kept';
  return [{ type: 'ending_chosen', choice }];
}

export function recordFullGameInterest(sim: Sim): SimEvent[] {
  if (sim.state.economy.fullGameInterest) {
    return [];
  }
  sim.state.economy.fullGameInterest = true;
  return [{ type: 'full_game_interest_recorded' }];
}

export function stepSim(sim: Sim, input: SimInput = EMPTY_INPUT): SimEvent[] {
  const { state } = sim;
  const events: SimEvent[] = [];

  state.tick += 1;
  state.elapsedSeconds = state.tick * FIXED_DT;
  state.guletPhase =
    (GULET_DRIFT.initialPhase + state.elapsedSeconds / GULET_DRIFT.cycleSeconds) % 1;

  // Pause wall interaction once the 100% ending is reached; keep gulet drifting.
  if (state.economy.endingPhase !== 'playing') {
    state.swingPhase = 'idle';
    state.swingTimer = 0;
    state.impactFreezeTicks = 0;
    return events;
  }

  // Workers mode: night patch transition lays bricks bottom-up one by one until morning.
  if (state.workers.enabled) {
    if (state.workers.phase === 'night_patch') {
      const readyBricks = stepWorkersNightPatch(state.workers, FIXED_DT);
      for (const item of readyBricks) {
        if (placePatchBrick(state.wall, item.brick.index, sim.rng)) {
          state.workers.laidThisNight += 1;
          state.workers.totalPatchedBricks += 1;
          events.push({
            type: 'brick_patched',
            index: item.brick.index,
            col: item.brick.col,
            row: item.brick.row,
            workerId: item.workerId,
          });
        }
      }
      if (state.workers.nightTimer <= 0) {
        // Flush any remaining planned bricks cleanly before sunrise.
        while (state.workers.pendingPatches.length > 0) {
          const brick = state.workers.pendingPatches.shift()!;
          if (placePatchBrick(state.wall, brick.index, sim.rng)) {
            state.workers.laidThisNight += 1;
            state.workers.totalPatchedBricks += 1;
            events.push({
              type: 'brick_patched',
              index: brick.index,
              col: brick.col,
              row: brick.row,
              workerId: state.workers.workers[0]?.id ?? 1,
            });
          }
        }
        state.workers.lastNightPatchedCount = state.workers.laidThisNight;
        state.workers.phase = 'day';
        state.workers.dayNumber += 1;
        state.workers.dayElapsedSeconds = 0;
        state.workers.strikesThisDay = 0;
        state.workers.confiscatedSeconds = 0;
        state.workers.openedThisDay = 0;
        for (const w of state.workers.workers) {
          w.row = getHomeRow(w.floor);
          w.activity = 'inspect';
          w.activityTimer = 1.6;
        }
        events.push({
          type: 'day_started',
          dayNumber: state.workers.dayNumber,
          patchedCount: state.workers.lastNightPatchedCount,
        });
      }
      return events;
    }

    const spawnedIds = stepWorkersPatrol(
      state.workers,
      state.wall,
      FIXED_DT,
      sim.rng
    );
    for (const workerId of spawnedIds) {
      events.push({ type: 'worker_arrived', workerId });
    }
    if (
      state.workers.dayElapsedSeconds >= WORKERS.dayDurationSeconds &&
      state.wall.seaViewPercent < 100
    ) {
      triggerNightPatch(sim, events);
      return events;
    }
  }

  // Impact freeze holds the strike pose briefly for tactile punch.
  if (state.impactFreezeTicks > 0) {
    state.impactFreezeTicks -= 1;
    return events;
  }

  state.hitCooldown = Math.max(0, state.hitCooldown - FIXED_DT);

  const toolStats = getEffectiveToolStats(state.economy);

  if (state.swingPhase === 'windup') {
    const activeToolStats = getEffectiveToolStats({
      ...state.economy,
      activeTool: state.swingTool,
    });
    state.swingTimer += FIXED_DT / Math.max(FIXED_DT, activeToolStats.windupSeconds);

    if (state.swingTimer >= 1) {
      const impactCol = state.pendingHitCol;
      const impactRow = state.pendingHitRow;
      const targetWorkerId = state.pendingWorkerId;
      state.pendingHitCol = null;
      state.pendingHitRow = null;
      state.pendingWorkerId = null;
      state.swingPhase = 'recover';
      state.swingTimer = 0;

      if (impactCol !== null && impactRow !== null) {
        // Direct swing hitting a worker (never triggered by falling debris or collapses).
        const directWorker =
          state.workers.enabled && targetWorkerId !== null
            ? (state.workers.workers.find((w) => w.id === targetWorkerId) ??
              findWorkerAtCell(state.workers, impactCol, impactRow))
            : null;

        if (directWorker) {
          const nextStrike = Math.min(3, state.workers.strikesThisDay + 1) as 1 | 2 | 3;
          state.workers.strikesThisDay = nextStrike;
          state.workers.totalWorkerHits += 1;
          directWorker.tonkTimer = WORKERS.tonkDurationSeconds;

          let scrapLost = 0;
          let confiscated = 0;
          let endedDay = false;

          if (nextStrike === 1) {
            scrapLost = Math.floor(
              state.economy.scrap * WORKERS.strike1ScrapLossRatio
            );
            state.economy.scrap = Math.max(0, state.economy.scrap - scrapLost);
          } else if (nextStrike === 2) {
            scrapLost = Math.floor(
              state.economy.scrap * WORKERS.strike2ScrapLossRatio
            );
            state.economy.scrap = Math.max(0, state.economy.scrap - scrapLost);
            confiscated = WORKERS.strike2ConfiscateSeconds;
            state.workers.confiscatedSeconds = confiscated;
          } else {
            endedDay = true;
          }

          events.push({
            type: 'worker_hit',
            strike: nextStrike,
            workerId: directWorker.id,
            col: impactCol,
            row: impactRow,
            scrapLost,
            confiscatedSeconds: confiscated,
            endedDay,
          });

          if (endedDay && state.wall.seaViewPercent < 100) {
            triggerNightPatch(sim, events);
          }
          return events;
        }

        const targetCell = findHittableCell(
          state.wall,
          impactCol,
          impactRow,
          activeToolStats.aimForgiveRadiusCells
        );
        const hitMaterial: CellMaterial = targetCell?.material ?? 'plaster_brick';
        const wallEvents = hitWallAt(state.wall, impactCol, impactRow, {
          damage: activeToolStats.damage,
          splashRadius: activeToolStats.splashRadius,
          splashDamage: activeToolStats.splashDamage,
          weakSpotMult: activeToolStats.weakSpotMult,
          aimForgiveRadius: activeToolStats.aimForgiveRadiusCells,
          rng: sim.rng,
        });

        if (wallEvents.length > 0) {
          const isWeakSpot = wallEvents.some((e) => e.type === 'weak_spot_hit');
          state.totalHits += 1;
          state.impactFreezeTicks =
            activeToolStats.freezeFrames + (isWeakSpot ? 2 : 0);

          events.push({
            type: 'impact',
            toolId: activeToolStats.id,
            col: impactCol,
            row: impactRow,
            material: hitMaterial,
            freezeFrames: state.impactFreezeTicks,
            cameraKick: activeToolStats.cameraKick * (isWeakSpot ? 1.45 : 1),
            isWeakSpot,
          });

          for (const ev of wallEvents) {
            if (ev.type === 'chunk_collapsed') {
              state.totalCollapsedCells += ev.count;
            } else if (ev.type === 'cell_broken' && state.workers.enabled) {
              state.workers.openedThisDay += 1;
            }
            events.push(ev);
          }

          const scrapBreakdown = computeScrapForEvents(state.economy, wallEvents);
          if (scrapBreakdown.totalGain > 0) {
            state.economy.scrap += scrapBreakdown.totalGain;
            state.economy.totalScrapEarned += scrapBreakdown.totalGain;
            events.push({
              type: 'scrap_gained',
              amount: scrapBreakdown.totalGain,
              baseScrap: scrapBreakdown.baseScrap,
              collapseBonus: scrapBreakdown.collapseBonus,
              weakSpotBonus: scrapBreakdown.weakSpotBonus,
              surpriseBonus: scrapBreakdown.surpriseBonus,
              col: impactCol,
              row: impactRow,
            });
          }

          if (
            state.wall.seaViewPercent >= 100 &&
            state.economy.endingPhase === 'playing'
          ) {
            state.economy.endingPhase = 'choosing';
            state.economy.completionSeconds = state.elapsedSeconds;
            events.push({
              type: 'ending_reached',
              completionSeconds: state.elapsedSeconds,
            });
          }
        }
      }
    }
  } else if (state.swingPhase === 'recover') {
    const activeToolStats = getEffectiveToolStats({
      ...state.economy,
      activeTool: state.swingTool,
    });
    state.swingTimer +=
      FIXED_DT / Math.max(FIXED_DT, activeToolStats.followThroughSeconds);
    if (state.swingTimer >= 1) {
      state.swingPhase = 'idle';
      state.swingTimer = 0;
    }
  }

  const wantsHit = input.triggerHit || input.holding;
  const toolConfiscated =
    state.workers.enabled && state.workers.confiscatedSeconds > 0;
  if (
    wantsHit &&
    !toolConfiscated &&
    state.hitCooldown <= 0 &&
    state.swingPhase === 'idle' &&
    input.aimCol !== null &&
    input.aimRow !== null
  ) {
    const hoveredWorker = findWorkerAtCell(
      state.workers,
      input.aimCol,
      input.aimRow
    );
    const hittable = findHittableCell(
      state.wall,
      input.aimCol,
      input.aimRow,
      toolStats.aimForgiveRadiusCells
    );
    if (hoveredWorker || hittable) {
      const targetCol = hoveredWorker ? input.aimCol : hittable!.col;
      const targetRow = hoveredWorker ? input.aimRow : hittable!.row;
      state.swingPhase = 'windup';
      state.swingTimer = 0;
      state.swingTool = toolStats.id;
      state.swingTargetCol = targetCol;
      state.swingTargetRow = targetRow;
      state.pendingHitCol = targetCol;
      state.pendingHitRow = targetRow;
      state.pendingWorkerId = hoveredWorker ? hoveredWorker.id : null;
      state.hitCooldown = toolStats.cooldownSeconds;
      events.push({
        type: 'swing_start',
        toolId: toolStats.id,
        targetCol,
        targetRow,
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
    swingTool: state.swingTool,
    swingTargetCol: state.swingTargetCol,
    swingTargetRow: state.swingTargetRow,
    impactFreezeTicks: state.impactFreezeTicks,
    guletPhase: state.guletPhase,
    workers: cloneWorkersForRender(state.workers),
  };
}
