import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/sim/rng';
import {
  createWall,
  forceBreakAllCells,
  getCell,
  hitWallAt,
} from '../../src/sim/wall';

describe('wall (M1)', () => {
  it('initializes 32x20 (640 cells) at 0% sea view deterministically', () => {
    const a = createWall(createRng(11));
    const b = createWall(createRng(11));

    expect(a.cols).toBe(32);
    expect(a.rows).toBe(20);
    expect(a.totalCells).toBe(640);
    expect(a.brokenCells).toBe(0);
    expect(a.seaViewPercent).toBe(0);
    expect(a).toEqual(b);
  });

  it('degrades plaster_brick from intact to cracked to gone', () => {
    const wall = createWall(createRng(11));
    // Find a plaster_brick cell safely away from edges.
    const target = wall.cells.find(
      (c) =>
        c.material === 'plaster_brick' &&
        c.col > 3 &&
        c.col < wall.cols - 4 &&
        c.row > 3 &&
        c.row < wall.rows - 4
    );
    expect(target).toBeDefined();

    const ev1 = hitWallAt(wall, target!.col, target!.row, 1, 0, 0);
    expect(target!.stage).toBe('cracked');
    expect(ev1.some((e) => e.type === 'cell_damaged')).toBe(true);

    const ev2 = hitWallAt(wall, target!.col, target!.row, 1, 0, 0);
    expect(target!.stage).toBe('gone');
    expect(
      ev2.some((e) => e.type === 'cell_broken' && e.index === target!.index)
    ).toBe(true);
    expect(wall.brokenCells).toBe(1);
    expect(wall.seaViewPercent).toBeGreaterThan(0);
  });

  it('collapses unsupported interior chunks via flood-fill when cut free', () => {
    const wall = createWall(createRng(7));
    // Cut a closed rectangular ring around cells col [11..13], row [10..12].
    const ring: Array<[number, number]> = [];
    for (let c = 10; c <= 14; c += 1) {
      ring.push([c, 9], [c, 13]);
    }
    for (let r = 10; r <= 12; r += 1) {
      ring.push([10, r], [14, r]);
    }

    let collapsedTotal = 0;
    for (const [c, r] of ring) {
      const evs = hitWallAt(wall, c, r, 10, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') {
          collapsedTotal += ev.count;
        }
      }
    }

    expect(collapsedTotal).toBe(9);
    for (let r = 10; r <= 12; r += 1) {
      for (let c = 11; c <= 13; c += 1) {
        expect(getCell(wall, c, r)?.stage).toBe('gone');
      }
    }
  });

  it('reaches exact 100% sea view when all cells are broken', () => {
    const wall = createWall(createRng(11));
    forceBreakAllCells(wall);
    expect(wall.brokenCells).toBe(640);
    expect(wall.seaViewPercent).toBe(100);
  });
});
