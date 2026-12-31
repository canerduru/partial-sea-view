/**
 * Headless simulation bots for balance verification (PROMPT.md section 8).
 * Runs 3 player archetypes (greedy, random, slow) at fixed 60 Hz across 50 seeds.
 */

import { FIXED_DT } from '../../src/sim/balance';
import {
  canBuyUpgrade,
  isUpgradeOwned,
  type UpgradeId,
} from '../../src/sim/economy';
import { createRng } from '../../src/sim/rng';
import { createSim, purchaseUpgrade, stepSim } from '../../src/sim/sim';
import { findWorkerAtCell } from '../../src/sim/workers';

export type BotArchetype = 'greedy' | 'random' | 'slow';

export interface BotRunResult {
  seed: number;
  timeTo25: number | null;
  timeTo50: number | null;
  timeTo100: number | null;
  stuck: boolean;
  scrapEarned: number;
  scrapSpent: number;
  unusedUpgrades: UpgradeId[];
}

export interface BotSummary {
  archetype: BotArchetype;
  runs: number;
  stuckCount: number;
  median25: number;
  median50: number;
  median100: number;
  min100: number;
  max100: number;
  avgScrapEarned: number;
  avgScrapSpent: number;
  unusedUpgrades: UpgradeId[];
}

const ALL_UPGRADES: UpgradeId[] = [
  'heavy_head',
  'salvage_bonus',
  'sledgehammer',
  'jackhammer',
];

function median(values: number[]): number {
  if (values.length === 0) return -1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) * 0.5;
  }
  return sorted[mid]!;
}

export interface BotRunOptions {
  workersEnabled?: boolean;
}

export function runBot(
  archetype: BotArchetype,
  seed: number,
  maxSeconds = 900,
  options: BotRunOptions = {}
): BotRunResult {
  const sim = createSim(seed, { workersEnabled: Boolean(options.workersEnabled) });
  const botRng = createRng(seed * 997 + 13);
  const maxTicks = Math.ceil(maxSeconds / FIXED_DT);

  let timeTo25: number | null = null;
  let timeTo50: number | null = null;
  let timeTo100: number | null = null;
  let pauseTicks = 0;
  let lastSlowBuyTick = 0;

  let currentAimCol: number | null = null;
  let currentAimRow: number | null = null;

  for (let tick = 0; tick < maxTicks; tick += 1) {
    const st = sim.state;
    const pct = st.wall.seaViewPercent;

    if (timeTo25 === null && pct >= 25) timeTo25 = st.elapsedSeconds;
    if (timeTo50 === null && pct >= 50) timeTo50 = st.elapsedSeconds;
    if (pct >= 100) {
      timeTo100 = st.elapsedSeconds;
      break;
    }

    // Upgrade buying behavior.
    if (archetype === 'greedy') {
      for (const id of ALL_UPGRADES) {
        if (canBuyUpgrade(st.economy, id)) {
          purchaseUpgrade(sim, id);
        }
      }
    } else if (archetype === 'random') {
      const affordable = ALL_UPGRADES.filter((id) =>
        canBuyUpgrade(st.economy, id)
      );
      if (affordable.length > 0 && botRng.next() < 0.08) {
        const pick = affordable[Math.floor(botRng.next() * affordable.length)]!;
        purchaseUpgrade(sim, pick);
      }
    } else {
      // slow: waits ~10 s between upgrade checks.
      if (tick - lastSlowBuyTick >= 600) {
        const next = ALL_UPGRADES.find((id) => canBuyUpgrade(st.economy, id));
        if (next) {
          purchaseUpgrade(sim, next);
          lastSlowBuyTick = tick;
        }
      }
    }

    // Slow player occasionally pauses to admire the sea view.
    if (archetype === 'slow' && pauseTicks <= 0 && botRng.next() < 0.004) {
      pauseTicks = 45 + Math.floor(botRng.next() * 75);
    }

    if (pauseTicks > 0) {
      pauseTicks -= 1;
      stepSim(sim);
      continue;
    }

      // Aim selection (when idle).
    if (st.swingPhase === 'idle' && st.hitCooldown <= 0 && st.workers.phase === 'day' && st.workers.confiscatedSeconds <= 0) {
      const alive = st.wall.cells.filter(
        (c) =>
          c.stage !== 'gone' &&
          (!st.workers.enabled || !findWorkerAtCell(st.workers, c.col, c.row))
      );
      if (alive.length === 0) {
        stepSim(sim);
        continue;
      }

      if (archetype === 'greedy') {
        const weakCell =
          st.wall.weakSpotIndex !== null
            ? st.wall.cells[st.wall.weakSpotIndex]
            : null;
        if (
          weakCell &&
          weakCell.stage !== 'gone' &&
          (!st.workers.enabled || !findWorkerAtCell(st.workers, weakCell.col, weakCell.row))
        ) {
          currentAimCol = weakCell.col;
          currentAimRow = weakCell.row;
        } else {
          // Prefer low/side support rows to trigger large collapses.
          alive.sort((a, b) => {
            const pa = a.row === 0 ? 0 : a.col === 0 || a.col === 31 ? 1 : 2;
            const pb = b.row === 0 ? 0 : b.col === 0 || b.col === 31 ? 1 : 2;
            return pa - pb || a.row - b.row || a.col - b.col;
          });
          currentAimCol = alive[0]!.col;
          currentAimRow = alive[0]!.row;
        }
      } else {
        const pick = alive[Math.floor(botRng.next() * alive.length)]!;
        currentAimCol = pick.col;
        currentAimRow = pick.row;
      }

      stepSim(sim, {
        aimCol: currentAimCol,
        aimRow: currentAimRow,
        triggerHit: true,
        holding: archetype !== 'slow',
      });
    } else {
      stepSim(sim, {
        aimCol: currentAimCol,
        aimRow: currentAimRow,
        triggerHit: false,
        holding: false,
      });
    }
  }

  const unusedUpgrades = ALL_UPGRADES.filter(
    (id) => !isUpgradeOwned(sim.state.economy, id)
  );

  return {
    seed,
    timeTo25,
    timeTo50,
    timeTo100,
    stuck: timeTo100 === null,
    scrapEarned: sim.state.economy.totalScrapEarned,
    scrapSpent: sim.state.economy.totalScrapSpent,
    unusedUpgrades,
  };
}

