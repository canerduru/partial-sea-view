/**
 * Pure TypeScript breakable wall grid (32x20), damage stages, weak spots,
 * hidden contractor surprises, gravity-aware overhang support collapse,
 * and sea-view % calculation.
 */

import {
  CELL_HP,
  SUPPORT,
  SURPRISES,
  TOOLS,
  VIEW_WEIGHT,
  WALL_GRID,
  WEAK_SPOT,
  WORKERS,
} from './balance';
import type { SeededRng } from './rng';

export type CellMaterial =
  | 'plaster_brick'
  | 'bare_brick'
  | 'patch_brick'
  | 'concrete_slab'
  | 'column';

export type CellStage = 'intact' | 'cracked' | 'gone';

export type HiddenSurprise = 'none' | 'styrofoam' | 'copper_pipe';

export interface WallCell {
  col: number;
  row: number;
  index: number;
  material: CellMaterial;
  hp: number;
  maxHp: number;
  stage: CellStage;
  viewWeight: number;
  hiddenSurprise: HiddenSurprise;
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
  weakSpotIndex: number | null;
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
      cause: 'hit' | 'collapse' | 'surprise';
      variant: number;
      impactCol: number;
      impactRow: number;
    }
  | {
      type: 'chunk_collapsed';
      count: number;
      cells: number[];
      materials: CellMaterial[];
    }
  | {
      type: 'weak_spot_hit';
      col: number;
      row: number;
    }
  | {
      type: 'surprise_triggered';
      kind: 'styrofoam' | 'copper_pipe';
      col: number;
      row: number;
      bonusScrap: number;
    };

export interface HitOptions {
  damage?: number;
  splashRadius?: number;
  splashDamage?: number;
  weakSpotMult?: number;
  aimForgiveRadius?: number;
  rng?: SeededRng;
}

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

export function refreshWeakSpot(wall: WallState, rng?: SeededRng): void {
  if (wall.brokenCells >= wall.totalCells) {
    wall.weakSpotIndex = null;
    return;
  }

  // Prefer alive cells adjacent to a broken or cracked cell so the weak spot
  // reads as a spreading fault line right where the player is working.
  const frontier: WallCell[] = [];
  const interiorJunctions: WallCell[] = [];
  const fallbackAlive: WallCell[] = [];

  for (const cell of wall.cells) {
    if (cell.stage === 'gone') {
      continue;
    }
    fallbackAlive.push(cell);

    let nearDamage = false;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nb = getCell(wall, cell.col + dc, cell.row + dr);
      if (nb && nb.stage !== 'intact') {
        nearDamage = true;
        break;
      }
    }
    if (nearDamage) {
      frontier.push(cell);
    } else if (
      cell.col >= 4 &&
      cell.col <= wall.cols - 5 &&
      cell.row >= 3 &&
      cell.row <= wall.rows - 4 &&
      (cell.material === 'plaster_brick' || cell.material === 'bare_brick')
    ) {
      interiorJunctions.push(cell);
    }
  }

  const pool =
    frontier.length > 0
      ? frontier
      : interiorJunctions.length > 0
        ? interiorJunctions
        : fallbackAlive;

  if (pool.length === 0) {
    wall.weakSpotIndex = null;
    return;
  }

  const pickIdx = rng
    ? Math.floor(rng.next() * pool.length)
    : (wall.brokenCells * 7 + 3) % pool.length;
  wall.weakSpotIndex = pool[pickIdx]?.index ?? pool[0]!.index;
}

