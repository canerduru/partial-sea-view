import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/sim/rng';
import {
  createWall,
  findHittableCell,
  forceBreakAllCells,
  getCell,
  hitWallAt,
} from '../../src/sim/wall';

describe('wall (M1 logic fixes)', () => {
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

  it('drops top-row bricks instead of hanging them upside-down from the ceiling', () => {
    const wall = createWall(createRng(11));
    // Cut row 18 across cols 10..22 and vertical side cuts at row 19 cols 10 and 22.
    // The middle top-row bricks (cols 11..21, row 19) have NO support below and are
    // further than overhang limit from side walls -> must collapse!
    let collapsed = 0;
    for (let c = 10; c <= 22; c += 1) {
      const evs = hitWallAt(wall, c, 18, 20, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') collapsed += ev.count;
      }
    }
    for (const c of [10, 22]) {
      const evs = hitWallAt(wall, c, 19, 20, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') collapsed += ev.count;
      }
    }

    expect(collapsed).toBeGreaterThan(0);
    // Center top-row cell must have fallen under gravity.
    expect(getCell(wall, 16, 19)?.stage).toBe('gone');
  });

  it('collapses overhanging chunks when undermined from below and sides', () => {
    const wall = createWall(createRng(7));
    let collapsedTotal = 0;
    for (let c = 10; c <= 20; c += 1) {
      const evs = hitWallAt(wall, c, 1, 20, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') collapsedTotal += ev.count;
      }
    }
    for (let r = 0; r <= 19; r += 1) {
      for (const c of [10, 20]) {
        const evs = hitWallAt(wall, c, r, 20, 0, 0);
        for (const ev of evs) {
          if (ev.type === 'chunk_collapsed') collapsedTotal += ev.count;
        }
      }
    }

    expect(collapsedTotal).toBeGreaterThan(20);
    expect(getCell(wall, 15, 10)?.stage).toBe('gone');
  });

  it('returns null from findHittableCell inside an open hole beyond forgiveness radius', () => {
    const wall = createWall(createRng(11));
    for (let r = 8; r <= 12; r += 1) {
      for (let c = 12; c <= 16; c += 1) {
        hitWallAt(wall, c, r, 20, 0, 0);
      }
    }
    expect(findHittableCell(wall, 14, 10)).toBeNull();
    expect(findHittableCell(wall, 10, 10)).not.toBeNull();
  });

  it('reaches exact 100% sea view when all cells are broken', () => {
    const wall = createWall(createRng(11));
    forceBreakAllCells(wall);
    expect(wall.brokenCells).toBe(640);
    expect(wall.seaViewPercent).toBe(100);
  });
});