export function runBotSuite(
  archetype: BotArchetype,
  seedCount = 50,
  options: BotRunOptions = {}
): BotSummary {
  const results: BotRunResult[] = [];
  for (let s = 1; s <= seedCount; s += 1) {
    results.push(runBot(archetype, s, 900, options));
  }

  const t25 = results.map((r) => r.timeTo25).filter((v): v is number => v !== null);
  const t50 = results.map((r) => r.timeTo50).filter((v): v is number => v !== null);
  const t100 = results.map((r) => r.timeTo100).filter((v): v is number => v !== null);
  const stuckCount = results.filter((r) => r.stuck).length;

  const avgScrapEarned =
    results.reduce((acc, r) => acc + r.scrapEarned, 0) / results.length;
  const avgScrapSpent =
    results.reduce((acc, r) => acc + r.scrapSpent, 0) / results.length;

  const unusedSet = new Set<UpgradeId>();
  for (const r of results) {
    for (const u of r.unusedUpgrades) unusedSet.add(u);
  }

  return {
    archetype,
    runs: results.length,
    stuckCount,
    median25: median(t25),
    median50: median(t50),
    median100: median(t100),
    min100: t100.length > 0 ? Math.min(...t100) : -1,
    max100: t100.length > 0 ? Math.max(...t100) : -1,
    avgScrapEarned: Math.round(avgScrapEarned),
    avgScrapSpent: Math.round(avgScrapSpent),
    unusedUpgrades: Array.from(unusedSet),
  };
}

export function formatBotTable(summaries: BotSummary[]): string {
  const lines = [
    '| Bot | Runs | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap | Unused |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const s of summaries) {
    lines.push(
      `| ${s.archetype} | ${s.runs} | ${s.stuckCount} | ${s.median25.toFixed(1)}s | ${s.median50.toFixed(1)}s | ${s.median100.toFixed(1)}s | ${s.min100.toFixed(0)}–${s.max100.toFixed(0)}s | ${s.avgScrapEarned}/${s.avgScrapSpent} | ${s.unusedUpgrades.join(', ') || 'none'} |`
    );
  }
  return lines.join('\n');
}
