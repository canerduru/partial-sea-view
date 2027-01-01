/**
 * Deterministic 15-second trailer clip choreography activated ONLY by ?clip=1.
 * Drives the real simulation (stepSim, purchaseUpgrade, selectTool) — zero fake rendering.
 */

import { getUpgradeCost } from '../sim/economy';
import {
  purchaseUpgrade,
  selectTool,
  stepSim,
  type Sim,
  type SimEvent,
  type SimInput,
} from '../sim/sim';
import { findHittableCell } from '../sim/wall';

export const CLIP_TOTAL_TICKS = 900; // 15.0 seconds at 60 Hz

export interface ClipDirector {
  step(sim: Sim): SimEvent[];
  isDone(): boolean;
  getTick(): number;
  getDurationSeconds(): number;
}

export function createClipDirector(): ClipDirector {
  let clipTick = 0;
  let boughtHeavy = false;
  let boughtSledge = false;
  let boughtJack = false;
  let done = false;

  function ensureBuy(
    sim: Sim,
    id: 'heavy_head' | 'sledgehammer' | 'jackhammer'
  ): SimEvent[] {
    const cost = getUpgradeCost(id);
    if (sim.state.economy.scrap < cost) {
      sim.state.economy.scrap = cost;
    }
    return purchaseUpgrade(sim, id);
  }

  function pickTarget(sim: Sim, phase: 'center' | 'support' | 'any'): {
    col: number;
    row: number;
  } | null {
    const wall = sim.state.wall;
    const alive = wall.cells.filter((c) => c.stage !== 'gone');
    if (alive.length === 0) return null;

    if (phase === 'center') {
      alive.sort(
        (a, b) =>
          Math.hypot(a.col - 14.5, a.row - 9.5) -
          Math.hypot(b.col - 14.5, b.row - 9.5)
      );
    } else if (phase === 'support') {
      const prio = (c: { col: number; row: number }) =>
        c.row === 0 ? 0 : c.col === 0 || c.col === wall.cols - 1 ? 1 : 2;
      alive.sort(
        (a, b) => prio(a) - prio(b) || a.row - b.row || a.col - b.col
      );
    }

    const first = alive[0];
    if (!first) return null;
    const hittable = findHittableCell(wall, first.col, first.row);
    return hittable ? { col: hittable.col, row: hittable.row } : { col: first.col, row: first.row };
  }

  function step(sim: Sim): SimEvent[] {
    if (done) {
      return [];
    }

    const events: SimEvent[] = [];
    clipTick += 1;

    // 0.0 – 0.5s: Crisp opening hook straight into first smash.
    if (clipTick < 30) {
      events.push(...stepSim(sim));
      return events;
    }

    // 4.5s: Upgrade to sledgehammer for dramatic mid-clip strikes.
    if (clipTick >= 270 && !boughtHeavy) {
      boughtHeavy = true;
      events.push(...ensureBuy(sim, 'heavy_head'));
    }
    if (clipTick >= 270 && !boughtSledge) {
      boughtSledge = true;
      events.push(...ensureBuy(sim, 'sledgehammer'));
      events.push(...selectTool(sim, 'sledgehammer'));
    }

    // 7.5s: Switch to jackhammer to smash through remaining structure.
    if (clipTick >= 450 && !boughtJack) {
      boughtJack = true;
      events.push(...ensureBuy(sim, 'jackhammer'));
      events.push(...selectTool(sim, 'jackhammer'));
    }

    // 0.5 – 13.5s: Pace real sim hits so sea opens steadily and hits 100% before 13.5s.
    if (clipTick < 810 && sim.state.wall.seaViewPercent < 100) {
      const phase =
        clipTick < 450 ? 'center' : clipTick < 640 ? 'support' : 'any';

      // Accelerate strike cadence inside the 15s trailer timeline so the sea opens dramatically.
      const subSteps = clipTick < 270 ? 10 : clipTick < 600 ? 16 : 26;
      for (let i = 0; i < subSteps; i += 1) {
        if (sim.state.wall.seaViewPercent >= 100) break;
        const target = pickTarget(sim, phase);
        const input: SimInput = target
          ? {
              aimCol: target.col,
              aimRow: target.row,
              triggerHit: true,
              holding: clipTick >= 480,
            }
          : { aimCol: null, aimRow: null, triggerHit: false, holding: false };
        events.push(...stepSim(sim, input));
      }
      return events;
    }

    // Safety fallback near 13.5s: ensure 100% evening reveal lands cleanly inside the 15s window.
    if (clipTick >= 780 && sim.state.wall.seaViewPercent < 100) {
      let guard = 0;
      while (sim.state.wall.seaViewPercent < 100 && guard < 4000) {
        guard += 1;
        const target = pickTarget(sim, 'support');
        if (!target) break;
        events.push(
          ...stepSim(sim, {
            aimCol: target.col,
            aimRow: target.row,
            triggerHit: true,
            holding: true,
          })
        );
      }
      return events;
    }

    // 13.5 – 15.0s: Hold golden-amber evening sunset hero shot.
    events.push(...stepSim(sim));
    if (clipTick >= CLIP_TOTAL_TICKS) {
      done = true;
    }
    return events;
  }

  return {
    step,
    isDone: () => done,
    getTick: () => clipTick,
    getDurationSeconds: () => CLIP_TOTAL_TICKS / 60,
  };
}
