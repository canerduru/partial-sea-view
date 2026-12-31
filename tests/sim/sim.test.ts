import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSim, stepSim } from '../../src/sim/sim';

describe('sim (M0)', () => {
  it('is deterministic for the same seed across 300 steps', () => {
    const a = createSim(42);
    const b = createSim(42);

    for (let i = 0; i < 300; i += 1) {
      stepSim(a);
      stepSim(b);
    }

    expect(a.state).toEqual(b.state);
  });

  it('produces different initial offsets for different seeds', () => {
    const a = createSim(11);
    const b = createSim(99);

    expect(a.state.initialOffset).not.toBe(b.state.initialOffset);
  });

  it('advances elapsedSeconds to 1.0 after 60 fixed steps', () => {
    const sim = createSim(11);
    for (let i = 0; i < 60; i += 1) {
      stepSim(sim);
    }

    expect(sim.state.tick).toBe(60);
    expect(sim.state.elapsedSeconds).toBeCloseTo(1.0, 10);
  });

  it('keeps src/sim free of three.js and DOM references', () => {
    const simDir = join(process.cwd(), 'src', 'sim');
    const files = readdirSync(simDir).filter((name) => name.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(join(simDir, file), 'utf8');
      expect(source).not.toMatch(/from\s+['"]three['"]/);
      expect(source).not.toMatch(/\bwindow\b/);
      expect(source).not.toMatch(/\bdocument\b/);
    }
  });
});
