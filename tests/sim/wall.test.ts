import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/sim/rng';
import {
  createWall,
  findHittableCell,
  forceBreakAllCells,
  getCell,
  hitWallAt,
} from '../../src/sim/wall';

describe('wall (M2)', () => {
  it('initializes 32x20 (640 cells) at 0% sea view with weak spot and surprises', () => {
    const a = createWall(createRng(11));
    const b = createWall(createRng(11));

    expect(a.cols).toBe(32);
    expect(a.rows).toBe(20);
    expect(a.totalCells).toBe(640);
    expect(a.brokenCells).toBe(0);
    expect(a.seaViewPercent).toBe(0);
    expect(a.weakSpotIndex).not.toBeNull();
    expect(
      a.cells.filter((c) => c.hiddenSurprise === 'styrofoam').length
    ).toBe(2);
    expect(
      a.cells.filter((c) => c.hiddenSurprise === 'copper_pipe').length
    ).toBe(1);
    expect(a).toEqual(b);
  });

  it('degrades plaster_brick from intact to cracked to gone', () => {
    const wall = createWall(createRng(11));
    const target = wall.cells.find(
      (c) =>
        c.material === 'plaster_brick' &&
        c.hiddenSurprise === 'none' &&
        c.col > 3 &&
        c.col < wall.cols - 4 &&
        c.row > 3 &&
        c.row < wall.rows - 4
    )!;

    const ev1 = hitWallAt(wall, target.col, target.row, {
      damage: 2,
      splashRadius: 0,
      splashDamage: 0,
    });
    expect(target.stage).toBe('cracked');
    expect(ev1.some((e) => e.type === 'cell_damaged')).toBe(true);

    const ev2 = hitWallAt(wall, target.col, target.row, {
      damage: 10,
      splashRadius: 0,
      splashDamage: 0,
    });
    expect(target.stage).toBe('gone');
    expect(
      ev2.some((e) => e.type === 'cell_broken' && e.index === target.index)
    ).toBe(true);
    expect(wall.brokenCells).toBe(1);
    expect(wall.seaViewPercent).toBeGreaterThan(0);
  });

  it('triggers weak spot bonus damage and refreshes weakSpotIndex', () => {
    const rng = createRng(11);
    const wall = createWall(rng);
    const initialIdx = wall.weakSpotIndex!;
    const cell = wall.cells[initialIdx]!;

    const evs = hitWallAt(wall, cell.col, cell.row, {
      damage: 3,
      splashRadius: 0,
      splashDamage: 0,
      weakSpotMult: 2.0,
      rng,
    });

    expect(evs.some((e) => e.type === 'weak_spot_hit')).toBe(true);
    expect(wall.weakSpotIndex).not.toBe(initialIdx);
  });

  it('triggers styrofoam shatter and copper pipe bonus surprises', () => {
    const wall = createWall(createRng(11));
    const styro = wall.cells.find((c) => c.hiddenSurprise === 'styrofoam')!;
    const pipe = wall.cells.find((c) => c.hiddenSurprise === 'copper_pipe')!;

    const styroEvs = hitWallAt(wall, styro.col, styro.row, {
      damage: 50,
      splashRadius: 0,
      splashDamage: 0,
    });
    expect(
      styroEvs.some((e) => e.type === 'surprise_triggered' && e.kind === 'styrofoam')
    ).toBe(true);
    expect(styroEvs.filter((e) => e.type === 'cell_broken').length).toBeGreaterThan(4);

    if (pipe.stage !== 'gone') {
      const pipeEvs = hitWallAt(wall, pipe.col, pipe.row, {
        damage: 50,
        splashRadius: 0,
        splashDamage: 0,
      });
      expect(
        pipeEvs.some(
          (e) =>
            e.type === 'surprise_triggered' &&
            e.kind === 'copper_pipe' &&
            e.bonusScrap > 0
        )
      ).toBe(true);
    }
  });

  it('drops top-row bricks instead of hanging them upside-down from the ceiling', () => {
    const wall = createWall(createRng(11));
    let collapsed = 0;
    for (let c = 10; c <= 22; c += 1) {
      const evs = hitWallAt(wall, c, 18, 40, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') collapsed += ev.count;
      }
    }
    for (const c of [10, 22]) {
      const evs = hitWallAt(wall, c, 19, 40, 0, 0);
      for (const ev of evs) {
        if (ev.type === 'chunk_collapsed') collapsed += ev.count;
      }
    }

    expect(collapsed).toBeGreaterThan(0);
    expect(getCell(wall, 16, 19)?.stage).toBe('gone');
  });

  it('returns null from findHittableCell inside an open hole beyond forgiveness radius', () => {
    const wall = createWall(createRng(11));
    for (let r = 8; r <= 12; r += 1) {
      for (let c = 12; c <= 16; c += 1) {
        hitWallAt(wall, c, r, 40, 0, 0);
      }
    }
    expect(findHittableCell(wall, 14, 10)).toBeNull();
    expect(findHittableCell(wall, 10, 10)).not.toBeNull();
  });

  it('reaches exact 100% sea view and clears weakSpotIndex when all cells are broken', () => {
    const wall = createWall(createRng(11));
    forceBreakAllCells(wall);
    expect(wall.brokenCells).toBe(640);
    expect(wall.seaViewPercent).toBe(100);
    expect(wall.weakSpotIndex).toBeNull();
  });
});
