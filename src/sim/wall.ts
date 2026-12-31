/**
 * Pure TypeScript breakable wall grid (32x20), damage stages,
 * gravity-aware overhang support collapse, and sea-view % calculation.
 */

import { CELL_HP, HAMMER, SUPPORT, VIEW_WEIGHT, WALL_GRID } from './balance';
import type { SeededRng } from './rng';

export type CellMaterial =
  | 'plaster_brick'
  | 'bare_brick'
  | 'concrete_slab'
  | 'column';

export type CellStage = 'intact' | 'cracked' | 'gone';

export interface WallCell {
  col: number;
  row: number;
  index: number;
  material: CellMaterial;
  hp: number;
  maxHp: number;
  stage: CellStage;
  viewWeight: number;
  variant: number;
  rotStep: number;
  jitterX: number;
  jitterY: number;
  jitterZ: number;
}

export interface WallState {
  cols: number;
  rows: number;
  cells: WallCell[];
  totalCells: number;
  brokenCells: number;
  totalViewWeight: number;
  brokenViewWeight: number;
  seaViewPercent: number;
}

export type WallEvent =
  | {
      type: 'cell_damaged';
      index: number;
      col: number;
      row: number;
      stage: CellStage;
      hp: number;
      maxHp: number;
    }
  | {
      type: 'cell_broken';
      index: number;
      col: number;
      row: number;
      material: CellMaterial;
      cause: 'hit' | 'collapse';
      variant: number;
      impactCol: number;
      impactRow: number;
    }
  | {
      type: 'chunk_collapsed';
      count: number;
      cells: number[];
    };

function cellIndex(cols: number, col: number, row: number): number {
  return row * cols + col;
}

function inBounds(cols: number, rows: number, col: number, row: number): boolean {
  return col >= 0 && col < cols && row >= 0 && row < rows;
}

function isStructuralMaterial(material: CellMaterial): boolean {
  return material === 'concrete_slab' || material === 'column';
}

function maxOverhangForMaterial(material: CellMaterial): number {
  return isStructuralMaterial(material)
    ? SUPPORT.structuralMaxOverhang
    : SUPPORT.brickMaxOverhang;
}

function computeViewWeight(cols: number, rows: number, col: number, row: number): number {
  if (col >= 3 && col <= cols - 4 && row >= 3 && row <= rows - 4) {
    return VIEW_WEIGHT.center;
  }
  if (col >= 1 && col <= cols - 2 && row >= 1 && row <= rows - 2) {
    return VIEW_WEIGHT.mid;
  }
  return VIEW_WEIGHT.outer;
}

export function createWall(rng: SeededRng): WallState {
  const { cols, rows, variants } = WALL_GRID;
  const totalCells = cols * rows;
  const slabRowSet = new Set<number>(WALL_GRID.slabRows);
  const columnColSet = new Set<number>(WALL_GRID.columnCols);

  // Seeded worn brick patches so the wall doesn't look uniform before first hit.
  const patches: Array<{ cx: number; cy: number; r: number }> = [];
  for (let i = 0; i < WALL_GRID.wornPatchCount; i += 1) {
    patches.push({
      cx: rng.next() * cols,
      cy: rng.next() * rows,
      r: WALL_GRID.wornPatchRadius * (0.65 + rng.next() * 0.7),
    });
  }

  const cells: WallCell[] = [];
  let totalViewWeight = 0;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let material: CellMaterial = 'plaster_brick';
      if (slabRowSet.has(row)) {
        material = 'concrete_slab';
      } else if (columnColSet.has(col)) {
        material = 'column';
      } else {
        for (const patch of patches) {
          const dist = Math.hypot(col + 0.5 - patch.cx, row + 0.5 - patch.cy);
          if (dist <= patch.r && rng.next() < 0.58) {
            material = 'bare_brick';
            break;
          }
        }
      }

      const maxHp = CELL_HP[material];
      const viewWeight = computeViewWeight(cols, rows, col, row);
      totalViewWeight += viewWeight;

      cells.push({
        col,
        row,
        index: cellIndex(cols, col, row),
        material,
        hp: maxHp,
        maxHp,
        stage: 'intact',
        viewWeight,
        variant: Math.floor(rng.next() * variants),
        rotStep: Math.floor(rng.next() * 4),
        jitterX: (rng.next() * 2 - 1) * WALL_GRID.jitterXZ,
        jitterY: (rng.next() * 2 - 1) * WALL_GRID.jitterY,
        jitterZ: (rng.next() * 2 - 1) * WALL_GRID.jitterXZ,
      });
    }
  }

  return {
    cols,
    rows,
    cells,
    totalCells,
    brokenCells: 0,
    totalViewWeight,
    brokenViewWeight: 0,
    seaViewPercent: 0,
  };
}

