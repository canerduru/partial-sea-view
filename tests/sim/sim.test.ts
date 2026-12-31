import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chooseEnding,
  createSim,
  recordFullGameInterest,
  resetSim,
  stepSim,
} from '../../src/sim/sim';
import { forceBreakAllCells } from '../../src/sim/wall';

describe('sim (M2)', () => {
  it('is deterministic for the same seed and scripted inputs across 300 steps', () => {
    const a = createSim(42);
    const b = createSim(42);

    for (let i = 0; i < 300; i += 1) {
      const input = {
        aimCol: 4 + (i % 20),
        aimRow: 3 + (i % 12),
        triggerHit: i % 15 === 0,
        holding: i % 40 < 10,
      };
      const evA = stepSim(a, input);
      const evB = stepSim(b, input);
      expect(evA).toEqual(evB);
    }

    expect(a.state).toEqual(b.state);
    expect(a.state.totalHits).toBeGreaterThan(0);
    expect(a.state.economy.totalScrapEarned).toBeGreaterThan(0);
  });

  it('runs windup before impact and damage, honors freeze frames, then recovers to idle', () => {
    const sim = createSim(11);
    const startEvs = stepSim(sim, {
      aimCol: 15,
      aimRow: 10,
      triggerHit: true,
      holding: false,
    });

    expect(startEvs.some((e) => e.type === 'swing_start')).toBe(true);
    expect(sim.state.swingPhase).toBe('windup');
    expect(sim.state.totalHits).toBe(0);

    let sawImpact = false;
    for (let i = 0; i < 12; i += 1) {
      const evs = stepSim(sim);
      if (evs.some((e) => e.type === 'impact')) {
        sawImpact = true;
        expect(sim.state.swingPhase).toBe('recover');
        expect(sim.state.totalHits).toBe(1);
        expect(sim.state.impactFreezeTicks).toBeGreaterThan(0);
      }
    }
    expect(sawImpact).toBe(true);

    for (let i = 0; i < 30; i += 1) {
      stepSim(sim);
    }
    expect(sim.state.swingPhase).toBe('idle');
    expect(sim.state.impactFreezeTicks).toBe(0);
  });

  it('supports ending choices and full-game interest flag', () => {
    const sim = createSim(11);
    forceBreakAllCells(sim.state.wall);
    sim.state.economy.endingPhase = 'choosing';
    sim.state.economy.completionSeconds = 215;

    const choiceEvs = chooseEnding(sim, 'keep');
    expect(choiceEvs.some((e) => e.type === 'ending_chosen')).toBe(true);
    expect(sim.state.economy.endingPhase).toBe('kept');

    const intEvs = recordFullGameInterest(sim);
    expect(intEvs.some((e) => e.type === 'full_game_interest_recorded')).toBe(true);
    expect(sim.state.economy.fullGameInterest).toBe(true);
    // Duplicate interest call is ignored.
    expect(recordFullGameInterest(sim)).toEqual([]);
  });

  it('resets state cleanly including economy and swing state', () => {
    const sim = createSim(11);
    for (let i = 0; i < 20; i += 1) {
      stepSim(sim, { aimCol: 15, aimRow: 10, triggerHit: true, holding: true });
    }
    expect(sim.state.totalHits).toBeGreaterThan(0);

    resetSim(sim);
    expect(sim.state.tick).toBe(0);
    expect(sim.state.totalHits).toBe(0);
    expect(sim.state.swingPhase).toBe('idle');
    expect(sim.state.economy.scrap).toBe(0);
    expect(sim.state.economy.activeTool).toBe('hammer');
    expect(sim.state.wall.brokenCells).toBe(0);
  });

  it('keeps src/sim free of three.js, Rapier, and DOM references', () => {
    const simDir = join(process.cwd(), 'src', 'sim');
    const files = readdirSync(simDir).filter((name) => name.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(join(simDir, file), 'utf8');
      expect(source).not.toMatch(/from\s+['"]three['"]/);
      expect(source).not.toMatch(/from\s+['"]@dimforge\/rapier/);
      expect(source).not.toMatch(/\bwindow\b/);
      expect(source).not.toMatch(/\bdocument\b/);
    }
  });
});
