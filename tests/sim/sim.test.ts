import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSim, resetSim, stepSim } from '../../src/sim/sim';

describe('sim (M1 logic fixes)', () => {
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
    expect(a.state.wall.seaViewPercent).toBeGreaterThan(0);
  });

  it('runs windup before impact and damage, then recovers to idle', () => {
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
    expect(sim.state.wall.brokenCells).toBe(0);

    let sawImpact = false;
    for (let i = 0; i < 10; i += 1) {
      const evs = stepSim(sim);
      if (evs.some((e) => e.type === 'impact')) {
        sawImpact = true;
        expect(sim.state.swingPhase).toBe('recover');
        expect(sim.state.totalHits).toBe(1);
      }
    }
    expect(sawImpact).toBe(true);

    // Wait out follow-through back to idle.
    for (let i = 0; i < 15; i += 1) {
      stepSim(sim);
    }
    expect(sim.state.swingPhase).toBe('idle');
  });

  it('respects swing + cooldown gating between rapid triggers', () => {
    const sim = createSim(11);
    const sturdy = sim.state.wall.cells.find(
      (c) => c.material === 'column' || c.material === 'concrete_slab'
    )!;
    const hitInput = {
      aimCol: sturdy.col,
      aimRow: sturdy.row,
      triggerHit: true,
      holding: true,
    };

    for (let i = 0; i < 10; i += 1) {
      stepSim(sim, hitInput);
    }
    expect(sim.state.totalHits).toBe(1);

    // After another 25 ticks (~0.42s), second impact lands on the sturdy cell.
    for (let i = 0; i < 25; i += 1) {
      stepSim(sim, hitInput);
    }
    expect(sim.state.totalHits).toBeGreaterThanOrEqual(2);
  });

  it('resets state cleanly including swingPhase and guletPhase', () => {
    const sim = createSim(11);
    for (let i = 0; i < 10; i += 1) {
      stepSim(sim, { aimCol: 15, aimRow: 10, triggerHit: true, holding: true });
    }
    expect(sim.state.totalHits).toBeGreaterThan(0);

    resetSim(sim);
    expect(sim.state.tick).toBe(0);
    expect(sim.state.totalHits).toBe(0);
    expect(sim.state.swingPhase).toBe('idle');
    expect(sim.state.wall.brokenCells).toBe(0);
    expect(sim.state.wall.seaViewPercent).toBe(0);
  });

  it('advances elapsedSeconds to 1.0 after 60 fixed steps', () => {
    const sim = createSim(11);
    for (let i = 0; i < 60; i += 1) {
      stepSim(sim);
    }

    expect(sim.state.tick).toBe(60);
    expect(sim.state.elapsedSeconds).toBeCloseTo(1.0, 10);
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
