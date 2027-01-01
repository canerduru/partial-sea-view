import { describe, expect, it } from 'vitest';
import { CELL_HP, CELL_SCRAP, FIXED_DT, WORKERS } from '../../src/sim/balance';
import { createSim, stepSim } from '../../src/sim/sim';
import { applyNightPatches } from '../../src/sim/wall';
import { findWorkerAtCell } from '../../src/sim/workers';

function advanceIdle(sim: ReturnType<typeof createSim>, maxTicks = 120): void {
  for (let i = 0; i < maxTicks; i += 1) {
    if (
      sim.state.swingPhase === 'idle' &&
      sim.state.hitCooldown <= 0 &&
      sim.state.impactFreezeTicks <= 0
    ) {
      return;
    }
    stepSim(sim);
  }
}

describe('workers mode (M7 ?workers=1)', () => {
  it('stays completely inactive when workersEnabled is false (default)', () => {
    const sim = createSim(11);
    expect(sim.state.workers.enabled).toBe(false);

    // Simulate > 100s of idle time — no workers spawn, no nights trigger.
    for (let i = 0; i < 6500; i += 1) {
      const evs = stepSim(sim);
      expect(evs.some((e) => e.type === 'worker_hit' || e.type === 'night_started')).toBe(false);
    }
    expect(sim.state.workers.workers.length).toBe(0);
    expect(sim.state.workers.dayNumber).toBe(1);
    expect(sim.state.workers.phase).toBe('day');
  });

  it('caps night patches at 20%, keeps all bricks supported, and breaks patch_brick in 1 hit for 2x scrap', () => {
    const sim = createSim(42, { workersEnabled: true });

    // Open a clean bottom-center area so workers can patch supported cells.
    const opened: number[] = [];
    for (let r = 0; r < 6; r += 1) {
      for (let c = 10; c < 18; c += 1) {
        const cell = sim.state.wall.cells[r * sim.state.wall.cols + c]!;
        cell.hp = 0;
        cell.stage = 'gone';
        opened.push(cell.index);
      }
    }
    sim.state.wall.brokenCells = opened.length;

    const patched = applyNightPatches(sim.state.wall, opened.length, sim.rng);
    expect(patched.length).toBeLessThanOrEqual(
      Math.floor(opened.length * WORKERS.maxPatchFractionOfDay)
    );
    expect(patched.length).toBeGreaterThan(0);

    // Every patched brick must be patch_brick (HP 1, scrap 6) and supported (no floating brick).
    for (const idx of patched) {
      const cell = sim.state.wall.cells[idx]!;
      expect(cell.material).toBe('patch_brick');
      expect(cell.hp).toBe(CELL_HP.patch_brick);
      expect(CELL_SCRAP.patch_brick).toBe(CELL_SCRAP.plaster_brick * 2);

      const hasSupport =
        cell.row === 0 ||
        cell.col === 0 ||
        cell.col === sim.state.wall.cols - 1 ||
        [
          [0, -1],
          [-1, 0],
          [1, 0],
          [0, 1],
        ].some(([dc, dr]) => {
          const nc = cell.col + dc!;
          const nr = cell.row + dr!;
          if (nc < 0 || nc >= sim.state.wall.cols || nr < 0 || nr >= sim.state.wall.rows) {
            return false;
          }
          const n = sim.state.wall.cells[nr * sim.state.wall.cols + nc];
          return n !== undefined && n.stage !== 'gone';
        });
      expect(hasSupport).toBe(true);
    }

    // Breaking a patched brick takes 1 hit and grants 2x plaster scrap (6).
    const sample = sim.state.wall.cells[patched[0]!]!;
    const beforeScrap = sim.state.economy.scrap;
    let sawScrap = 0;
    for (let i = 0; i < 40; i += 1) {
      const evs = stepSim(sim, {
        aimCol: sample.col,
        aimRow: sample.row,
        triggerHit: i === 0,
        holding: false,
      });
      for (const ev of evs) {
        if (ev.type === 'scrap_gained') sawScrap += ev.amount;
      }
      if (sample.stage === 'gone') break;
    }
    expect(sample.stage).toBe('gone');
    expect(sawScrap).toBeGreaterThanOrEqual(CELL_SCRAP.patch_brick);
    expect(sim.state.economy.scrap - beforeScrap).toBeGreaterThanOrEqual(
      CELL_SCRAP.patch_brick
    );
  });

  it('enforces 3-strike worker penalty (-10%, -25% & 30s confiscation, 3rd ends day) and ignores debris', () => {
    const sim = createSim(7, { workersEnabled: true });

    // Force seaViewPercent >= 5% and brokenCells = 25 so worker 1 spawns on patrol.
    sim.state.wall.seaViewPercent = 10;
    sim.state.wall.brokenCells = 25;
    sim.state.workers.openedThisDay = 25;
    sim.state.economy.scrap = 1000;
    for (let r = 0; r < 5; r += 1) {
      for (let c = 10; c < 15; c += 1) {
        const cell = sim.state.wall.cells[r * sim.state.wall.cols + c]!;
        cell.hp = 0;
        cell.stage = 'gone';
      }
    }

    // Step until worker 1 spawns.
    stepSim(sim);
    expect(sim.state.workers.workers.length).toBeGreaterThanOrEqual(1);
    const w = sim.state.workers.workers[0]!;
    expect(findWorkerAtCell(sim.state.workers, Math.round(w.col), Math.round(w.row))).not.toBeNull();

    // Strike 1: -10% scrap.
    const strike1Events = [];
    for (let i = 0; i < 40; i += 1) {
      const evs = stepSim(sim, {
        aimCol: Math.round(w.col),
        aimRow: Math.round(w.row),
        triggerHit: i === 0,
        holding: false,
      });
      strike1Events.push(...evs);
    }
    const s1 = strike1Events.find((e) => e.type === 'worker_hit');
    expect(s1).toBeDefined();
    expect(s1 && s1.type === 'worker_hit' ? s1.strike : 0).toBe(1);
    expect(s1 && s1.type === 'worker_hit' ? s1.scrapLost : 0).toBe(100);
    expect(sim.state.economy.scrap).toBe(900);

    // Clear cooldown and tonk timer.
    advanceIdle(sim, 120);

    // Strike 2: -25% scrap + 30s tool confiscation.
    const strike2Events = [];
    for (let i = 0; i < 40; i += 1) {
      const evs = stepSim(sim, {
        aimCol: Math.round(w.col),
        aimRow: Math.round(w.row),
        triggerHit: i === 0,
        holding: false,
      });
      strike2Events.push(...evs);
    }
    const s2 = strike2Events.find((e) => e.type === 'worker_hit');
    expect(s2).toBeDefined();
    expect(s2 && s2.type === 'worker_hit' ? s2.strike : 0).toBe(2);
    expect(s2 && s2.type === 'worker_hit' ? s2.scrapLost : 0).toBe(225);
    expect(sim.state.economy.scrap).toBe(675);
    expect(sim.state.workers.confiscatedSeconds).toBeGreaterThan(28);

    // During confiscation, swings are completely blocked.
    const blocked = stepSim(sim, {
      aimCol: 2,
      aimRow: 10,
      triggerHit: true,
      holding: true,
    });
    expect(blocked.some((e) => e.type === 'swing_start')).toBe(false);

    // Advance confiscation timer to expire.
    const confTicks = Math.ceil((sim.state.workers.confiscatedSeconds + 0.5) / FIXED_DT);
    for (let i = 0; i < confTicks; i += 1) {
      stepSim(sim);
      if (sim.state.workers.confiscatedSeconds <= 0) break;
    }
    expect(sim.state.workers.confiscatedSeconds).toBe(0);

    // Strike 3: ends day -> progressive brick-by-brick night patch -> resets on Day 2.
    advanceIdle(sim, 120);
    const strike3Events = [];
    for (let i = 0; i < 40; i += 1) {
      const evs = stepSim(sim, {
        aimCol: Math.round(w.col),
        aimRow: Math.round(w.row),
        triggerHit: i === 0,
        holding: false,
      });
      strike3Events.push(...evs);
    }
    expect(strike3Events.some((e) => e.type === 'worker_hit' && e.strike === 3 && e.endedDay)).toBe(true);
    const nightEv = strike3Events.find((e) => e.type === 'night_started');
    expect(nightEv).toBeDefined();
    expect(sim.state.workers.phase).toBe('night_patch');
    expect(sim.state.workers.lastNightPatchedCount).toBeGreaterThan(0);

    // Finish night transition -> verify brick_patched events fire progressively bottom-up -> Day 2 begins.
    const nightTicks = Math.ceil((WORKERS.maxNightSeconds + 0.6) / FIXED_DT);
    let sawDay2 = false;
    const patchedRows: number[] = [];
    for (let i = 0; i < nightTicks; i += 1) {
      const evs = stepSim(sim);
      for (const ev of evs) {
        if (ev.type === 'brick_patched') {
          patchedRows.push(ev.row);
        } else if (ev.type === 'day_started' && ev.dayNumber === 2) {
          sawDay2 = true;
        }
      }
    }
    expect(patchedRows.length).toBeGreaterThan(0);
    for (let i = 1; i < patchedRows.length; i += 1) {
      expect(patchedRows[i]!).toBeGreaterThanOrEqual(patchedRows[i - 1]!);
    }
    expect(sawDay2).toBe(true);
    expect(sim.state.workers.dayNumber).toBe(2);
    expect(sim.state.workers.strikesThisDay).toBe(0);
    expect(sim.state.workers.phase).toBe('day');
  });

  it('spawns worker 1 immediately after the first broken brick and inspects the hole', () => {
    const sim = createSim(11, { workersEnabled: true });
    expect(sim.state.workers.workers.length).toBe(0);
    sim.state.wall.cells[10 * sim.state.wall.cols + 14]!.stage = 'gone';
    sim.state.wall.brokenCells = 1;
    const evs = stepSim(sim);
    expect(evs.some((e) => e.type === 'worker_arrived' && e.workerId === 1)).toBe(true);
    expect(sim.state.workers.workers.length).toBe(1);
    expect(sim.state.workers.workers[0]!.activity).toBe('walk');
  });

  it('progressively spawns all 5 multi-floor worker roles and distributes night bricks', () => {
    const sim = createSim(19, { workersEnabled: true });
    expect(sim.state.workers.workers.length).toBe(0);

    // Worker 1 (mason, floor 0) after 1st broken brick.
    sim.state.wall.brokenCells = 1;
    stepSim(sim);
    expect(sim.state.workers.workers.map((w) => w.role)).toEqual(['mason']);
    expect(sim.state.workers.workers[0]!.floor).toBe(0);

    // Worker 2 (foreman, floor 0) at 6 broken bricks.
    sim.state.wall.brokenCells = 6;
    stepSim(sim);
    expect(sim.state.workers.workers.map((w) => w.role)).toEqual([
      'mason',
      'foreman',
    ]);

    // Worker 3 (carrier, floor 0) at 10% view.
    sim.state.wall.seaViewPercent = 12;
    stepSim(sim);
    expect(sim.state.workers.workers.map((w) => w.role)).toEqual([
      'mason',
      'foreman',
      'carrier',
    ]);

    // Worker 4 (scaffold_mason, floor 1) at 22% view.
    sim.state.wall.seaViewPercent = 24;
    stepSim(sim);
    expect(sim.state.workers.workers.map((w) => w.role)).toEqual([
      'mason',
      'foreman',
      'carrier',
      'scaffold_mason',
    ]);
    expect(sim.state.workers.workers[3]!.floor).toBe(1);
    expect(sim.state.workers.workers[3]!.row).toBeCloseTo(
      WORKERS.upperPatrolRow,
      1
    );

    // Worker 5 (inspector, floor 1) at 38% view.
    sim.state.wall.seaViewPercent = 40;
    stepSim(sim);
    expect(sim.state.workers.workers.map((w) => w.role)).toEqual([
      'mason',
      'foreman',
      'carrier',
      'scaffold_mason',
      'inspector',
    ]);
    expect(sim.state.workers.workers[4]!.floor).toBe(1);

    // Open a wide bottom block and trigger night patch to verify multiple workers lay bricks.
    for (let r = 0; r < 5; r += 1) {
      for (let c = 8; c < 20; c += 1) {
        const cell = sim.state.wall.cells[r * sim.state.wall.cols + c]!;
        cell.hp = 0;
        cell.stage = 'gone';
      }
    }
    sim.state.workers.openedThisDay = 60;
    sim.state.workers.dayElapsedSeconds = WORKERS.dayDurationSeconds;
    const patchWorkerIds = new Set<number>();
    const maxNightTicks = Math.ceil((WORKERS.maxNightSeconds + 1.0) / FIXED_DT);
    for (let i = 0; i < maxNightTicks; i += 1) {
      const evs = stepSim(sim);
      for (const ev of evs) {
        if (ev.type === 'brick_patched') patchWorkerIds.add(ev.workerId);
      }
      if (sim.state.workers.dayNumber === 2) break;
    }
    expect(sim.state.workers.dayNumber).toBe(2);
    expect(patchWorkerIds.size).toBeGreaterThanOrEqual(3);
    // Home floors restored after morning reset.
    expect(sim.state.workers.workers[0]!.row).toBeCloseTo(WORKERS.patrolRow, 1);
    expect(sim.state.workers.workers[3]!.row).toBeCloseTo(
      WORKERS.upperPatrolRow,
      1
    );
  });

  it('never counts falling chunk collapses as hitting a worker', () => {
    const sim = createSim(11, { workersEnabled: true });
    // Break a brick high above a spawned worker; zero worker_hit events must occur.
    sim.state.wall.seaViewPercent = 10;
    stepSim(sim);
    const hitsBefore = sim.state.workers.totalWorkerHits;
    const evs = stepSim(sim, {
      aimCol: 14,
      aimRow: 18,
      triggerHit: true,
      holding: false,
    });
    for (let i = 0; i < 30; i += 1) {
      evs.push(...stepSim(sim));
    }
    expect(evs.some((e) => e.type === 'worker_hit')).toBe(false);
    expect(sim.state.workers.totalWorkerHits).toBe(hitsBefore);
  });

  it('never hangs night patches from upper bricks and keeps day clock paused before first break', () => {
    const sim = createSim(33, { workersEnabled: true });

    // Idle time before any broken cell must not advance dayElapsedSeconds.
    for (let i = 0; i < 600; i += 1) {
      stepSim(sim);
    }
    expect(sim.state.workers.dayElapsedSeconds).toBe(0);
    expect(sim.state.workers.phase).toBe('day');

    // Carve an upper interior pocket surrounded only by top overhang (row 12..14) with
    // a wide open gap underneath (rows 0..11) — zero valid gravity support inside the pocket.
    for (const cell of sim.state.wall.cells) {
      if (cell.col >= 10 && cell.col <= 21 && cell.row >= 0 && cell.row <= 14) {
        cell.hp = 0;
        cell.stage = 'gone';
      }
    }
    const patched = applyNightPatches(sim.state.wall, 50, sim.rng);
    for (const idx of patched) {
      const c = sim.state.wall.cells[idx]!;
      // Must be anchored from below or from side columns, never hanging from row 15.
      expect(c.row).toBeLessThanOrEqual(4);
    }
  });
});
