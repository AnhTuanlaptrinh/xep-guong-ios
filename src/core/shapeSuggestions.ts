import { evaluateBoard } from './evaluator';
import { getPuzzleDrawMode } from './session';
import {
  SHAPE_TEMPLATES,
  canonicalShapeKey,
  getShapeOrientations,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls,
  normalizeCoords
} from './shapes';
import type { BoardEvaluation, Clue, Coord, Pane, PuzzleDef, RuleCategory, ShapeTemplate } from './types';

export type PlayMode = 'campaign' | 'daily' | 'endless' | 'expedition' | 'quick_play';

export interface SuggestedShapeItem {
  /** Stable identifier for the chip: template.id for rule-defined templates, or canonical shape key for solution-extracted shapes */
  id: string;
  /** Canonical shape key from canonicalShapeKey(cells, allowFlip) */
  canonicalKey: string;
  /** Normalized template (r >= 0, c >= 0, sorted row-major) suitable for renderMiniShapeSvg */
  template: ShapeTemplate;
  /** Number of cells in this shape */
  cellCount: number;
  /** Bounding box dimensions of template.cells */
  rows: number;
  cols: number;
  /** True when template.cells forms an axis-aligned rectangle */
  isRectangle: boolean;
  /** Number of matching panes currently placed on the board */
  placedCount: number;
  /** Target count from rule.quotas for shape_quota (null for all other rules to avoid quantity leakage) */
  requiredCount: number | null;
  /** True only for shape_quota when requiredCount > 0 && placedCount >= requiredCount */
  completed: boolean;
  /** Whether rotation + reflection is allowed for this shape */
  allowFlip: boolean;
  /** True for one_shape candidates incompatible with already-placed valid panes */
  dimmed: boolean;
}

const EMPTY_WALL_SET: ReadonlySet<string> = new Set();
const MAX_DFS_NODES = 1200;
const MAX_DFS_NODES_AFTER_FOUND = 350;
const HT_SIZE = 4096;
const HT_MASK = HT_SIZE - 1;
const HT_USED = new Uint8Array(HT_SIZE);
const HT_HI = new Int32Array(HT_SIZE);
const HT_LO = new Int32Array(HT_SIZE);

const HT_RES_SIZE = 2048;
const HT_RES_MASK = HT_RES_SIZE - 1;
const HT_RES_USED = new Uint8Array(HT_RES_SIZE);
const HT_RES_HI = new Int32Array(HT_RES_SIZE);
const HT_RES_LO = new Int32Array(HT_RES_SIZE);

const SCRATCH_CAP = 256;
const SCRATCH_OCCUPIED = new Uint8Array(SCRATCH_CAP);
const SCRATCH_OPEN_DIRS = new Uint8Array(SCRATCH_CAP);
const SCRATCH_CELL_R = new Uint8Array(SCRATCH_CAP);
const SCRATCH_CELL_C = new Uint8Array(SCRATCH_CAP);
const SCRATCH_CAND_MASK = new Uint8Array(SCRATCH_CAP);
const SCRATCH_FRONTIER_STAMPS = new Int32Array(SCRATCH_CAP);
const SCRATCH_CURRENT_INDICES = new Int32Array(SCRATCH_CAP);
const SCRATCH_FRONTIER_IDX = new Int32Array(4096);
const SCRATCH_FRONTIER_SCORE = new Int32Array(4096);
const SCRATCH_CLUE_GRID: (Clue | null)[] = new Array(SCRATCH_CAP).fill(null);

interface SolutionSuggestionSkeleton {
  id: string;
  canonicalKey: string;
  template: ShapeTemplate;
  cellCount: number;
  rows: number;
  cols: number;
  isRectangle: boolean;
}

interface CachedSuggestionEntry {
  solRef: Coord[][];
  solLen: number;
  rows: number;
  cols: number;
  wallsLen: number;
  cluesLen: number;
  ruleType: RuleCategory;
  pieceSize: number | undefined;
  rectOnly: boolean | undefined;
  skeletons: SolutionSuggestionSkeleton[];
}

const SOLUTION_ORIENTATIONS_CACHE = new WeakMap<
  Coord[][],
  {
    len: number;
    bySize: Map<number, Coord[][][]>;
    starSizes?: number[];
    sunMoonSizes?: number[];
    allSizes?: number[];
  }
>();

const SOLUTION_SUGGESTION_CACHE = new WeakMap<PuzzleDef, CachedSuggestionEntry>();

const DIR_UP = 1;
const DIR_DOWN = 2;
const DIR_LEFT = 4;
const DIR_RIGHT = 8;

const DR = [-1, 1, 0, 0];
const DC = [0, 0, -1, 1];
const DIR_MASKS = [DIR_UP, DIR_DOWN, DIR_LEFT, DIR_RIGHT];

const ZOBRIST_HI: Int32Array = new Int32Array(256);
const ZOBRIST_LO: Int32Array = new Int32Array(256);
(() => {
  let seed = 0x9e3779b9;
  const nextU32 = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  for (let i = 0; i < 256; i++) {
    ZOBRIST_HI[i] = nextU32() | 0;
    ZOBRIST_LO[i] = nextU32() | 0;
  }
})();

interface PrecomputedShapeTemplate {
  template: ShapeTemplate;
  canonicalKey: string;
  isRect: boolean;
  orientations: Coord[][];
}

const TEMPLATE_BY_CANONICAL_KEY: Map<string, ShapeTemplate> = new Map();
const PRECOMPUTED_SHAPE_TEMPLATES: PrecomputedShapeTemplate[] = (() => {
  const list: PrecomputedShapeTemplate[] = [];
  for (const tpl of Object.values(SHAPE_TEMPLATES)) {
    const key = canonicalShapeKey(tpl.cells, true);
    if (!TEMPLATE_BY_CANONICAL_KEY.has(key)) {
      const normalized: ShapeTemplate = {
        id: tpl.id,
        labelVi: tpl.labelVi,
        labelEn: tpl.labelEn,
        cells: normalizeCoords(tpl.cells)
      };
      TEMPLATE_BY_CANONICAL_KEY.set(key, normalized);
      list.push({
        template: normalized,
        canonicalKey: key,
        isRect: isAxisAlignedRectangle(normalized.cells, EMPTY_WALL_SET),
        orientations: getShapeOrientations(normalized.cells, true)
      });
    }
  }
  return list;
})();

function getBoundingBox(cells: Coord[]): { rows: number; cols: number } {
  if (cells.length === 0) return { rows: 0, cols: 0 };
  let maxR = 0;
  let maxC = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c > maxC) maxC = cell.c;
  }
  return { rows: maxR + 1, cols: maxC + 1 };
}

function getBounds(cells: Coord[]): { minR: number; maxR: number; minC: number; maxC: number } {
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell.r < minR) minR = cell.r;
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c < minC) minC = cell.c;
    if (cell.c > maxC) maxC = cell.c;
  }
  return { minR, maxR, minC, maxC };
}

function makeNormalizedTemplate(raw: ShapeTemplate): ShapeTemplate {
  return {
    id: raw.id,
    labelVi: raw.labelVi,
    labelEn: raw.labelEn,
    cells: normalizeCoords(raw.cells)
  };
}

function countValidPanesByCanonicalKey(
  placedPanes: Pane[],
  evalResult: BoardEvaluation,
  allowFlip: boolean
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pane of placedPanes) {
    if (evalResult.paneStatuses[pane.id]?.valid !== true) continue;
    const key = canonicalShapeKey(pane.cells, allowFlip);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function buildCompactRectCells(rows: number, cols: number): Coord[] {
  const cells: Coord[] = new Array(rows * cols);
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells[k++] = { r, c };
    }
  }
  return cells;
}

function pickCompactOrientation(cells: Coord[]): Coord[] {
  const orients = getShapeOrientations(cells, true);
  if (orients.length === 0) return normalizeCoords(cells);
  let best = orients[0];
  let bestBox = getBoundingBox(best);
  for (let i = 1; i < orients.length; i++) {
    const cur = orients[i];
    const box = getBoundingBox(cur);
    const curCompact = box.rows <= box.cols ? 0 : 1;
    const bestCompact = bestBox.rows <= bestBox.cols ? 0 : 1;
    if (
      curCompact < bestCompact ||
      (curCompact === bestCompact &&
        (box.rows < bestBox.rows || (box.rows === bestBox.rows && box.cols < bestBox.cols)))
    ) {
      best = cur;
      bestBox = box;
    }
  }
  return best;
}