export function createWall(rng: SeededRng): WallState {
  const { cols, rows, variants } = WALL_GRID;
  const totalCells = cols * rows;
  const slabRowSet = new Set<number>(WALL_GRID.slabRows);
  const columnColSet = new Set<number>(WALL_GRID.columnCols);

  // Seeded worn brick patches so the wall has texture before first hit.
  const patches: Array<{ cx: number; cy: number; r: number }> = [];
  for (let i = 0; i < WALL_GRID.wornPatchCount; i += 1) {
    patches.push({
      cx: rng.next() * cols,
      cy: rng.next() * rows,
      r: WALL_GRID.wornPatchRadius * (0.65 + rng.next() * 0.7),
    });
  }

  const cells: WallCell[] = [];
  const surpriseCandidates: WallCell[] = [];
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

      const cell: WallCell = {
        col,
        row,
        index: cellIndex(cols, col, row),
        material,
        hp: maxHp,
        maxHp,
        stage: 'intact',
        viewWeight,
        hiddenSurprise: 'none',
        variant: Math.floor(rng.next() * variants),
        rotStep: Math.floor(rng.next() * 4),
        jitterX: (rng.next() * 2 - 1) * WALL_GRID.jitterXZ,
        jitterY: (rng.next() * 2 - 1) * WALL_GRID.jitterY,
        jitterZ: (rng.next() * 2 - 1) * WALL_GRID.jitterXZ,
      };
      cells.push(cell);

      if (
        material === 'plaster_brick' &&
        col >= 4 &&
        col <= 27 &&
        row >= 3 &&
        row <= 16
      ) {
        surpriseCandidates.push(cell);
      }
    }
  }

  // Seed hidden contractor surprises (styrofoam filler & stray copper pipe).
  for (let i = surpriseCandidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = surpriseCandidates[i]!;
    surpriseCandidates[i] = surpriseCandidates[j]!;
    surpriseCandidates[j] = tmp;
  }

  let cursor = 0;
  for (let i = 0; i < SURPRISES.styrofoamCount && cursor < surpriseCandidates.length; i += 1) {
    surpriseCandidates[cursor]!.hiddenSurprise = 'styrofoam';
    cursor += 1;
  }
  for (let i = 0; i < SURPRISES.copperPipeCount && cursor < surpriseCandidates.length; i += 1) {
    surpriseCandidates[cursor]!.hiddenSurprise = 'copper_pipe';
    cursor += 1;
  }

  const wall: WallState = {
    cols,
    rows,
    cells,
    totalCells,
    brokenCells: 0,
    totalViewWeight,
    brokenViewWeight: 0,
    seaViewPercent: 0,
    weakSpotIndex: null,
  };

  refreshWeakSpot(wall, rng);
  return wall;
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
  maxRadius: number = TOOLS.hammer.aimForgiveRadiusCells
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

function triggerCellSurprise(
  wall: WallState,
  cell: WallCell,
  impactCol: number,
  impactRow: number,
  events: WallEvent[],
  surpriseQueue: WallCell[]
): void {
  if (cell.hiddenSurprise === 'none') {
    return;
  }
  const kind = cell.hiddenSurprise;
  cell.hiddenSurprise = 'none';

  if (kind === 'copper_pipe') {
    events.push({
      type: 'surprise_triggered',
      kind: 'copper_pipe',
      col: cell.col,
      row: cell.row,
      bonusScrap: SURPRISES.copperPipeScrap,
    });
    return;
  }

  // Styrofoam contractor filler: shatters nearby alive cells in one pop.
  events.push({
    type: 'surprise_triggered',
    kind: 'styrofoam',
    col: cell.col,
    row: cell.row,
    bonusScrap: 0,
  });

  const rad = SURPRISES.styrofoamBlastRadius;
  const rCeil = Math.ceil(rad);
  for (let dr = -rCeil; dr <= rCeil; dr += 1) {
    for (let dc = -rCeil; dc <= rCeil; dc += 1) {
      if (Math.hypot(dc, dr) > rad) {
        continue;
      }
      const neighbor = getCell(wall, cell.col + dc, cell.row + dr);
      if (!neighbor || neighbor.stage === 'gone') {
        continue;
      }
      neighbor.hp = 0;
      neighbor.stage = 'gone';
      events.push({
        type: 'cell_broken',
        index: neighbor.index,
        col: neighbor.col,
        row: neighbor.row,
        material: neighbor.material,
        cause: 'surprise',
        variant: neighbor.variant,
        impactCol,
        impactRow,
      });
      if (neighbor.hiddenSurprise !== 'none') {
        surpriseQueue.push(neighbor);
      }
    }
  }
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
  events: WallEvent[],
  surpriseQueue: WallCell[]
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
  const collapsedMaterials: CellMaterial[] = [];
  for (const cell of cells) {
    if (cell.stage !== 'gone' && (bestSpan[cell.index] ?? INF) === INF) {
      cell.hp = 0;
      cell.stage = 'gone';
      collapsedIndices.push(cell.index);
      collapsedMaterials.push(cell.material);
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
      if (cell.hiddenSurprise !== 'none') {
        surpriseQueue.push(cell);
      }
    }
  }

  if (collapsedIndices.length > 0) {
    events.push({
      type: 'chunk_collapsed',
      count: collapsedIndices.length,
      cells: collapsedIndices,
      materials: collapsedMaterials,
    });
  }
}

