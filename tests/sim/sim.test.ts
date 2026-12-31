import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSim, stepSim } from '../../src/sim/sim';

describe('sim (M1)', () => {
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

  it('respects hammer hit cooldown between rapid triggers', () => {
    const sim = createSim(11);
    const hitInput = {
      aimCol: 15,
      aimRow: 10,
      triggerHit: true,
      holding: true,
    };

    stepSim(sim, hitInput);
    expect(sim.state.totalHits).toBe(1);

    // Immediately next tick should be gated by cooldown.
    stepSim(sim, hitInput);
    expect(sim.state.totalHits).toBe(1);

    // After 20 ticks (~0.33s > 0.22s cooldown), next hit fires.
    for (let i = 0; i < 20; i += 1) {
      stepSim(sim, hitInput);
    }
    expect(sim.state.totalHits).toBeGreaterThanOrEqual(2);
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