export function getCell(wall: WallState, col: number, row: number): WallCell | null {
  if (!inBounds(wall.cols, wall.rows, col, row)) {
    return null;
  }
  return wall.cells[cellIndex(wall.cols, col, row)] ?? null;
}

export function recomputeWallStats(wall: WallState): void {
  let brokenCells = 0;
  let brokenViewWeight = 0;
  for (const cell of wall.cells) {
    if (cell.stage === 'gone') {
      brokenCells += 1;
      brokenViewWeight += cell.viewWeight;
    }
  }
  wall.brokenCells = brokenCells;
  wall.brokenViewWeight = brokenViewWeight;
  if (brokenCells === wall.totalCells) {
    wall.seaViewPercent = 100;
  } else if (wall.totalViewWeight <= 0) {
    wall.seaViewPercent = 0;
  } else {
    wall.seaViewPercent = Math.min(
      99.9,
      (brokenViewWeight / wall.totalViewWeight) * 100
    );
  }
}

/**
 * Returns the target cell if alive, or the nearest alive cell within maxRadius.
 * Used by both sim and renderer so aiming agrees on masonry vs. empty sea.
 */
export function findHittableCell(
  wall: WallState,
  targetCol: number,
  targetRow: number,
  maxRadius: number = HAMMER.aimForgiveRadiusCells
): WallCell | null {
  const direct = getCell(wall, targetCol, targetRow);
  if (direct && direct.stage !== 'gone') {
    return direct;
  }

  const rCeil = Math.ceil(maxRadius);
  let best: WallCell | null = null;
  let bestDist = maxRadius + 1e-6;

  for (let dr = -rCeil; dr <= rCeil; dr += 1) {
    for (let dc = -rCeil; dc <= rCeil; dc += 1) {
      const dist = Math.hypot(dc, dr);
      if (dist > bestDist) {
        continue;
      }
      const candidate = getCell(wall, targetCol + dc, targetRow + dr);
      if (candidate && candidate.stage !== 'gone') {
        best = candidate;
        bestDist = dist;
      }
    }
  }

  return best;
}

/**
 * Gravity-aware support propagation using bucketed Dijkstra minimizing overhang span:
 * - Roots (span 0): bottom slab (row 0) and left/right hotel shear walls (col 0, cols-1).
 *   Top row (rows-1) is NOT anchored so bricks cannot hang upside-down from the ceiling.
 * - Upward (r+1): carries current span (compression travels straight up).
 * - Sideways (c±1): increments span by 1, bounded by material overhang limit.
 * - Downward (r-1): forbidden for brick/plaster; allowed only 1 structural cell from span 0.
 */