export function hitWallAt(
  wall: WallState,
  targetCol: number,
  targetRow: number,
  damageOrOptions?: number | HitOptions,
  splashRadiusArg?: number,
  splashDamageArg?: number
): WallEvent[] {
  let damage: number;
  let splashRadius: number;
  let splashDamage: number;
  let weakSpotMult: number;
  let aimForgiveRadius: number;
  let rng: SeededRng | undefined;

  if (typeof damageOrOptions === 'object' && damageOrOptions !== null) {
    damage = damageOrOptions.damage ?? TOOLS.hammer.damage;
    splashRadius = damageOrOptions.splashRadius ?? TOOLS.hammer.splashRadius;
    splashDamage = damageOrOptions.splashDamage ?? TOOLS.hammer.splashDamage;
    weakSpotMult = damageOrOptions.weakSpotMult ?? WEAK_SPOT.baseDamageMult;
    aimForgiveRadius =
      damageOrOptions.aimForgiveRadius ?? TOOLS.hammer.aimForgiveRadiusCells;
    rng = damageOrOptions.rng;
  } else {
    damage = damageOrOptions ?? TOOLS.hammer.damage;
    splashRadius = splashRadiusArg ?? TOOLS.hammer.splashRadius;
    splashDamage = splashDamageArg ?? TOOLS.hammer.splashDamage;
    weakSpotMult = WEAK_SPOT.baseDamageMult;
    aimForgiveRadius = TOOLS.hammer.aimForgiveRadiusCells;
  }

  const events: WallEvent[] = [];
  const center = findHittableCell(wall, targetCol, targetRow, aimForgiveRadius);
  if (!center) {
    return events;
  }

  const hitWeakSpot = wall.weakSpotIndex === center.index;
  const centerMult = hitWeakSpot ? weakSpotMult : 1;
  if (hitWeakSpot) {
    events.push({ type: 'weak_spot_hit', col: center.col, row: center.row });
  }

  let anyBroken = false;
  const surpriseQueue: WallCell[] = [];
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
          ? damage * centerMult
          : splashDamage *
            (hitWeakSpot ? 1.35 : 1) *
            Math.max(0.25, 1 - dist / (splashRadius + 0.35));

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
        if (cell.hiddenSurprise !== 'none') {
          surpriseQueue.push(cell);
        }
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

  // Drain any triggered contractor surprises and run collapse once after.
  while (surpriseQueue.length > 0) {
    const surpriseCell = surpriseQueue.shift()!;
    triggerCellSurprise(
      wall,
      surpriseCell,
      center.col,
      center.row,
      events,
      surpriseQueue
    );
  }

  if (anyBroken) {
    collapseUnsupportedCells(wall, center.col, center.row, events, surpriseQueue);
    while (surpriseQueue.length > 0) {
      const surpriseCell = surpriseQueue.shift()!;
      triggerCellSurprise(
        wall,
        surpriseCell,
        center.col,
        center.row,
        events,
        surpriseQueue
      );
      collapseUnsupportedCells(wall, center.col, center.row, events, surpriseQueue);
    }
  }

  if (events.length > 0) {
    recomputeWallStats(wall);
    const prevWeak =
      wall.weakSpotIndex !== null ? wall.cells[wall.weakSpotIndex] : null;
    if (hitWeakSpot || !prevWeak || prevWeak.stage === 'gone') {
      refreshWeakSpot(wall, rng);
    }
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
    wall.weakSpotIndex = null;
  }
  return events;
}

export interface PlannedPatchCell {
  index: number;
  col: number;
  row: number;
}

/**
 * Plans bottom-up, strictly gravity-supported night patch bricks WITHOUT mutating wall state.
 * Mirrors collapseUnsupportedCells rules so patch bricks NEVER hang upside-down from row+1
 * or exceed SUPPORT.brickMaxOverhang sideways.
 */