function makeSuggestedItemFromTemplate(
  id: string,
  rawTemplate: ShapeTemplate,
  allowFlip: boolean,
  placedCounts: Map<string, number>,
  requiredCount: number | null,
  dimmed = false
): SuggestedShapeItem {
  const template = makeNormalizedTemplate(rawTemplate);
  const canonicalKey = canonicalShapeKey(template.cells, allowFlip);
  const { rows, cols } = getBoundingBox(template.cells);
  const placedCount = placedCounts.get(canonicalKey) ?? 0;
  const completed = requiredCount !== null && requiredCount > 0 && placedCount >= requiredCount;
  return {
    id,
    canonicalKey,
    template,
    cellCount: template.cells.length,
    rows,
    cols,
    isRectangle: isAxisAlignedRectangle(template.cells, EMPTY_WALL_SET),
    placedCount,
    requiredCount,
    completed,
    allowFlip,
    dimmed
  };
}

export function shouldShowShapeSuggestionTray(puzzle: PuzzleDef, playMode?: PlayMode): boolean {
  const type = puzzle.rule.type;
  if (
    type === 'shape_fixed' ||
    type === 'one_shape' ||
    type === 'shape_palette' ||
    type === 'shape_quota'
  ) {
    return false;
  }
  if (playMode === 'endless' || playMode === 'quick_play') {
    return true;
  }
  return getPuzzleDrawMode(puzzle) === 'freeform';
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function makeSolutionSkeleton(
  key: string,
  sampleCells: Coord[],
  isRect: boolean
): SolutionSuggestionSkeleton {
  let template: ShapeTemplate;
  if (isRect) {
    const { minR, maxR, minC, maxC } = getBounds(sampleCells);
    const h = maxR - minR + 1;
    const w = maxC - minC + 1;
    const r = Math.min(h, w);
    const c = Math.max(h, w);
    template = {
      id: key,
      labelVi: `${r}×${c}`,
      labelEn: `${r}×${c}`,
      cells: buildCompactRectCells(r, c)
    };
  } else {
    const known = TEMPLATE_BY_CANONICAL_KEY.get(key);
    if (known) {
      template = {
        id: known.id,
        labelVi: known.labelVi,
        labelEn: known.labelEn,
        cells: known.cells.map((pt) => ({ r: pt.r, c: pt.c }))
      };
    } else {
      const compact = pickCompactOrientation(sampleCells);
      template = {
        id: key,
        labelVi: `${compact.length} ô`,
        labelEn: `${compact.length} cells`,
        cells: compact
      };
    }
  }

  const { rows, cols } = getBoundingBox(template.cells);
  return {
    id: key,
    canonicalKey: key,
    template,
    cellCount: template.cells.length,
    rows,
    cols,
    isRectangle: isRect
  };
}

function hasAnyValidEmptyBoardPlacement(
  puzzle: PuzzleDef,
  boards: BoardBitmasks,
  cells: Coord[],
  candMask: Uint8Array,
  precomputedOrientations?: Coord[][]
): boolean {
  const len = cells.length;
  if (len === 0 || boards.rows <= 0 || boards.cols <= 0) return false;
  const orientations = precomputedOrientations ?? getShapeOrientations(cells, true);
  if (orientations.length === 0) return false;

  const ruleType = puzzle.rule.type;
  const indices = len <= SCRATCH_CAP ? SCRATCH_CURRENT_INDICES : new Int32Array(len);

  for (let o = 0; o < orientations.length; o++) {
    const orient = orientations[o];
    const { rows: oRows, cols: oCols } = getBoundingBox(orient);
    if (oRows > boards.rows || oCols > boards.cols) continue;

    for (let dr = 0; dr <= boards.rows - oRows; dr++) {
      for (let dc = 0; dc <= boards.cols - oCols; dc++) {
        for (let i = 0; i < len; i++) {
          indices[i] = (dr + orient[i].r) * boards.cols + (dc + orient[i].c);
        }

        if (boards.hasWalls) {
          for (let i = 0; i < len; i++) candMask[indices[i]] = 1;
          const wallFree = hasNoInternalWallMask(
            indices,
            len,
            candMask,
            boards.openDirs,
            boards.cellR,
            boards.cellC,
            boards.cols,
            boards.rows
          );
          for (let i = 0; i < len; i++) candMask[indices[i]] = 0;
          if (!wallFree) continue;
        }

        let totalClues = 0;
        let numCount = 0;
        let numValue = -1;
        let stars = 0;
        let suns = 0;
        let moons = 0;

        for (let i = 0; i < len; i++) {
          const cl = boards.clueGrid[indices[i]];
          if (cl === null) continue;
          totalClues += 1;
          switch (cl.kind) {
            case 'number':
              numCount += 1;
              numValue = cl.value;
              break;
            case 'star':
              stars += 1;
              break;
            case 'sun':
              suns += 1;
              break;
            case 'moon':
              moons += 1;
              break;
          }
        }

        if (
          isCluesCompatibleCounts(
            ruleType,
            len,
            totalClues,
            numCount,
            numValue,
            stars,
            suns,
            moons
          )
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

export function extractSuggestedShapes(
  puzzle: PuzzleDef,
  placedPanes: Pane[]
): SuggestedShapeItem[] {
  const hasPlaced = placedPanes.length > 0;
  const evalResult = hasPlaced ? evaluateBoard(puzzle, placedPanes) : null;
  const rule = puzzle.rule;

  switch (rule.type) {
    case 'shape_fixed': {
      const placedCounts = evalResult
        ? countValidPanesByCanonicalKey(placedPanes, evalResult, rule.allowFlip)
        : new Map<string, number>();
      return [
        makeSuggestedItemFromTemplate(
          rule.template.id,
          rule.template,
          rule.allowFlip,
          placedCounts,
          null
        )
      ];
    }

    case 'one_shape': {
      const placedCounts = evalResult
        ? countValidPanesByCanonicalKey(placedPanes, evalResult, rule.allowFlip)
        : new Map<string, number>();
      const activeSet = evalResult ? new Set(evalResult.activeCandidateIds ?? []) : null;
      return rule.candidates.map((cand) => {
        const dimmed = activeSet !== null && !activeSet.has(cand.id);
        return makeSuggestedItemFromTemplate(
          cand.id,
          cand,
          rule.allowFlip,
          placedCounts,
          null,
          dimmed
        );
      });
    }

    case 'shape_palette': {
      const placedCounts = evalResult
        ? countValidPanesByCanonicalKey(placedPanes, evalResult, rule.allowFlip)
        : new Map<string, number>();
      return rule.candidates.map((cand) =>
        makeSuggestedItemFromTemplate(
          cand.id,
          cand,
          rule.allowFlip,
          placedCounts,
          null
        )
      );
    }

    case 'shape_quota': {
      return rule.quotas.map((q) => {
        const template = makeNormalizedTemplate(q.template);
        const canonicalKey = canonicalShapeKey(template.cells, rule.allowFlip);
        const { rows, cols } = getBoundingBox(template.cells);
        const placedCount = evalResult?.quotaCounts?.[q.template.id]?.placed ?? 0;
        const requiredCount = q.count;
        const completed = requiredCount > 0 && placedCount >= requiredCount;
        return {
          id: q.template.id,
          canonicalKey,
          template,
          cellCount: template.cells.length,
          rows,
          cols,
          isRectangle: isAxisAlignedRectangle(template.cells, EMPTY_WALL_SET),
          placedCount,
          requiredCount,
          completed,
          allowFlip: rule.allowFlip,
          dimmed: false
        };
      });
    }

    case 'number_rect':
    case 'freeform_mix':
    case 'star':
    case 'sun_moon': {
      const allowFlip = true;
      const placedCounts = evalResult
        ? countValidPanesByCanonicalKey(placedPanes, evalResult, allowFlip)
        : null;

      if (puzzle.solution.length > 0) {
        const pieceSize = 'pieceSize' in rule ? rule.pieceSize : undefined;
        const rectOnly = 'rectOnly' in rule ? rule.rectOnly : undefined;
        let cached = SOLUTION_SUGGESTION_CACHE.get(puzzle);
        if (
          !cached ||
          cached.solRef !== puzzle.solution ||
          cached.solLen !== puzzle.solution.length ||
          cached.rows !== puzzle.rows ||
          cached.cols !== puzzle.cols ||
          cached.wallsLen !== puzzle.walls.length ||
          cached.cluesLen !== puzzle.clues.length ||
          cached.ruleType !== rule.type ||
          cached.pieceSize !== pieceSize ||
          cached.rectOnly !== rectOnly
        ) {
          const solutionKeys = new Set<string>();
          const sizeSet = new Set<number>();
          const realSkeletons: SolutionSuggestionSkeleton[] = [];

          for (let i = 0; i < puzzle.solution.length; i++) {
            const group = puzzle.solution[i];
            if (group.length === 0) continue;
            sizeSet.add(group.length);
            const key = canonicalShapeKey(group, allowFlip);
            if (!solutionKeys.has(key)) {
              solutionKeys.add(key);
              const isRect = isAxisAlignedRectangle(group, EMPTY_WALL_SET);
              realSkeletons.push(makeSolutionSkeleton(key, group, isRect));
            }
          }

          const sortedSizes = Array.from(sizeSet).sort((a, b) => a - b);
          const isRectRule =
            rule.type === 'number_rect' ||
            ((rule.type === 'star' || rule.type === 'sun_moon') && rule.rectOnly === true);
          const hasPieceSize =
            (rule.type === 'star' || rule.type === 'sun_moon') && pieceSize !== undefined;

          interface DecoyCandidate {
            canonicalKey: string;
            cellCount: number;
            cells: Coord[];
            isRect: boolean;
            orientations?: Coord[][];
          }

          const seenCandidateKeys = new Set<string>(solutionKeys);
          const candidatePool: DecoyCandidate[] = [];

          for (let si = 0; si < sortedSizes.length; si++) {
            const area = sortedSizes[si];
            if (hasPieceSize && area !== pieceSize) continue;
            if (area <= 0 || area > puzzle.rows * puzzle.cols) continue;

            for (let r = 1; r * r <= area; r++) {
              if (area % r !== 0) continue;
              const c = area / r;
              if (
                (r <= puzzle.rows && c <= puzzle.cols) ||
                (c <= puzzle.rows && r <= puzzle.cols)
              ) {
                const rectCells = buildCompactRectCells(r, c);
                const key = canonicalShapeKey(rectCells, allowFlip);
                if (!seenCandidateKeys.has(key)) {
                  seenCandidateKeys.add(key);
                  candidatePool.push({
                    canonicalKey: key,
                    cellCount: area,
                    cells: rectCells,
                    isRect: true
                  });
                }
              }
            }

            if (!isRectRule) {
              for (let ti = 0; ti < PRECOMPUTED_SHAPE_TEMPLATES.length; ti++) {
                const entry = PRECOMPUTED_SHAPE_TEMPLATES[ti];
                if (entry.template.cells.length !== area) continue;
                if (seenCandidateKeys.has(entry.canonicalKey)) continue;
                seenCandidateKeys.add(entry.canonicalKey);
                candidatePool.push({
                  canonicalKey: entry.canonicalKey,
                  cellCount: area,
                  cells: entry.template.cells,
                  isRect: entry.isRect,
                  orientations: entry.orientations
                });
              }
            }
          }

          const eligibleDecoys: DecoyCandidate[] = [];
          if (candidatePool.length > 0 && puzzle.rows > 0 && puzzle.cols > 0) {
            const boards = buildBoardBitmasks(puzzle, []);
            const candMask =
              boards.total <= SCRATCH_CAP ? SCRATCH_CAND_MASK : new Uint8Array(boards.total);
            if (boards.total <= SCRATCH_CAP) candMask.fill(0, 0, boards.total);

            for (let i = 0; i < candidatePool.length; i++) {
              const cand = candidatePool[i];
              if (
                hasAnyValidEmptyBoardPlacement(
                  puzzle,
                  boards,
                  cand.cells,
                  candMask,
                  cand.orientations
                )
              ) {
                eligibleDecoys.push(cand);
              }
            }
          }

          eligibleDecoys.sort(compareSuggestedItems);

          let selectedDecoys: DecoyCandidate[] = [];
          if (eligibleDecoys.length === 1) {
            selectedDecoys = [eligibleDecoys[0]];
          } else if (eligibleDecoys.length >= 2) {
            const h = fnv1a32(`${puzzle.id}|${puzzle.rows}x${puzzle.cols}|${rule.type}`);
            const decoyTarget = 1 + (h & 1);
            const start = (h >>> 1) % eligibleDecoys.length;
            selectedDecoys = new Array(decoyTarget);
            for (let k = 0; k < decoyTarget; k++) {
              selectedDecoys[k] = eligibleDecoys[(start + k) % eligibleDecoys.length];
            }
          }

          const skeletons = realSkeletons.slice();
          for (let i = 0; i < selectedDecoys.length; i++) {
            const d = selectedDecoys[i];
            skeletons.push(makeSolutionSkeleton(d.canonicalKey, d.cells, d.isRect));
          }
          skeletons.sort(compareSuggestedItems);

          cached = {
            solRef: puzzle.solution,
            solLen: puzzle.solution.length,
            rows: puzzle.rows,
            cols: puzzle.cols,
            wallsLen: puzzle.walls.length,
            cluesLen: puzzle.clues.length,
            ruleType: rule.type,
            pieceSize,
            rectOnly,
            skeletons
          };
          SOLUTION_SUGGESTION_CACHE.set(puzzle, cached);
        }

        const items: SuggestedShapeItem[] = new Array(cached.skeletons.length);
        for (let i = 0; i < cached.skeletons.length; i++) {
          const sk = cached.skeletons[i];
          const placedCount = placedCounts ? (placedCounts.get(sk.canonicalKey) ?? 0) : 0;
          items[i] = {
            id: sk.id,
            canonicalKey: sk.canonicalKey,
            template: sk.template,
            cellCount: sk.cellCount,
            rows: sk.rows,
            cols: sk.cols,
            isRectangle: sk.isRectangle,
            placedCount,
            requiredCount: null,
            completed: false,
            allowFlip,
            dimmed: false
          };
        }
        return items;
      }

      // Fallback when puzzle.solution is empty: derive rectangles for number_rect
      if (rule.type === 'number_rect') {
        const distinctAreas = new Set<number>();
        for (const clue of puzzle.clues) {
          if (clue.kind === 'number' && clue.value >= 1) {
            distinctAreas.add(clue.value);
          }
        }
        const seenKeys = new Set<string>();
        const items: SuggestedShapeItem[] = [];
        for (const area of distinctAreas) {
          for (let r = 1; r * r <= area; r++) {
            if (area % r !== 0) continue;
            const c = area / r;
            const fitsDirect = r <= puzzle.rows && c <= puzzle.cols;
            const fitsRotated = c <= puzzle.rows && r <= puzzle.cols;
            if (!fitsDirect && !fitsRotated) continue;
            const rectCells = buildCompactRectCells(r, c);
            const key = canonicalShapeKey(rectCells, allowFlip);
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            const placedCount = placedCounts ? (placedCounts.get(key) ?? 0) : 0;
            items.push({
              id: key,
              canonicalKey: key,
              template: {
                id: key,
                labelVi: `${r}×${c}`,
                labelEn: `${r}×${c}`,
                cells: rectCells
              },
              cellCount: area,
              rows: r,
              cols: c,
              isRectangle: true,
              placedCount,
              requiredCount: null,
              completed: false,
              allowFlip,
              dimmed: false
            });
          }
        }
        items.sort(compareSuggestedItems);
        return items;
      }

      return [];
    }
  }
}

function compareSuggestedItems(
  a: Pick<SuggestedShapeItem, 'cellCount' | 'canonicalKey'>,
  b: Pick<SuggestedShapeItem, 'cellCount' | 'canonicalKey'>
): number {
  if (a.cellCount !== b.cellCount) return a.cellCount - b.cellCount;
  return a.canonicalKey < b.canonicalKey ? -1 : a.canonicalKey > b.canonicalKey ? 1 : 0;
}

interface BoardBitmasks {
  rows: number;
  cols: number;
  total: number;
  hasWalls: boolean;
  occupied: Uint8Array;
  openDirs: Uint8Array;
  cellR: Uint8Array;
  cellC: Uint8Array;
  clueGrid: (Clue | null)[];
}

function buildBoardBitmasks(puzzle: PuzzleDef, placedPanes: Pane[]): BoardBitmasks {
  const rows = puzzle.rows;
  const cols = puzzle.cols;
  const total = rows * cols;
  const useScratch = total <= SCRATCH_CAP;

  const occupied = useScratch ? SCRATCH_OCCUPIED : new Uint8Array(total);
  if (useScratch) occupied.fill(0, 0, total);
  for (let p = 0; p < placedPanes.length; p++) {
    const cells = placedPanes[p].cells;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.r >= 0 && cell.r < rows && cell.c >= 0 && cell.c < cols) {
        occupied[cell.r * cols + cell.c] = 1;
      }
    }
  }

  const hasWalls = puzzle.walls.length > 0;
  const openDirs = useScratch ? SCRATCH_OPEN_DIRS : new Uint8Array(total);
  const cellR = useScratch ? SCRATCH_CELL_R : new Uint8Array(total);
  const cellC = useScratch ? SCRATCH_CELL_C : new Uint8Array(total);

  for (let r = 0; r < rows; r++) {
    const rowBase = r * cols;
    const upBit = r > 0 ? DIR_UP : 0;
    const downBit = r + 1 < rows ? DIR_DOWN : 0;
    for (let c = 0; c < cols; c++) {
      const idx = rowBase + c;
      cellR[idx] = r;
      cellC[idx] = c;
      let mask = upBit | downBit;
      if (c > 0) mask |= DIR_LEFT;
      if (c + 1 < cols) mask |= DIR_RIGHT;
      openDirs[idx] = mask;
    }
  }

  if (hasWalls) {
    for (let i = 0; i < puzzle.walls.length; i++) {
      const w = puzzle.walls[i];
      const comma = w.indexOf(',');
      if (comma < 3) continue;
      const r = Number(w.slice(2, comma));
      const c = Number(w.slice(comma + 1));
      if (Number.isNaN(r) || Number.isNaN(c)) continue;
      if (w.charCodeAt(0) === 104) {
        // 'h:r,c' between (r, c) and (r + 1, c)
        if (r >= 0 && r + 1 < rows && c >= 0 && c < cols) {
          openDirs[r * cols + c] &= ~DIR_DOWN;
          openDirs[(r + 1) * cols + c] &= ~DIR_UP;
        }
      } else if (w.charCodeAt(0) === 118) {
        // 'v:r,c' between (r, c) and (r, c + 1)
        if (r >= 0 && r < rows && c >= 0 && c + 1 < cols) {
          openDirs[r * cols + c] &= ~DIR_RIGHT;
          openDirs[r * cols + c + 1] &= ~DIR_LEFT;
        }
      }
    }
  }

  let clueGrid: (Clue | null)[];
  if (useScratch) {
    clueGrid = SCRATCH_CLUE_GRID;
    clueGrid.fill(null, 0, total);
  } else {
    clueGrid = new Array(total).fill(null);
  }
  for (let i = 0; i < puzzle.clues.length; i++) {
    const clue = puzzle.clues[i];
    if (clue.r >= 0 && clue.r < rows && clue.c >= 0 && clue.c < cols) {
      clueGrid[clue.r * cols + clue.c] = clue;
    }
  }

  return { rows, cols, total, hasWalls, occupied, openDirs, cellR, cellC, clueGrid };
}

function hasNoInternalWallMask(
  indices: Int32Array | number[],
  len: number,
  candMask: Uint8Array,
  openDirs: Uint8Array,
  cellR: Uint8Array,
  cellC: Uint8Array,
  cols: number,
  rows: number
): boolean {
  for (let i = 0; i < len; i++) {
    const idx = indices[i];
    const r = cellR[idx];
    const c = cellC[idx];
    const dirs = openDirs[idx];
    if (c + 1 < cols && candMask[idx + 1] === 1 && (dirs & DIR_RIGHT) === 0) {
      return false;
    }
    if (r + 1 < rows && candMask[idx + cols] === 1 && (dirs & DIR_DOWN) === 0) {
      return false;
    }
  }
  return true;
}

function isCluesCompatibleCounts(
  ruleType: RuleCategory,
  cellCount: number,
  totalClues: number,
  numCount: number,
  numValue: number,
  stars: number,
  suns: number,
  moons: number
): boolean {
  switch (ruleType) {
    case 'number_rect':
      return numCount === 1 && numValue === cellCount;

    case 'star':
      return stars === 1 && (numCount === 0 || (numCount === 1 && numValue === cellCount));

    case 'sun_moon':
      return suns === 1 && moons === 1 && (numCount === 0 || (numCount === 1 && numValue === cellCount));

    case 'freeform_mix':
      if (totalClues === 0) return false;
      if (stars > 1) return false;
      if (stars === 1 && (suns > 0 || moons > 0)) return false;
      if ((suns > 0 || moons > 0) && (suns !== 1 || moons !== 1)) return false;
      if (numCount > 1) return false;
      if (numCount === 1 && numValue !== cellCount) return false;
      return true;

    case 'shape_fixed':
    case 'one_shape':
    case 'shape_palette':
    case 'shape_quota':
      return numCount === 0 || (numCount === 1 && numValue === cellCount);
  }
}

interface CandidateEntry {
  cells: Coord[];
  minR: number;
  minC: number;
  boundingArea: number;
}

function tryInsertResultHash(hi: number, lo: number): boolean {
  let slot = ((Math.imul(hi, 31) ^ lo) >>> 0) & HT_RES_MASK;
  let probes = 0;
  while (HT_RES_USED[slot] === 1) {
    if (HT_RES_HI[slot] === hi && HT_RES_LO[slot] === lo) {
      return false;
    }
    slot = (slot + 1) & HT_RES_MASK;
    if (++probes >= HT_RES_SIZE) return true;
  }
  HT_RES_USED[slot] = 1;
  HT_RES_HI[slot] = hi;
  HT_RES_LO[slot] = lo;
  return true;
}

function compareCoordArrays(a: Coord[], b: Coord[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i].r !== b[i].r) return a[i].r - b[i].r;
    if (a[i].c !== b[i].c) return a[i].c - b[i].c;
  }
  return a.length - b.length;
}

function tryBuildCandidateFromIndices(
  ruleType: RuleCategory,
  boards: BoardBitmasks,
  indices: Int32Array | number[],
  len: number,
  candMask: Uint8Array,
  checkWalls: boolean,
  alreadySortedRowMajor = false
): CandidateEntry | null {
  if (
    checkWalls &&
    boards.hasWalls &&
    !hasNoInternalWallMask(
      indices,
      len,
      candMask,
      boards.openDirs,
      boards.cellR,
      boards.cellC,
      boards.cols,
      boards.rows
    )
  ) {
    return null;
  }

  let totalClues = 0;
  let numCount = 0;
  let numValue = -1;
  let stars = 0;
  let suns = 0;
  let moons = 0;

  for (let i = 0; i < len; i++) {
    const cl = boards.clueGrid[indices[i]];
    if (cl === null) continue;
    totalClues += 1;
    switch (cl.kind) {
      case 'number':
        numCount += 1;
        numValue = cl.value;
        break;
      case 'star':
        stars += 1;
        break;
      case 'sun':
        suns += 1;
        break;
      case 'moon':
        moons += 1;
        break;
    }
  }

  if (!isCluesCompatibleCounts(ruleType, len, totalClues, numCount, numValue, stars, suns, moons)) {
    return null;
  }

  let hi = 0;
  let lo = 0;
  for (let i = 0; i < len; i++) {
    const idx = indices[i];
    if (idx < ZOBRIST_HI.length) {
      hi ^= ZOBRIST_HI[idx];
      lo ^= ZOBRIST_LO[idx];
    } else {
      const z = zobristHash(idx);
      hi ^= z.hi;
      lo ^= z.lo;
    }
  }

  if (!tryInsertResultHash(hi, lo)) {
    return null;
  }

  const coords: Coord[] = new Array(len);
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;

  for (let i = 0; i < len; i++) {
    const idx = indices[i];
    const r = boards.cellR[idx];
    const c = boards.cellC[idx];
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
    coords[i] = { r, c };
  }

  if (!alreadySortedRowMajor) {
    coords.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
  }

  return {
    cells: coords,
    minR,
    minC,
    boundingArea: (maxR - minR + 1) * (maxC - minC + 1)
  };
}

function getAllowedTemplateKeysForRule(
  puzzle: PuzzleDef,
  placedPanes: Pane[]
): Set<string> | null {
  const rule = puzzle.rule;
  switch (rule.type) {
    case 'shape_fixed':
      return new Set([canonicalShapeKey(rule.template.cells, rule.allowFlip)]);

    case 'one_shape': {
      const activeIds =
        placedPanes.length === 0
          ? null
          : new Set(evaluateBoard(puzzle, placedPanes).activeCandidateIds ?? []);
      const keys = new Set<string>();
      for (const cand of rule.candidates) {
        if (activeIds === null || activeIds.has(cand.id)) {
          keys.add(canonicalShapeKey(cand.cells, rule.allowFlip));
        }
      }
      return keys;
    }

    case 'shape_palette': {
      const keys = new Set<string>();
      for (const cand of rule.candidates) {
        keys.add(canonicalShapeKey(cand.cells, rule.allowFlip));
      }
      return keys;
    }

    case 'shape_quota': {
      const keys = new Set<string>();
      for (const q of rule.quotas) {
        keys.add(canonicalShapeKey(q.template.cells, rule.allowFlip));
      }
      return keys;
    }

    default:
      return null;
  }
}

export function findCandidatePlacementsForShape(
  puzzle: PuzzleDef,
  placedPanes: Pane[],
  shapeCells: Coord[],
  allowFlip = true,
  maxCandidates = 24
): Coord[][] {
  if (
    shapeCells.length === 0 ||
    maxCandidates <= 0 ||
    puzzle.rows <= 0 ||
    puzzle.cols <= 0 ||
    !isConnectedRespectingWalls(shapeCells, EMPTY_WALL_SET)
  ) {
    return [];
  }

  const limit = Math.max(1, Math.floor(maxCandidates));
  const rule = puzzle.rule;

  if (rule.type === 'number_rect') {
    if (!isAxisAlignedRectangle(shapeCells, EMPTY_WALL_SET)) {
      return [];
    }
  } else if (rule.type === 'star' || rule.type === 'sun_moon') {
    if (rule.rectOnly && !isAxisAlignedRectangle(shapeCells, EMPTY_WALL_SET)) {
      return [];
    }
    if (rule.pieceSize !== undefined && shapeCells.length !== rule.pieceSize) {
      return [];
    }
  }

  const allowedTemplateKeys = getAllowedTemplateKeysForRule(puzzle, placedPanes);
  if (allowedTemplateKeys !== null) {
    if (allowedTemplateKeys.size === 0) return [];
    const ruleAllowFlip = 'allowFlip' in rule ? rule.allowFlip : allowFlip;
    const shapeKey = canonicalShapeKey(shapeCells, ruleAllowFlip);
    if (!allowedTemplateKeys.has(shapeKey)) {
      return [];
    }
  }

  const orientations = getShapeOrientations(shapeCells, allowFlip).filter((orient) => {
    if (allowedTemplateKeys === null) return true;
    const ruleAllowFlip = 'allowFlip' in rule ? rule.allowFlip : allowFlip;
    return allowedTemplateKeys.has(canonicalShapeKey(orient, ruleAllowFlip));
  });

  if (orientations.length === 0) return [];

  const boards = buildBoardBitmasks(puzzle, placedPanes);
  const candMask = boards.total <= SCRATCH_CAP ? SCRATCH_CAND_MASK : new Uint8Array(boards.total);
  if (boards.total <= SCRATCH_CAP) candMask.fill(0, 0, boards.total);
  HT_RES_USED.fill(0);
  const results: CandidateEntry[] = [];
  const len = shapeCells.length;
  const indices = len <= SCRATCH_CAP ? SCRATCH_CURRENT_INDICES : new Int32Array(len);

  for (let o = 0; o < orientations.length; o++) {
    const orient = orientations[o];
    const { rows: oRows, cols: oCols } = getBoundingBox(orient);
    if (oRows > boards.rows || oCols > boards.cols) continue;

    for (let dr = 0; dr <= boards.rows - oRows; dr++) {
      for (let dc = 0; dc <= boards.cols - oCols; dc++) {
        let blocked = false;
        for (let i = 0; i < len; i++) {
          const idx = (dr + orient[i].r) * boards.cols + (dc + orient[i].c);
          if (boards.occupied[idx] === 1) {
            blocked = true;
            break;
          }
          indices[i] = idx;
        }
        if (blocked) continue;

        if (boards.hasWalls) {
          for (let i = 0; i < len; i++) candMask[indices[i]] = 1;
        }

        const entry = tryBuildCandidateFromIndices(
          rule.type,
          boards,
          indices,
          len,
          candMask,
          true,
          true
        );

        if (boards.hasWalls) {
          for (let i = 0; i < len; i++) candMask[indices[i]] = 0;
        }

        if (entry) {
          results.push(entry);
        }
      }
    }
  }

  results.sort((a, b) => {
    if (a.minR !== b.minR) return a.minR - b.minR;
    if (a.minC !== b.minC) return a.minC - b.minC;
    return compareCoordArrays(a.cells, b.cells);
  });

  return results.slice(0, limit).map((e) => e.cells);
}

function getDistinctSolutionSizes(
  puzzle: PuzzleDef,
  filterFn?: (group: Coord[]) => boolean
): number[] {
  const sizes = new Set<number>();
  for (let i = 0; i < puzzle.solution.length; i++) {
    const group = puzzle.solution[i];
    if (group.length === 0) continue;
    if (!filterFn || filterFn(group)) {
      sizes.add(group.length);
    }
  }
  return Array.from(sizes).sort((a, b) => a - b);
}

function getSolutionCacheEntry(puzzle: PuzzleDef) {
  let cached = SOLUTION_ORIENTATIONS_CACHE.get(puzzle.solution);
  if (!cached || cached.len !== puzzle.solution.length) {
    cached = { len: puzzle.solution.length, bySize: new Map() };
    SOLUTION_ORIENTATIONS_CACHE.set(puzzle.solution, cached);
  }
  return cached;
}

function getSolutionOrientationsForSize(puzzle: PuzzleDef, size: number): Coord[][][] {
  if (puzzle.solution.length === 0) return [];
  const cached = getSolutionCacheEntry(puzzle);
  const hit = cached.bySize.get(size);
  if (hit !== undefined) return hit;

  const seenKeys = new Set<string>();
  const list: Coord[][][] = [];
  for (let i = 0; i < puzzle.solution.length; i++) {
    const group = puzzle.solution[i];
    if (group.length !== size) continue;
    const key = canonicalShapeKey(group, true);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    list.push(getShapeOrientations(group, true));
  }
  cached.bySize.set(size, list);
  return list;
}

export function findCandidatePlacementsForClueCell(
  puzzle: PuzzleDef,
  placedPanes: Pane[],
  clueCell: Coord,
  maxCandidates = 24
): Coord[][] {
  if (
    maxCandidates <= 0 ||
    puzzle.rows <= 0 ||
    puzzle.cols <= 0 ||
    clueCell.r < 0 ||
    clueCell.r >= puzzle.rows ||
    clueCell.c < 0 ||
    clueCell.c >= puzzle.cols
  ) {
    return [];
  }

  const limit = Math.max(1, Math.floor(maxCandidates));
  const boards = buildBoardBitmasks(puzzle, placedPanes);
  const clueIdx = clueCell.r * boards.cols + clueCell.c;

  if (boards.occupied[clueIdx] === 1) {
    return [];
  }

  const startClue = boards.clueGrid[clueIdx];
  if (!startClue) {
    return [];
  }

  const rule = puzzle.rule;
  const candMask = boards.total <= SCRATCH_CAP ? SCRATCH_CAND_MASK : new Uint8Array(boards.total);
  if (boards.total <= SCRATCH_CAP) candMask.fill(0, 0, boards.total);
  HT_RES_USED.fill(0);
  const results: CandidateEntry[] = [];

  const isRectRule =
    rule.type === 'number_rect' ||
    ((rule.type === 'star' || rule.type === 'sun_moon') && rule.rectOnly === true);

  if (isRectRule) {
    let targetAreas: number[];
    if (startClue.kind === 'number') {
      targetAreas = startClue.value >= 1 && startClue.value <= boards.total ? [startClue.value] : [];
    } else if ((rule.type === 'star' || rule.type === 'sun_moon') && rule.pieceSize !== undefined) {
      targetAreas =
        rule.pieceSize >= 1 && rule.pieceSize <= boards.total ? [rule.pieceSize] : [];
    } else if (puzzle.solution.length > 0) {
      const cached = getSolutionCacheEntry(puzzle);
      if (cached.allSizes === undefined) {
        cached.allSizes = getDistinctSolutionSizes(puzzle);
      }
      targetAreas = cached.allSizes.filter((a) => a >= 1 && a <= boards.total);
    } else {
      targetAreas = [];
      const maxDefault = Math.min(12, boards.total);
      for (let a = 2; a <= maxDefault; a++) targetAreas.push(a);
    }

    for (let ai = 0; ai < targetAreas.length; ai++) {
      const area = targetAreas[ai];
      const indices = area <= SCRATCH_CAP ? SCRATCH_CURRENT_INDICES : new Int32Array(area);
      for (let h = 1; h <= area; h++) {
        if (area % h !== 0) continue;
        const w = area / h;
        if (h > boards.rows || w > boards.cols) continue;

        const rStart = Math.max(0, clueCell.r - h + 1);
        const rEnd = Math.min(boards.rows - h, clueCell.r);
        const cStart = Math.max(0, clueCell.c - w + 1);
        const cEnd = Math.min(boards.cols - w, clueCell.c);

        for (let r0 = rStart; r0 <= rEnd; r0++) {
          for (let c0 = cStart; c0 <= cEnd; c0++) {
            let k = 0;
            let blocked = false;
            for (let rr = r0; rr < r0 + h && !blocked; rr++) {
              const rowBase = rr * boards.cols;
              for (let cc = c0; cc < c0 + w; cc++) {
                const idx = rowBase + cc;
                if (boards.occupied[idx] === 1) {
                  blocked = true;
                  break;
                }
                indices[k++] = idx;
              }
            }
            if (blocked) continue;

            if (boards.hasWalls) {
              for (let i = 0; i < area; i++) candMask[indices[i]] = 1;
            }
            const entry = tryBuildCandidateFromIndices(
              rule.type,
              boards,
              indices,
              area,
              candMask,
              true,
              true
            );
            if (boards.hasWalls) {
              for (let i = 0; i < area; i++) candMask[indices[i]] = 0;
            }

            if (entry) {
              results.push(entry);
            }
          }
        }
      }
    }

    sortClueCandidates(results);
    return results.slice(0, limit).map((e) => e.cells);
  }

  // Shape-template rules
  if (
    rule.type === 'shape_fixed' ||
    rule.type === 'one_shape' ||
    rule.type === 'shape_palette' ||
    rule.type === 'shape_quota'
  ) {
    let templates: ShapeTemplate[] = [];
    if (rule.type === 'shape_fixed') {
      templates = [rule.template];
    } else if (rule.type === 'one_shape') {
      const evalResult = evaluateBoard(puzzle, placedPanes);
      const activeIds = new Set(evalResult.activeCandidateIds ?? []);
      templates = rule.candidates.filter((c) => activeIds.has(c.id));
    } else if (rule.type === 'shape_palette') {
      templates = rule.candidates;
    } else {
      templates = rule.quotas.map((q) => q.template);
    }

    const testedKeys = new Set<string>();
    for (const tpl of templates) {
      const k = canonicalShapeKey(tpl.cells, rule.allowFlip);
      if (testedKeys.has(k)) continue;
      testedKeys.add(k);
      tryTemplateAnchoredOnClue(
        rule.type,
        boards,
        tpl.cells,
        rule.allowFlip,
        clueCell,
        limit,
        candMask,
        results
      );
      if (results.length >= limit) break;
    }

    sortClueCandidates(results);
    return results.slice(0, limit).map((e) => e.cells);
  }

  // Freeform rules: freeform_mix, or star / sun_moon with rectOnly !== true
  const isSunMoonClue = startClue.kind === 'sun' || startClue.kind === 'moon';
  const targetSizes = resolveFreeformTargetSizes(puzzle, boards, startClue, isSunMoonClue);
  if (targetSizes.length === 0) {
    return [];
  }

  const maxTargetSize = targetSizes[targetSizes.length - 1];
  const targetSizeSet = new Set(targetSizes);

  // Identify unplaced partner clues if startClue is sun or moon
  const partnerR: number[] = [];
  const partnerC: number[] = [];
  if (isSunMoonClue) {
    const partnerKind = startClue.kind === 'sun' ? 'moon' : 'sun';
    const rawPartners: { r: number; c: number; dist: number }[] = [];
    for (let i = 0; i < puzzle.clues.length; i++) {
      const cl = puzzle.clues[i];
      if (cl.kind !== partnerKind) continue;
      const pIdx = cl.r * boards.cols + cl.c;
      if (boards.occupied[pIdx] === 1) continue;
      const dist = Math.abs(cl.r - clueCell.r) + Math.abs(cl.c - clueCell.c);
      if (dist < maxTargetSize) {
        rawPartners.push({ r: cl.r, c: cl.c, dist });
      }
    }
    if (rawPartners.length === 0) {
      return [];
    }
    rawPartners.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < rawPartners.length; i++) {
      partnerR.push(rawPartners[i].r);
      partnerC.push(rawPartners[i].c);
    }
  }

  // Step 1: Try cached unique solution orientations matching target sizes anchored on clueCell
  for (let si = 0; si < targetSizes.length && results.length < limit; si++) {
    const sz = targetSizes[si];
    if (sz < 2) continue;
    const shapeOrientationsList = getSolutionOrientationsForSize(puzzle, sz);
    for (let i = 0; i < shapeOrientationsList.length && results.length < limit; i++) {
      tryOrientationsAnchoredOnClue(
        rule.type,
        boards,
        shapeOrientationsList[i],
        sz,
        clueCell,
        limit,
        candMask,
        results
      );
    }
  }

  // Handle target size 1 directly if requested
  if (targetSizeSet.has(1)) {
    candMask[clueIdx] = 1;
    const singleIdx = [clueIdx];
    const entry = tryBuildCandidateFromIndices(
      rule.type,
      boards,
      singleIdx,
      1,
      candMask,
      false,
      true
    );
    candMask[clueIdx] = 0;
    if (entry) {
      results.push(entry);
    }
  }

  if (results.length >= limit) {
    sortClueCandidates(results);
    return results.slice(0, limit).map((e) => e.cells);
  }

  // Step 2: Zero-allocation bounded connected-polyomino DFS starting from { clueCell }
  const nonOneSizes = targetSizes.filter((s) => s >= 2);
  if (nonOneSizes.length > 0) {
    const dfsState = { nodesVisited: 0 };
    if (nonOneSizes.length === 1) {
      runPolyominoDfsForSize(
        rule.type,
        boards,
        clueCell,
        clueIdx,
        startClue,
        nonOneSizes[0],
        partnerR,
        partnerC,
        limit,
        dfsState,
        candMask,
        results
      );
    } else {
      const perSizeShare = Math.max(4, Math.ceil(limit / nonOneSizes.length));
      for (let i = 0; i < nonOneSizes.length; i++) {
        const capCheck = results.length > 0 ? MAX_DFS_NODES_AFTER_FOUND : MAX_DFS_NODES;
        if (results.length >= limit || dfsState.nodesVisited >= capCheck) break;
        const cap = Math.min(limit, results.length + perSizeShare);
        runPolyominoDfsForSize(
          rule.type,
          boards,
          clueCell,
          clueIdx,
          startClue,
          nonOneSizes[i],
          partnerR,
          partnerC,
          cap,
          dfsState,
          candMask,
          results
        );
      }
      const capCheck2 = results.length > 0 ? MAX_DFS_NODES_AFTER_FOUND : MAX_DFS_NODES;
      if (results.length < limit && dfsState.nodesVisited < capCheck2) {
        for (let i = 0; i < nonOneSizes.length; i++) {
          const capCheckLoop = results.length > 0 ? MAX_DFS_NODES_AFTER_FOUND : MAX_DFS_NODES;
          if (results.length >= limit || dfsState.nodesVisited >= capCheckLoop) break;
          runPolyominoDfsForSize(
            rule.type,
            boards,
            clueCell,
            clueIdx,
            startClue,
            nonOneSizes[i],
            partnerR,
            partnerC,
            limit,
            dfsState,
            candMask,
            results
          );
        }
      }
    }
  }

  sortClueCandidates(results);
  return results.slice(0, limit).map((e) => e.cells);
}

function resolveFreeformTargetSizes(
  puzzle: PuzzleDef,
  boards: BoardBitmasks,
  startClue: Clue,
  isSunMoonClue: boolean
): number[] {
  const rule = puzzle.rule;

  if (startClue.kind === 'number') {
    return startClue.value >= 1 && startClue.value <= boards.total ? [startClue.value] : [];
  }

  if ((rule.type === 'star' || rule.type === 'sun_moon') && rule.pieceSize !== undefined) {
    const sz = rule.pieceSize;
    if (sz < 1 || sz > boards.total) return [];
    if (isSunMoonClue && sz < 2) return [];
    return [sz];
  }

  if (isSunMoonClue) {
    if (puzzle.solution.length > 0) {
      const cached = getSolutionCacheEntry(puzzle);
      if (cached.sunMoonSizes === undefined) {
        const sunMoonGroupSizes = getDistinctSolutionSizes(puzzle, (group) => {
          for (let i = 0; i < group.length; i++) {
            const cell = group[i];
            if (cell.r < 0 || cell.r >= boards.rows || cell.c < 0 || cell.c >= boards.cols) continue;
            const cl = boards.clueGrid[cell.r * boards.cols + cell.c];
            if (cl && (cl.kind === 'sun' || cl.kind === 'moon')) return true;
          }
          return false;
        }).filter((s) => s >= 2 && s <= boards.total);
        if (sunMoonGroupSizes.length > 0) {
          cached.sunMoonSizes = sunMoonGroupSizes;
        } else {
          if (cached.allSizes === undefined) {
            cached.allSizes = getDistinctSolutionSizes(puzzle);
          }
          cached.sunMoonSizes = cached.allSizes.filter((s) => s >= 2 && s <= boards.total);
        }
      }
      if (cached.sunMoonSizes.length > 0) return cached.sunMoonSizes;
    }
    return [2, 3, 4, 5, 6].filter((s) => s <= boards.total);
  }

  // Star clue (freeform)
  if (puzzle.solution.length > 0) {
    const cached = getSolutionCacheEntry(puzzle);
    if (cached.starSizes === undefined) {
      const starGroupSizes = getDistinctSolutionSizes(puzzle, (group) => {
        for (let i = 0; i < group.length; i++) {
          const cell = group[i];
          if (cell.r < 0 || cell.r >= boards.rows || cell.c < 0 || cell.c >= boards.cols) continue;
          const cl = boards.clueGrid[cell.r * boards.cols + cell.c];
          if (cl && cl.kind === 'star') return true;
        }
        return false;
      }).filter((s) => s >= 1 && s <= boards.total);
      if (starGroupSizes.length > 0) {
        cached.starSizes = starGroupSizes;
      } else {
        if (cached.allSizes === undefined) {
          cached.allSizes = getDistinctSolutionSizes(puzzle);
        }
        cached.starSizes = cached.allSizes.filter((s) => s >= 1 && s <= boards.total);
      }
    }
    if (cached.starSizes.length > 0) return cached.starSizes;
  }

  return [3, 4, 5, 2, 6].filter((s) => s <= boards.total);
}

function tryOrientationsAnchoredOnClue(
  ruleType: RuleCategory,
  boards: BoardBitmasks,
  orientations: Coord[][],
  len: number,
  clueCell: Coord,
  limit: number,
  candMask: Uint8Array,
  results: CandidateEntry[]
): void {
  if (len === 0 || results.length >= limit) return;
  const indices = len <= SCRATCH_CAP ? SCRATCH_CURRENT_INDICES : new Int32Array(len);

  for (let o = 0; o < orientations.length; o++) {
    const orient = orientations[o];
    for (let a = 0; a < len; a++) {
      if (results.length >= limit) return;
      const anchor = orient[a];
      const dr = clueCell.r - anchor.r;
      const dc = clueCell.c - anchor.c;
      let valid = true;
      for (let i = 0; i < len; i++) {
        const r = dr + orient[i].r;
        const c = dc + orient[i].c;
        if (r < 0 || r >= boards.rows || c < 0 || c >= boards.cols) {
          valid = false;
          break;
        }
        const idx = r * boards.cols + c;
        if (boards.occupied[idx] === 1) {
          valid = false;
          break;
        }
        indices[i] = idx;
      }
      if (!valid) continue;

      if (boards.hasWalls) {
        for (let i = 0; i < len; i++) candMask[indices[i]] = 1;
      }
      const entry = tryBuildCandidateFromIndices(
        ruleType,
        boards,
        indices,
        len,
        candMask,
        true,
        true
      );
      if (boards.hasWalls) {
        for (let i = 0; i < len; i++) candMask[indices[i]] = 0;
      }

      if (entry) {
        results.push(entry);
      }
    }
  }
}

function tryTemplateAnchoredOnClue(
  ruleType: RuleCategory,
  boards: BoardBitmasks,
  shapeCells: Coord[],
  allowFlip: boolean,
  clueCell: Coord,
  limit: number,
  candMask: Uint8Array,
  results: CandidateEntry[]
): void {
  const len = shapeCells.length;
  if (len === 0 || results.length >= limit) return;
  const orientations = getShapeOrientations(shapeCells, allowFlip);
  tryOrientationsAnchoredOnClue(
    ruleType,
    boards,
    orientations,
    len,
    clueCell,
    limit,
    candMask,
    results
  );
}

function canExtendWithCluePrimitives(
  ruleType: RuleCategory,
  numCount: number,
  stars: number,
  suns: number,
  moons: number,
  nbClue: Clue,
  targetSize: number
): boolean {
  switch (nbClue.kind) {
    case 'number':
      return numCount === 0 && nbClue.value === targetSize;

    case 'star':
      if (ruleType === 'star') return stars === 0;
      if (ruleType === 'freeform_mix') return stars === 0 && suns === 0 && moons === 0;
      return true;

    case 'sun':
      if (ruleType === 'sun_moon') return suns === 0;
      if (ruleType === 'freeform_mix') return suns === 0 && stars === 0;
      return true;

    case 'moon':
      if (ruleType === 'sun_moon') return moons === 0;
      if (ruleType === 'freeform_mix') return moons === 0 && stars === 0;
      return true;
  }
}

function canAddCellWithoutInternalWall(
  nbIdx: number,
  candMask: Uint8Array,
  openDirs: Uint8Array,
  cellR: Uint8Array,
  cellC: Uint8Array,
  cols: number,
  rows: number
): boolean {
  const r = cellR[nbIdx];
  const c = cellC[nbIdx];
  const dirs = openDirs[nbIdx];
  if (r > 0 && candMask[nbIdx - cols] === 1 && (dirs & DIR_UP) === 0) return false;
  if (r + 1 < rows && candMask[nbIdx + cols] === 1 && (dirs & DIR_DOWN) === 0) return false;
  if (c > 0 && candMask[nbIdx - 1] === 1 && (dirs & DIR_LEFT) === 0) return false;
  if (c + 1 < cols && candMask[nbIdx + 1] === 1 && (dirs & DIR_RIGHT) === 0) return false;
  return true;
}

function zobristHash(idx: number): { hi: number; lo: number } {
  if (idx < ZOBRIST_HI.length) {
    return { hi: ZOBRIST_HI[idx], lo: ZOBRIST_LO[idx] };
  }
  // Deterministic fallback for boards > 256 cells
  let x = (idx + 1) * 0x9e3779b1;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  const y = Math.imul(x ^ (x >>> 15), 0x27d4eb2d);
  return { hi: x | 0, lo: y | 0 };
}

function runPolyominoDfsForSize(
  ruleType: RuleCategory,
  boards: BoardBitmasks,
  clueCell: Coord,
  clueIdx: number,
  startClue: Clue,
  targetSize: number,
  partnerR: number[],
  partnerC: number[],
  targetResultCap: number,
  dfsState: { nodesVisited: number },
  candMask: Uint8Array,
  results: CandidateEntry[]
): void {
  const total = boards.total;
  if (targetSize < 2 || targetSize > total) return;

  const initNumCount = startClue.kind === 'number' ? 1 : 0;
  const initNumValue = startClue.kind === 'number' ? startClue.value : -1;
  if (initNumCount === 1 && initNumValue !== targetSize) {
    return;
  }

  const initStars = startClue.kind === 'star' ? 1 : 0;
  const initSuns = startClue.kind === 'sun' ? 1 : 0;
  const initMoons = startClue.kind === 'moon' ? 1 : 0;
  const initTotalClues = 1;

  const needsPartner = startClue.kind === 'sun' || startClue.kind === 'moon';
  const validPartnerR: number[] = [];
  const validPartnerC: number[] = [];
  if (needsPartner) {
    for (let i = 0; i < partnerR.length; i++) {
      const dist = Math.abs(partnerR[i] - clueCell.r) + Math.abs(partnerC[i] - clueCell.c);
      if (dist < targetSize) {
        validPartnerR.push(partnerR[i]);
        validPartnerC.push(partnerC[i]);
      }
    }
    if (validPartnerR.length === 0) {
      return;
    }
  }
  const validPartnerCount = validPartnerR.length;

  const cols = boards.cols;
  const rows = boards.rows;
  const occupied = boards.occupied;
  const openDirs = boards.openDirs;
  const cellR = boards.cellR;
  const cellC = boards.cellC;
  const clueGrid = boards.clueGrid;
  const hasWalls = boards.hasWalls;

  const currentIndices = targetSize <= SCRATCH_CAP ? SCRATCH_CURRENT_INDICES : new Int32Array(targetSize);
  const frontierStamps = total <= SCRATCH_CAP ? SCRATCH_FRONTIER_STAMPS : new Int32Array(total);
  if (total <= SCRATCH_CAP) frontierStamps.fill(0, 0, total);
  const maxFrontierPerDepth = Math.min(total, targetSize * 3 + 4);
  const neededFrontierCap = targetSize * maxFrontierPerDepth;
  const depthFrontierIdx =
    neededFrontierCap <= SCRATCH_FRONTIER_IDX.length
      ? SCRATCH_FRONTIER_IDX
      : new Int32Array(neededFrontierCap);
  const depthFrontierScore =
    neededFrontierCap <= SCRATCH_FRONTIER_SCORE.length
      ? SCRATCH_FRONTIER_SCORE
      : new Int32Array(neededFrontierCap);

  HT_USED.fill(0);
  let htCount = 0;

  let stamp = 0;
  currentIndices[0] = clueIdx;
  candMask[clueIdx] = 1;

  const rootZ = zobristHash(clueIdx);
  {
    let slot = ((Math.imul(rootZ.hi, 31) ^ rootZ.lo) >>> 0) & HT_MASK;
    HT_USED[slot] = 1;
    HT_HI[slot] = rootZ.hi;
    HT_LO[slot] = rootZ.lo;
    htCount = 1;
  }

  function minDistToValidPartner(depth: number): number {
    let best = 0x3fff;
    for (let p = 0; p < validPartnerCount; p++) {
      const pr = validPartnerR[p];
      const pc = validPartnerC[p];
      for (let i = 0; i < depth; i++) {
        const idx = currentIndices[i];
        const d = Math.abs(cellR[idx] - pr) + Math.abs(cellC[idx] - pc);
        if (d < best) best = d;
      }
    }
    return best;
  }

  function dfs(
    depth: number,
    hHi: number,
    hLo: number,
    totalClues: number,
    numCount: number,
    numValue: number,
    stars: number,
    suns: number,
    moons: number,
    minR: number,
    maxR: number,
    minC: number,
    maxC: number
  ): void {
    const nodeCap = results.length > 0 ? MAX_DFS_NODES_AFTER_FOUND : MAX_DFS_NODES;
    if (results.length >= targetResultCap || dfsState.nodesVisited >= nodeCap) {
      return;
    }
    dfsState.nodesVisited += 1;

    if (depth === targetSize) {
      if (!isCluesCompatibleCounts(ruleType, targetSize, totalClues, numCount, numValue, stars, suns, moons)) {
        return;
      }
      if (!tryInsertResultHash(hHi, hLo)) {
        return;
      }
      const coords: Coord[] = new Array(targetSize);
      for (let i = 0; i < targetSize; i++) {
        const idx = currentIndices[i];
        coords[i] = { r: cellR[idx], c: cellC[idx] };
      }
      coords.sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
      results.push({
        cells: coords,
        minR,
        minC,
        boundingArea: (maxR - minR + 1) * (maxC - minC + 1)
      });
      return;
    }

    const needPartnerNow =
      needsPartner && (startClue.kind === 'sun' ? moons === 0 : suns === 0);
    const remaining = targetSize - depth;

    if (needPartnerNow && minDistToValidPartner(depth) > remaining) {
      return;
    }

    stamp += 1;
    const baseOffset = depth * maxFrontierPerDepth;
    let fCount = 0;

    for (let i = 0; i < depth; i++) {
      const idx = currentIndices[i];
      const r = cellR[idx];
      const c = cellC[idx];
      const dirs = openDirs[idx];

      for (let d = 0; d < 4; d++) {
        if ((dirs & DIR_MASKS[d]) === 0) continue;
        const nr = r + DR[d];
        const nc = c + DC[d];
        const nIdx = nr * cols + nc;
        if (candMask[nIdx] === 1 || occupied[nIdx] === 1 || frontierStamps[nIdx] === stamp) {
          continue;
        }
        frontierStamps[nIdx] = stamp;

        if (hasWalls && !canAddCellWithoutInternalWall(nIdx, candMask, openDirs, cellR, cellC, cols, rows)) {
          continue;
        }

        const nbClue = clueGrid[nIdx];
        if (
          nbClue !== null &&
          !canExtendWithCluePrimitives(ruleType, numCount, stars, suns, moons, nbClue, targetSize)
        ) {
          continue;
        }

        const nMinR = nr < minR ? nr : minR;
        const nMaxR = nr > maxR ? nr : maxR;
        const nMinC = nc < minC ? nc : minC;
        const nMaxC = nc > maxC ? nc : maxC;
        const newBBoxArea = (nMaxR - nMinR + 1) * (nMaxC - nMinC + 1);
        const distToClue = Math.abs(nr - clueCell.r) + Math.abs(nc - clueCell.c);

        let score: number;
        if (needPartnerNow) {
          let bestPartnerDist = 0x1ff;
          for (let p = 0; p < validPartnerCount; p++) {
            const pd = Math.abs(nr - validPartnerR[p]) + Math.abs(nc - validPartnerC[p]);
            if (pd < bestPartnerDist) bestPartnerDist = pd;
          }
          score = (bestPartnerDist << 18) | ((newBBoxArea & 0x1ff) << 9) | (nIdx & 0x1ff);
        } else {
          score = (newBBoxArea << 18) | ((distToClue & 0x1ff) << 9) | (nIdx & 0x1ff);
        }

        const pos = baseOffset + fCount;
        depthFrontierIdx[pos] = nIdx;
        depthFrontierScore[pos] = score;
        fCount += 1;
      }
    }

    if (fCount === 0) return;

    // Insertion sort on tiny slice [baseOffset .. baseOffset + fCount)
    for (let i = 1; i < fCount; i++) {
      const kScore = depthFrontierScore[baseOffset + i];
      const kIdx = depthFrontierIdx[baseOffset + i];
      let j = i - 1;
      while (j >= 0 && depthFrontierScore[baseOffset + j] > kScore) {
        depthFrontierScore[baseOffset + j + 1] = depthFrontierScore[baseOffset + j];
        depthFrontierIdx[baseOffset + j + 1] = depthFrontierIdx[baseOffset + j];
        j--;
      }
      depthFrontierScore[baseOffset + j + 1] = kScore;
      depthFrontierIdx[baseOffset + j + 1] = kIdx;
    }

    for (let i = 0; i < fCount; i++) {
      const nodeCapInner = results.length > 0 ? MAX_DFS_NODES_AFTER_FOUND : MAX_DFS_NODES;
      if (results.length >= targetResultCap || dfsState.nodesVisited >= nodeCapInner) {
        return;
      }
      const nextIdx = depthFrontierIdx[baseOffset + i];
      let zHi: number;
      let zLo: number;
      if (nextIdx < ZOBRIST_HI.length) {
        zHi = ZOBRIST_HI[nextIdx];
        zLo = ZOBRIST_LO[nextIdx];
      } else {
        const z = zobristHash(nextIdx);
        zHi = z.hi;
        zLo = z.lo;
      }
      const nextHi = hHi ^ zHi;
      const nextLo = hLo ^ zLo;

      let slot = ((Math.imul(nextHi, 31) ^ nextLo) >>> 0) & HT_MASK;
      let alreadyVisited = false;
      while (HT_USED[slot] === 1) {
        if (HT_HI[slot] === nextHi && HT_LO[slot] === nextLo) {
          alreadyVisited = true;
          break;
        }
        slot = (slot + 1) & HT_MASK;
      }
      if (alreadyVisited) {
        continue;
      }
      if (htCount < HT_SIZE - 64) {
        HT_USED[slot] = 1;
        HT_HI[slot] = nextHi;
        HT_LO[slot] = nextLo;
        htCount += 1;
      }

      currentIndices[depth] = nextIdx;
      candMask[nextIdx] = 1;

      const nr = cellR[nextIdx];
      const nc = cellC[nextIdx];
      const nbClue = clueGrid[nextIdx];

      let nextTotalClues = totalClues;
      let nextNumCount = numCount;
      let nextNumValue = numValue;
      let nextStars = stars;
      let nextSuns = suns;
      let nextMoons = moons;
      if (nbClue !== null) {
        nextTotalClues += 1;
        if (nbClue.kind === 'number') {
          nextNumCount += 1;
          nextNumValue = nbClue.value;
        } else if (nbClue.kind === 'star') {
          nextStars += 1;
        } else if (nbClue.kind === 'sun') {
          nextSuns += 1;
        } else {
          nextMoons += 1;
        }
      }

      dfs(
        depth + 1,
        nextHi,
        nextLo,
        nextTotalClues,
        nextNumCount,
        nextNumValue,
        nextStars,
        nextSuns,
        nextMoons,
        nr < minR ? nr : minR,
        nr > maxR ? nr : maxR,
        nc < minC ? nc : minC,
        nc > maxC ? nc : maxC
      );

      candMask[nextIdx] = 0;
    }
  }

  dfs(
    1,
    rootZ.hi,
    rootZ.lo,
    initTotalClues,
    initNumCount,
    initNumValue,
    initStars,
    initSuns,
    initMoons,
    clueCell.r,
    clueCell.r,
    clueCell.c,
    clueCell.c
  );
  candMask[clueIdx] = 0;
}

function sortClueCandidates(results: CandidateEntry[]): void {
  results.sort((a, b) => {
    if (a.cells.length !== b.cells.length) return a.cells.length - b.cells.length;
    if (a.boundingArea !== b.boundingArea) return a.boundingArea - b.boundingArea;
    if (a.minR !== b.minR) return a.minR - b.minR;
    if (a.minC !== b.minC) return a.minC - b.minC;
    return compareCoordArrays(a.cells, b.cells);
  });
}