function collapseUnsupportedCells(
  wall: WallState,
  impactCol: number,
  impactRow: number,
  events: WallEvent[]
): void {
  const { cols, rows, cells } = wall;
  const maxSpan = Math.max(SUPPORT.brickMaxOverhang, SUPPORT.structuralMaxOverhang);
  const INF = 255;
  const bestSpan = new Uint8Array(cells.length);
  bestSpan.fill(INF);

  const buckets: number[][] = Array.from({ length: maxSpan + 1 }, () => []);

  function enqueue(idx: number, span: number): void {
    if (span > maxSpan || span >= (bestSpan[idx] ?? INF)) {
      return;
    }
    bestSpan[idx] = span;
    buckets[span]!.push(idx);
  }

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const isRoot = row === 0 || col === 0 || col === cols - 1;
      if (!isRoot) {
        continue;
      }
      const idx = cellIndex(cols, col, row);
      const cell = cells[idx];
      if (cell && cell.stage !== 'gone') {
        enqueue(idx, 0);
      }
    }
  }

  for (let span = 0; span <= maxSpan; span += 1) {
    const queue = buckets[span]!;
    for (let q = 0; q < queue.length; q += 1) {
      const idx = queue[q]!;
      if (bestSpan[idx] !== span) {
        continue;
      }
      const cell = cells[idx];
      if (!cell) {
        continue;
      }

      // Upward compression support.
      if (cell.row + 1 < rows) {
        const nIdx = cellIndex(cols, cell.col, cell.row + 1);
        const neighbor = cells[nIdx];
        if (
          neighbor &&
          neighbor.stage !== 'gone' &&
          span <= maxOverhangForMaterial(neighbor.material)
        ) {
          enqueue(nIdx, span);
        }
      }

      // Sideways overhang support.
      for (const dc of [-1, 1] as const) {
        const nc = cell.col + dc;
        if (nc < 0 || nc >= cols) {
          continue;
        }
        const nIdx = cellIndex(cols, nc, cell.row);
        const neighbor = cells[nIdx];
        const nextSpan = span + 1;
        if (
          neighbor &&
          neighbor.stage !== 'gone' &&
          nextSpan <= maxOverhangForMaterial(neighbor.material)
        ) {
          enqueue(nIdx, nextSpan);
        }
      }

      // Limited structural hang-down (never hangs brick chains upside-down).
      if (span === 0 && SUPPORT.structuralMaxHangDown > 0 && cell.row - 1 >= 0) {
        const nIdx = cellIndex(cols, cell.col, cell.row - 1);
        const neighbor = cells[nIdx];
        if (
          neighbor &&
          neighbor.stage !== 'gone' &&
          isStructuralMaterial(neighbor.material)
        ) {
          enqueue(nIdx, maxOverhangForMaterial(neighbor.material));
        }
      }
    }
  }

  const collapsedIndices: number[] = [];
  for (const cell of cells) {
    if (cell.stage !== 'gone' && (bestSpan[cell.index] ?? INF) === INF) {
      cell.hp = 0;
      cell.stage = 'gone';
      collapsedIndices.push(cell.index);
      events.push({
        type: 'cell_broken',
        index: cell.index,
        col: cell.col,
        row: cell.row,
        material: cell.material,
        cause: 'collapse',
        variant: cell.variant,
        impactCol,
        impactRow,
      });
    }
  }

  if (collapsedIndices.length > 0) {
    events.push({
      type: 'chunk_collapsed',
      count: collapsedIndices.length,
      cells: collapsedIndices,
    });
  }
}

export function hitWallAt(
  wall: WallState,
  targetCol: number,
  targetRow: number,
  damage: number = HAMMER.damage,
  splashRadius: number = HAMMER.splashRadiusCells,
  splashDamage: number = HAMMER.splashDamage
): WallEvent[] {
  const events: WallEvent[] = [];
  const center = findHittableCell(
    wall,
    targetCol,
    targetRow,
    HAMMER.aimForgiveRadiusCells
  );
  if (!center) {
    return events;
  }

  let anyBroken = false;
  const rCeil = Math.ceil(splashRadius);

  for (let dr = -rCeil; dr <= rCeil; dr += 1) {
    for (let dc = -rCeil; dc <= rCeil; dc += 1) {
      const dist = Math.hypot(dc, dr);
      if (dist > splashRadius && !(dc === 0 && dr === 0)) {
        continue;
      }
      const cell = getCell(wall, center.col + dc, center.row + dr);
      if (!cell || cell.stage === 'gone') {
        continue;
      }

      const applied =
        dc === 0 && dr === 0
          ? damage
          : splashDamage * Math.max(0.25, 1 - dist / (splashRadius + 0.35));

      const prevStage = cell.stage;
      cell.hp = Math.max(0, cell.hp - applied);

      if (cell.hp <= 0) {
        cell.stage = 'gone';
        anyBroken = true;
        events.push({
          type: 'cell_broken',
          index: cell.index,
          col: cell.col,
          row: cell.row,
          material: cell.material,
          cause: 'hit',
          variant: cell.variant,
          impactCol: center.col,
          impactRow: center.row,
        });
      } else if (cell.hp < cell.maxHp) {
        cell.stage = 'cracked';
        if (prevStage !== cell.stage || applied > 0) {
          events.push({
            type: 'cell_damaged',
            index: cell.index,
            col: cell.col,
            row: cell.row,
            stage: cell.stage,
            hp: cell.hp,
            maxHp: cell.maxHp,
          });
        }
      }
    }
  }

  if (anyBroken) {
    collapseUnsupportedCells(wall, center.col, center.row, events);
  }

  if (events.length > 0) {
    recomputeWallStats(wall);
  }

  return events;
}

export function forceBreakAllCells(wall: WallState): WallEvent[] {
  const events: WallEvent[] = [];
  for (const cell of wall.cells) {
    if (cell.stage !== 'gone') {
      cell.hp = 0;
      cell.stage = 'gone';
      events.push({
        type: 'cell_broken',
        index: cell.index,
        col: cell.col,
        row: cell.row,
        material: cell.material,
        cause: 'hit',
        variant: cell.variant,
        impactCol: cell.col,
        impactRow: cell.row,
      });
    }
  }
  if (events.length > 0) {
    recomputeWallStats(wall);
  }
  return events;
}