export function planNightPatches(
  wall: WallState,
  openedThisDay: number,
  rng: SeededRng
): PlannedPatchCell[] {
  const budget = Math.floor(
    Math.max(0, openedThisDay) * WORKERS.maxPatchFractionOfDay
  );
  if (budget <= 0) {
    return [];
  }

  const { cols, rows, cells } = wall;
  const maxSpan = Math.max(
    SUPPORT.brickMaxOverhang,
    SUPPORT.structuralMaxOverhang
  );
  const INF = 255;
  const virtualAlive = new Uint8Array(cells.length);
  for (const c of cells) {
    virtualAlive[c.index] = c.stage !== 'gone' ? 1 : 0;
  }

  function computeVirtualSpans(): Uint8Array {
    const span = new Uint8Array(cells.length);
    span.fill(INF);
    const buckets: number[][] = Array.from({ length: maxSpan + 1 }, () => []);

    const enqueue = (idx: number, s: number): void => {
      if (s > maxSpan || s >= (span[idx] ?? INF)) return;
      span[idx] = s;
      buckets[s]!.push(idx);
    };

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (row === 0 || col === 0 || col === cols - 1) {
          const idx = cellIndex(cols, col, row);
          if (virtualAlive[idx] === 1) enqueue(idx, 0);
        }
      }
    }

    for (let s = 0; s <= maxSpan; s += 1) {
      const q = buckets[s]!;
      for (let i = 0; i < q.length; i += 1) {
        const idx = q[i]!;
        if (span[idx] !== s) continue;
        const cell = cells[idx]!;
        // Upward carries span (compression travels straight up).
        if (cell.row + 1 < rows) {
          const upIdx = cellIndex(cols, cell.col, cell.row + 1);
          if (
            virtualAlive[upIdx] === 1 &&
            s <= maxOverhangForMaterial(cells[upIdx]!.material)
          ) {
            enqueue(upIdx, s);
          }
        }
        // Sideways increments overhang span.
        for (const dc of [-1, 1] as const) {
          const nc = cell.col + dc;
          if (nc < 0 || nc >= cols) continue;
          const nbIdx = cellIndex(cols, nc, cell.row);
          if (
            virtualAlive[nbIdx] === 1 &&
            s + 1 <= maxOverhangForMaterial(cells[nbIdx]!.material)
          ) {
            enqueue(nbIdx, s + 1);
          }
        }
      }
    }
    return span;
  }

  let virtualSpan = computeVirtualSpans();

  function hasVirtualSupport(col: number, row: number): boolean {
    if (row === 0 || col === 0 || col === cols - 1) {
      return true;
    }
    // Supported directly from below within brick overhang limit.
    if (row > 0) {
      const belowIdx = cellIndex(cols, col, row - 1);
      if (
        virtualAlive[belowIdx] === 1 &&
        (virtualSpan[belowIdx] ?? INF) <= SUPPORT.brickMaxOverhang
      ) {
        return true;
      }
    }
    // Supported laterally from left or right within brick overhang limit.
    for (const dc of [-1, 1] as const) {
      const nc = col + dc;
      if (nc < 0 || nc >= cols) continue;
      const sideIdx = cellIndex(cols, nc, row);
      if (
        virtualAlive[sideIdx] === 1 &&
        (virtualSpan[sideIdx] ?? INF) + 1 <= SUPPORT.brickMaxOverhang
      ) {
        return true;
      }
    }
    // Never hang patch bricks upside-down from row + 1!
    return false;
  }

  const planned: PlannedPatchCell[] = [];
  for (let i = 0; i < budget; i += 1) {
    const candidates: WallCell[] = [];
    for (const cell of cells) {
      if (
        virtualAlive[cell.index] === 0 &&
        hasVirtualSupport(cell.col, cell.row)
      ) {
        candidates.push(cell);
      }
    }
    if (candidates.length === 0) {
      break;
    }

    // Prefer lowest supported rows first so masonry builds upward from the slab.
    let minRow = candidates[0]!.row;
    for (const c of candidates) {
      if (c.row < minRow) minRow = c.row;
    }
    const band = candidates.filter((c) => c.row <= minRow + 1);
    const chosen = band[Math.floor(rng.next() * band.length)]!;
    virtualAlive[chosen.index] = 1;
    planned.push({ index: chosen.index, col: chosen.col, row: chosen.row });
    virtualSpan = computeVirtualSpans();
  }

  // Sort bottom-up, left-to-right so the mason sweeps each course naturally.
  planned.sort((a, b) => a.row - b.row || a.col - b.col);
  return planned;
}

/**
 * Places a single cheap patch_brick (HP 1, 2x plaster scrap) and refreshes stats.
 */
export function placePatchBrick(
  wall: WallState,
  targetIndex: number,
  rng?: SeededRng
): boolean {
  const cell = wall.cells[targetIndex];
  if (!cell || cell.stage !== 'gone') {
    return false;
  }
  cell.material = 'patch_brick';
  cell.hp = CELL_HP.patch_brick;
  cell.maxHp = CELL_HP.patch_brick;
  cell.stage = 'intact';
  cell.hiddenSurprise = 'none';
  recomputeWallStats(wall);
  refreshWeakSpot(wall, rng);
  return true;
}

/**
 * Night patch builder (M7 ?workers=1).
 * Restores at most floor(openedThisDay * maxPatchFractionOfDay) gone cells as
 * cheap single-hit patch_brick (2x plaster scrap), anchored directly to the
 * bottom slab, side walls, or an already-alive neighbor so no brick floats.
 */
export function applyNightPatches(
  wall: WallState,
  openedThisDay: number,
  rng: SeededRng
): number[] {
  const planned = planNightPatches(wall, openedThisDay, rng);
  const patchedIndices: number[] = [];
  for (const item of planned) {
    if (placePatchBrick(wall, item.index, rng)) {
      patchedIndices.push(item.index);
    }
  }
  return patchedIndices;
}
