import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateBoard } from '../src/core/evaluator';
import { generatePuzzle } from '../src/core/generator';
import { PuzzleSession } from '../src/core/session';
import {
  extractSuggestedShapes,
  findCandidatePlacementsForClueCell,
  findCandidatePlacementsForShape,
  shouldShowShapeSuggestionTray,
  type PlayMode
} from '../src/core/shapeSuggestions';
import {
  canonicalShapeKey,
  coordKey,
  hasNoInternalWall,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls,
  SHAPE_TEMPLATES
} from '../src/core/shapes';
import { computePuzzleStars } from '../src/core/stars';
import type { Clue, Coord, Pane, PuzzleDef } from '../src/core/types';
import { CAMPAIGN_SHORES } from '../src/data/campaign';
import { getStrings } from '../src/i18n/strings';
import { DEFAULT_SETTINGS, SaveStore } from '../src/storage/saveStore';
import { GlassIsleApp } from '../src/ui/app';
import { BoardView } from '../src/ui/boardView';
import { GLASS_THEMES } from '../src/ui/themes';

const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;

function wallSetFrom(puzzle: PuzzleDef): Set<string> {
  return new Set(puzzle.walls);
}

function makePuzzle(partial: Partial<PuzzleDef>): PuzzleDef {
  return {
    id: 'test-puzzle',
    titleVi: 'Thử nghiệm',
    titleEn: 'Test Puzzle',
    rows: 4,
    cols: 4,
    walls: [],
    clues: [],
    rule: { type: 'number_rect' },
    solution: [],
    ...partial
  };
}

function validatePlacementOnBoard(puzzle: PuzzleDef, placedPanes: Pane[], candidate: Coord[]): void {
  expect(candidate.length).toBeGreaterThan(0);

  const occupied = new Set<string>();
  for (const p of placedPanes) {
    for (const c of p.cells) occupied.add(coordKey(c));
  }

  const seen = new Set<string>();
  for (const c of candidate) {
    expect(c.r).toBeGreaterThanOrEqual(0);
    expect(c.r).toBeLessThan(puzzle.rows);
    expect(c.c).toBeGreaterThanOrEqual(0);
    expect(c.c).toBeLessThan(puzzle.cols);
    const k = coordKey(c);
    expect(occupied.has(k), `Candidate overlaps placed pane at ${k}`).toBe(false);
    expect(seen.has(k), `Candidate has duplicate cell ${k}`).toBe(false);
    seen.add(k);
  }

  const walls = wallSetFrom(puzzle);
  expect(isConnectedRespectingWalls(candidate, walls)).toBe(true);
  expect(hasNoInternalWall(candidate, walls)).toBe(true);

  const testPane: Pane = { id: 'candidate-probe', colorIndex: 0, cells: candidate };
  const evalRes = evaluateBoard(puzzle, [...placedPanes, testPane]);
  expect(evalRes.paneStatuses[testPane.id]?.valid, `Rule rejected placement: ${evalRes.paneStatuses[testPane.id]?.reason}`).toBe(true);
}

/* -------------------------------------------------------------------------- */
/*  1. Pure Core & Scope: shouldShowShapeSuggestionTray                       */
/* -------------------------------------------------------------------------- */

describe('shapeSuggestions core: shouldShowShapeSuggestionTray', () => {
  const ALL_MODES: Array<PlayMode | undefined> = [
    'campaign',
    'daily',
    'endless',
    'expedition',
    'quick_play',
    undefined
  ];

  it('shows .suggestion-tray for all endless & quick_play boards across number_rect, freeform_mix, star, sun_moon', () => {
    const targetRules: PuzzleDef['rule'][] = [
      { type: 'number_rect' },
      { type: 'freeform_mix', variant: 'area_freeform' },
      { type: 'freeform_mix', variant: 'hybrid_clues' },
      { type: 'star' },
      { type: 'star', pieceSize: 4, rectOnly: true },
      { type: 'sun_moon' },
      { type: 'sun_moon', pieceSize: 4, rectOnly: true }
    ];

    for (const mode of ['endless', 'quick_play'] as const) {
      for (const rule of targetRules) {
        expect(
          shouldShowShapeSuggestionTray(makePuzzle({ rule }), mode),
          `Expected true for mode=${mode}, rule=${JSON.stringify(rule)}`
        ).toBe(true);
      }
    }
  });

  it('shows .suggestion-tray for freeform puzzles across all 5 modes and hides rectOnly / number_rect in campaign, daily, expedition, and default', () => {
    const freeformRules: PuzzleDef['rule'][] = [
      { type: 'freeform_mix', variant: 'area_freeform' },
      { type: 'freeform_mix', variant: 'hybrid_clues' },
      { type: 'star' },
      { type: 'star', pieceSize: 4, rectOnly: false },
      { type: 'sun_moon' },
      { type: 'sun_moon', pieceSize: 4, rectOnly: false }
    ];
    const rectRules: PuzzleDef['rule'][] = [
      { type: 'number_rect' },
      { type: 'star', pieceSize: 4, rectOnly: true },
      { type: 'sun_moon', pieceSize: 4, rectOnly: true }
    ];

    for (const mode of ALL_MODES) {
      for (const rule of freeformRules) {
        expect(
          shouldShowShapeSuggestionTray(makePuzzle({ rule }), mode),
          `Expected true for freeform rule=${rule.type} in mode=${String(mode)}`
        ).toBe(true);
      }
    }

    for (const mode of ['campaign', 'daily', 'expedition', undefined] as const) {
      for (const rule of rectRules) {
        expect(
          shouldShowShapeSuggestionTray(makePuzzle({ rule }), mode),
          `Expected false for rect rule=${JSON.stringify(rule)} in mode=${String(mode)}`
        ).toBe(false);
      }
    }
  });

  it('returns false across all modes for shape_fixed, one_shape, shape_palette, and shape_quota (which upgrade existing trays)', () => {
    const trayRules: PuzzleDef['rule'][] = [
      { type: 'shape_fixed', template: SHAPE_TEMPLATES.L4, allowFlip: true },
      { type: 'one_shape', candidates: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.O4], allowFlip: true },
      { type: 'shape_palette', candidates: [SHAPE_TEMPLATES.I2, SHAPE_TEMPLATES.L3], allowFlip: true },
      {
        type: 'shape_quota',
        quotas: [
          { template: SHAPE_TEMPLATES.O4, count: 1 },
          { template: SHAPE_TEMPLATES.T4, count: 1 }
        ],
        allowFlip: true
      }
    ];

    for (const mode of ALL_MODES) {
      for (const rule of trayRules) {
        expect(
          shouldShowShapeSuggestionTray(makePuzzle({ rule }), mode),
          `Expected false for ${rule.type} in mode=${String(mode)}`
        ).toBe(false);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/*  2. Shape Extraction: extractSuggestedShapes                               */
/* -------------------------------------------------------------------------- */

describe('shapeSuggestions core: extractSuggestedShapes', () => {
  it('groups solution shapes canonically for number_rect, tracks only valid placed panes, and normalizes rect to rows <= cols', () => {
    const vertical1x3 = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 2, c: 0 }
    ];
    const horizontal1x3 = [
      { r: 2, c: 1 },
      { r: 2, c: 2 },
      { r: 2, c: 3 }
    ];
    const square2x2 = [
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 1, c: 1 },
      { r: 1, c: 2 }
    ];
    const puzzle = makePuzzle({
      id: 'extract-num-rect',
      rows: 3,
      cols: 4,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 3 },
        { r: 2, c: 1, kind: 'number', value: 3 },
        { r: 0, c: 1, kind: 'number', value: 4 }
      ],
      rule: { type: 'number_rect' },
      solution: [vertical1x3, horizontal1x3, square2x2, [{ r: 0, c: 3 }, { r: 1, c: 3 }]]
    });

    const initial = extractSuggestedShapes(puzzle, []);
    expect(initial.map((it) => [it.cellCount, it.rows, it.cols, it.requiredCount])).toEqual([
      [2, 1, 2, null],
      [3, 1, 3, null],
      [4, 2, 2, null]
    ]);
    expect(initial.every((it) => it.isRectangle && it.allowFlip && !it.completed && it.placedCount === 0)).toBe(true);

    // Invalid 2x2 covering a wrong clue (clue 3 at (2,1)) must NOT count toward 2x2 placedCount
    const invalidSquare: Pane = {
      id: 'bad-sq',
      colorIndex: 0,
      cells: [
        { r: 1, c: 0 },
        { r: 1, c: 1 },
        { r: 2, c: 0 },
        { r: 2, c: 1 }
      ]
    };
    const afterInvalid = extractSuggestedShapes(puzzle, [invalidSquare]);
    const item2x2Invalid = afterInvalid.find((it) => it.rows === 2 && it.cols === 2)!;
    expect(item2x2Invalid.placedCount).toBe(0);
    expect(item2x2Invalid.requiredCount).toBeNull();
    expect(item2x2Invalid.completed).toBe(false);

    // Valid 2x2 + valid 1x3 update placedCount while keeping requiredCount=null and completed=false
    const validSq: Pane = { id: 'ok-sq', colorIndex: 0, cells: square2x2 };
    const validBar: Pane = { id: 'ok-bar', colorIndex: 1, cells: vertical1x3 };
    const afterValid = extractSuggestedShapes(puzzle, [validSq, validBar]);
    expect(afterValid.find((it) => it.rows === 2 && it.cols === 2)?.placedCount).toBe(1);
    expect(afterValid.find((it) => it.rows === 2 && it.cols === 2)?.requiredCount).toBeNull();
    expect(afterValid.find((it) => it.rows === 2 && it.cols === 2)?.completed).toBe(false);
    expect(afterValid.find((it) => it.rows === 1 && it.cols === 3)?.placedCount).toBe(1);
    expect(afterValid.find((it) => it.rows === 1 && it.cols === 3)?.requiredCount).toBeNull();
    expect(afterValid.find((it) => it.rows === 1 && it.cols === 3)?.completed).toBe(false);
  });

  it('extracts freeform_mix, star, and sun_moon shapes, inheriting SHAPE_TEMPLATES metadata and falling back cleanly when solution is empty', () => {
    const custom6Cells: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 1 },
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 2, c: 3 }
    ];
    const t4Placed: Coord[] = [
      { r: 1, c: 0 },
      { r: 2, c: 0 },
      { r: 3, c: 0 },
      { r: 2, c: 1 }
    ];
    const freeformPuzzle = makePuzzle({
      id: 'extract-freeform',
      rows: 4,
      cols: 4,
      clues: [
        { r: 0, c: 0, kind: 'sun' },
        { r: 1, c: 2, kind: 'moon' },
        { r: 2, c: 0, kind: 'star' },
        { r: 3, c: 2, kind: 'number', value: 6 }
      ],
      rule: { type: 'freeform_mix', variant: 'hybrid_clues' },
      solution: [custom6Cells, t4Placed]
    });

    const items = extractSuggestedShapes(freeformPuzzle, []);
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.length).toBeLessThanOrEqual(4);
    const t4Key = canonicalShapeKey(SHAPE_TEMPLATES.T4.cells, true);
    const custom6Key = canonicalShapeKey(custom6Cells, true);
    const t4Item = items.find((it) => it.id === t4Key)!;
    const custom6Item = items.find((it) => it.id === custom6Key)!;
    expect(t4Item).toBeDefined();
    expect(t4Item.template.id).toBe('T4');
    expect(t4Item.template.labelVi).toBe(SHAPE_TEMPLATES.T4.labelVi);
    expect(t4Item.isRectangle).toBe(false);
    expect(custom6Item).toBeDefined();
    expect(custom6Item.cellCount).toBe(6);
    expect(custom6Item.template.labelVi).toBe('6 ô');
    expect(custom6Item.template.labelEn).toBe('6 cells');
    expect(items.every((it) => it.requiredCount === null && it.completed === false)).toBe(true);
    const decoys = items.filter((it) => it.canonicalKey !== t4Key && it.canonicalKey !== custom6Key);
    expect(decoys.length).toBeGreaterThanOrEqual(1);
    expect(decoys.length).toBeLessThanOrEqual(2);
    for (const d of decoys) {
      expect([4, 6]).toContain(d.cellCount);
      expect(findCandidatePlacementsForShape(freeformPuzzle, [], d.template.cells, true, 1).length).toBeGreaterThan(0);
    }
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1];
      const cur = items[i];
      const ordered =
        prev.cellCount < cur.cellCount ||
        (prev.cellCount === cur.cellCount && prev.canonicalKey < cur.canonicalKey);
      expect(ordered).toBe(true);
    }

    // Fallback when solution is empty on number_rect derives rectangle dimensions from clues
    const noSolRect = makePuzzle({
      id: 'no-sol-rect',
      rows: 3,
      cols: 4,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 4 },
        { r: 2, c: 2, kind: 'number', value: 2 }
      ],
      rule: { type: 'number_rect' },
      solution: []
    });
    const derived = extractSuggestedShapes(noSolRect, []);
    expect(derived.length).toBeGreaterThanOrEqual(3); // 1x2, 1x4, 2x2
    expect(derived.every((it) => it.requiredCount === null && it.isRectangle)).toBe(true);
    expect(derived.some((it) => it.rows === 2 && it.cols === 2)).toBe(true);
    expect(derived.some((it) => it.rows === 1 && it.cols === 4)).toBe(true);

    // Empty solution on freeform yields []
    expect(extractSuggestedShapes(makePuzzle({ rule: { type: 'star' }, solution: [] }), [])).toEqual([]);
  });

  it('handles shape_fixed, one_shape (dimmed & requiredCount: null), shape_palette (requiredCount: null), and shape_quota (over-quota 2/1)', () => {
    // 1. shape_fixed
    const fixedPuzzle = makePuzzle({
      id: 'ex-fixed',
      rows: 2,
      cols: 4,
      rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.L4, allowFlip: true },
      solution: []
    });
    const fixedItems = extractSuggestedShapes(fixedPuzzle, []);
    expect(fixedItems).toHaveLength(1);
    expect(fixedItems[0].id).toBe('L4');
    expect(fixedItems[0].requiredCount).toBeNull();
    expect(fixedItems[0].completed).toBe(false);

    // 2. one_shape with 12-cell board and 5-cell T5 candidate -> all requiredCount: null, completed: false
    const onePuzzle = makePuzzle({
      id: 'ex-one',
      rows: 3,
      cols: 4,
      rule: {
        type: 'one_shape',
        candidates: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.T5],
        allowFlip: true
      },
      solution: []
    });
    const oneEmpty = extractSuggestedShapes(onePuzzle, []);
    expect(oneEmpty.map((i) => [i.id, i.requiredCount, i.completed, i.dimmed])).toEqual([
      ['L4', null, false, false],
      ['O4', null, false, false],
      ['T5', null, false, false]
    ]);
    const placedL4: Pane = {
      id: 'p-l4',
      colorIndex: 0,
      cells: [
        { r: 0, c: 0 },
        { r: 1, c: 0 },
        { r: 2, c: 0 },
        { r: 2, c: 1 }
      ]
    };
    const oneAfter = extractSuggestedShapes(onePuzzle, [placedL4]);
    expect(oneAfter.find((i) => i.id === 'L4')?.dimmed).toBe(false);
    expect(oneAfter.find((i) => i.id === 'L4')?.placedCount).toBe(1);
    expect(oneAfter.find((i) => i.id === 'L4')?.requiredCount).toBeNull();
    expect(oneAfter.find((i) => i.id === 'L4')?.completed).toBe(false);
    expect(oneAfter.find((i) => i.id === 'O4')?.dimmed).toBe(true);
    expect(oneAfter.find((i) => i.id === 'T5')?.dimmed).toBe(true);

    // 3. shape_palette -> requiredCount: null, completed: false for all candidates
    const palettePuzzle = makePuzzle({
      id: 'ex-pal',
      rows: 2,
      cols: 4,
      rule: {
        type: 'shape_palette',
        candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4, SHAPE_TEMPLATES.T4],
        allowFlip: true
      },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ],
        [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ]
      ]
    });
    const palItems = extractSuggestedShapes(palettePuzzle, []);
    expect(palItems.every((i) => i.requiredCount === null && i.completed === false)).toBe(true);

    // 4. shape_quota reports over-quota (2/1) accurately
    const quotaPuzzle = makePuzzle({
      id: 'ex-quota',
      rows: 4,
      cols: 4,
      rule: {
        type: 'shape_quota',
        quotas: [
          { template: SHAPE_TEMPLATES.O4, count: 1 },
          { template: SHAPE_TEMPLATES.I4, count: 3 }
        ],
        allowFlip: true
      },
      solution: []
    });
    const overQuota = extractSuggestedShapes(quotaPuzzle, [
      {
        id: 'o1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      },
      {
        id: 'o2',
        colorIndex: 1,
        cells: [
          { r: 2, c: 0 },
          { r: 2, c: 1 },
          { r: 3, c: 0 },
          { r: 3, c: 1 }
        ]
      }
    ]);
    const o4Item = overQuota.find((i) => i.id === 'O4')!;
    expect(o4Item.placedCount).toBe(2);
    expect(o4Item.requiredCount).toBe(1);
    expect(o4Item.completed).toBe(true);
  });

  it('R1: guarantees requiredCount === null & completed === false across all 7 non-quota rules even with valid panes placed', () => {
    const o4Cells: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    const o4Pane: Pane = { id: 'p-o4', colorIndex: 0, cells: o4Cells };
    const cases: Array<{ name: string; puzzle: PuzzleDef; panes: Pane[] }> = [
      {
        name: 'number_rect',
        puzzle: makePuzzle({
          id: 'r1-nr',
          rows: 2,
          cols: 4,
          clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
          rule: { type: 'number_rect' },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        panes: [o4Pane]
      },
      {
        name: 'freeform_mix',
        puzzle: makePuzzle({
          id: 'r1-ff',
          rows: 2,
          cols: 4,
          clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
          rule: { type: 'freeform_mix', variant: 'area_freeform' },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        panes: [o4Pane]
      },
      {
        name: 'star',
        puzzle: makePuzzle({
          id: 'r1-star',
          rows: 2,
          cols: 4,
          clues: [
            { r: 0, c: 0, kind: 'star' },
            { r: 0, c: 2, kind: 'star' }
          ],
          rule: { type: 'star' },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        panes: [o4Pane]
      },
      {
        name: 'sun_moon',
        puzzle: makePuzzle({
          id: 'r1-sm',
          rows: 2,
          cols: 4,
          clues: [
            { r: 0, c: 0, kind: 'sun' },
            { r: 1, c: 1, kind: 'moon' }
          ],
          rule: { type: 'sun_moon' },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        panes: [o4Pane]
      },
      {
        name: 'shape_fixed',
        puzzle: makePuzzle({
          id: 'r1-fixed',
          rows: 2,
          cols: 2,
          rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.O4, allowFlip: true },
          solution: [o4Cells]
        }),
        panes: [o4Pane]
      },
      {
        name: 'one_shape',
        puzzle: makePuzzle({
          id: 'r1-one',
          rows: 2,
          cols: 2,
          rule: { type: 'one_shape', candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.I4], allowFlip: true },
          solution: [o4Cells]
        }),
        panes: [o4Pane]
      },
      {
        name: 'shape_palette',
        puzzle: makePuzzle({
          id: 'r1-pal',
          rows: 2,
          cols: 2,
          rule: { type: 'shape_palette', candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L4], allowFlip: true },
          solution: [o4Cells]
        }),
        panes: [o4Pane]
      }
    ];

    for (const tc of cases) {
      const items = extractSuggestedShapes(tc.puzzle, tc.panes);
      expect(items.length, `${tc.name} should return items`).toBeGreaterThan(0);
      for (const it of items) {
        expect(it.requiredCount, `${tc.name} ${it.id} requiredCount`).toBeNull();
        expect(it.completed, `${tc.name} ${it.id} completed`).toBe(false);
      }
      const o4Key = canonicalShapeKey(o4Cells, true);
      const match = items.find((it) => it.canonicalKey === o4Key);
      expect(match?.placedCount, `${tc.name} O4 placedCount`).toBeGreaterThanOrEqual(1);
    }
  });

  it('R1: deterministically mixes 1-2 valid empty-board decoys sorted by (cellCount, canonicalKey) and invalidates WeakMap cache on mutations', () => {
    // 1. number_rect 4x4 with 2x2 solution -> mixes 1x4 valid decoy
    const numRect4x4 = makePuzzle({
      id: 'decoy-nr-4x4',
      rows: 4,
      cols: 4,
      clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
      rule: { type: 'number_rect' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      ]
    });
    const nr1 = extractSuggestedShapes(numRect4x4, []);
    const nr2 = extractSuggestedShapes(numRect4x4, []);
    expect(nr1.map((i) => i.id)).toEqual(nr2.map((i) => i.id));
    expect(nr1.some((i) => i.rows === 2 && i.cols === 2)).toBe(true);
    expect(nr1.some((i) => i.rows === 1 && i.cols === 4)).toBe(true);
    expect(nr1).toHaveLength(2);

    // 2. freeform_mix, star, sun_moon -> 1-2 valid decoys, same cellCount as solution, strictly sorted
    const trayRules: Array<{ name: string; puzzle: PuzzleDef }> = [
      {
        name: 'freeform_mix',
        puzzle: makePuzzle({
          id: 'decoy-ff',
          rows: 4,
          cols: 4,
          clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
          rule: { type: 'freeform_mix', variant: 'area_freeform' },
          solution: [[{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }]]
        })
      },
      {
        name: 'star',
        puzzle: makePuzzle({
          id: 'decoy-star',
          rows: 4,
          cols: 4,
          clues: [{ r: 0, c: 0, kind: 'star' }],
          rule: { type: 'star' },
          solution: [[{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }]]
        })
      },
      {
        name: 'sun_moon',
        puzzle: makePuzzle({
          id: 'decoy-sm',
          rows: 4,
          cols: 4,
          clues: [
            { r: 0, c: 0, kind: 'sun' },
            { r: 0, c: 1, kind: 'moon' }
          ],
          rule: { type: 'sun_moon' },
          solution: [[{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }]]
        })
      }
    ];

    for (const { name, puzzle } of trayRules) {
      const first = extractSuggestedShapes(puzzle, []);
      const second = extractSuggestedShapes(puzzle, []);
      expect(first.map((i) => i.id), `${name} deterministic`).toEqual(second.map((i) => i.id));
      const solKeys = new Set(puzzle.solution.map((g) => canonicalShapeKey(g, true)));
      const solSizes = new Set(puzzle.solution.map((g) => g.length));
      const decoys = first.filter((i) => !solKeys.has(i.canonicalKey));
      expect(decoys.length, `${name} decoy count`).toBeGreaterThanOrEqual(1);
      expect(decoys.length, `${name} decoy count`).toBeLessThanOrEqual(2);
      for (const d of decoys) {
        expect(solSizes.has(d.cellCount), `${name} decoy cellCount`).toBe(true);
        expect(
          findCandidatePlacementsForShape(puzzle, [], d.template.cells, true, 1).length,
          `${name} decoy ${d.id} must fit empty board`
        ).toBeGreaterThan(0);
      }
      for (let i = 1; i < first.length; i++) {
        const a = first[i - 1];
        const b = first[i];
        const ok = a.cellCount < b.cellCount || (a.cellCount === b.cellCount && a.canonicalKey < b.canonicalKey);
        expect(ok, `${name} sorted by (cellCount, canonicalKey)`).toBe(true);
      }
    }

    // 3. WeakMap cache invalidates cleanly on solution swap, rectOnly change, and pieceSize change
    const mutablePuzzle = makePuzzle({
      id: 'cache-invalidation',
      rows: 4,
      cols: 4,
      clues: [{ r: 0, c: 0, kind: 'star' }],
      rule: { type: 'star' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      ]
    });
    const beforeSwap = extractSuggestedShapes(mutablePuzzle, []);
    expect(beforeSwap.every((i) => i.cellCount === 4)).toBe(true);

    // Swap solution to I3 (same length=1) -> must invalidate and include L3 decoy (only 3-cell template)
    mutablePuzzle.solution = [
      [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 0, c: 2 }
      ]
    ];
    const afterSolSwap = extractSuggestedShapes(mutablePuzzle, []);
    expect(afterSolSwap.every((i) => i.cellCount === 3)).toBe(true);
    expect(afterSolSwap.some((i) => !i.isRectangle)).toBe(true);

    // Mutate rectOnly: true -> must drop non-rectangle decoy L3
    mutablePuzzle.rule = { type: 'star', rectOnly: true };
    const afterRectOnly = extractSuggestedShapes(mutablePuzzle, []);
    expect(afterRectOnly).toHaveLength(1);
    expect(afterRectOnly.every((i) => i.isRectangle)).toBe(true);

    // Mutate pieceSize: 3 (non-rectOnly) -> restores L3 decoy, then pieceSize: 4 -> drops 3-cell decoy
    mutablePuzzle.rule = { type: 'star', pieceSize: 3 };
    expect(extractSuggestedShapes(mutablePuzzle, []).some((i) => !i.isRectangle)).toBe(true);
    mutablePuzzle.rule = { type: 'star', pieceSize: 4 };
    const afterPieceSize = extractSuggestedShapes(mutablePuzzle, []);
    expect(afterPieceSize.map((i) => i.canonicalKey)).toEqual([canonicalShapeKey(mutablePuzzle.solution[0], true)]);
  });
});

/* -------------------------------------------------------------------------- */
/*  3. Candidate Placement Search                                             */
/* -------------------------------------------------------------------------- */

describe('shapeSuggestions core: findCandidatePlacementsForShape & findCandidatePlacementsForClueCell', () => {
  it('finds wall-respecting, non-overlapping, rule-valid placements across all 8 rules and rejects disconnected shapes', () => {
    // Disconnected & empty & maxCandidates<=0 guards
    const simpleRect = makePuzzle({
      rows: 3,
      cols: 3,
      clues: [{ r: 0, c: 0, kind: 'number', value: 2 }],
      rule: { type: 'number_rect' }
    });
    expect(findCandidatePlacementsForShape(simpleRect, [], [])).toEqual([]);
    expect(findCandidatePlacementsForShape(simpleRect, [], SHAPE_TEMPLATES.I2.cells, true, 0)).toEqual([]);
    expect(
      findCandidatePlacementsForShape(simpleRect, [], [
        { r: 0, c: 0 },
        { r: 0, c: 2 }
      ])
    ).toEqual([]);

    // Wall prevents (0,0)-(0,1) but allows (0,0)-(1,0)
    const walledRect = makePuzzle({
      id: 'cand-walled-rect',
      rows: 2,
      cols: 2,
      walls: ['v:0,0'],
      clues: [{ r: 0, c: 0, kind: 'number', value: 2 }],
      rule: { type: 'number_rect' }
    });
    const rectCands = findCandidatePlacementsForShape(walledRect, [], SHAPE_TEMPLATES.I2.cells, true);
    expect(rectCands).toEqual([
      [
        { r: 0, c: 0 },
        { r: 1, c: 0 }
      ]
    ]);
    for (const c of rectCands) validatePlacementOnBoard(walledRect, [], c);

    // freeform_mix (star + sun/moon + number)
    const freeform = makePuzzle({
      id: 'cand-ff',
      rows: 3,
      cols: 4,
      walls: ['h:1,0'],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 3 },
        { r: 0, c: 2, kind: 'star' },
        { r: 2, c: 0, kind: 'sun' },
        { r: 2, c: 1, kind: 'moon' }
      ],
      rule: { type: 'freeform_mix', variant: 'hybrid_clues' }
    });
    const ffL3 = findCandidatePlacementsForShape(freeform, [], SHAPE_TEMPLATES.L3.cells, true);
    expect(ffL3.length).toBeGreaterThan(0);
    for (const c of ffL3) validatePlacementOnBoard(freeform, [], c);

    // star (rectOnly & freeform) + pieceSize mismatch rejected
    const starRect = makePuzzle({
      id: 'cand-star-rect',
      rows: 2,
      cols: 3,
      clues: [{ r: 0, c: 0, kind: 'star' }],
      rule: { type: 'star', pieceSize: 3, rectOnly: true }
    });
    expect(findCandidatePlacementsForShape(starRect, [], SHAPE_TEMPLATES.L3.cells, true)).toEqual([]);
    expect(findCandidatePlacementsForShape(starRect, [], SHAPE_TEMPLATES.I2.cells, true)).toEqual([]);
    const starBars = findCandidatePlacementsForShape(starRect, [], SHAPE_TEMPLATES.I3.cells, true);
    expect(starBars.length).toBeGreaterThan(0);
    for (const c of starBars) {
      expect(isAxisAlignedRectangle(c, new Set())).toBe(true);
      validatePlacementOnBoard(starRect, [], c);
    }

    // sun_moon
    const sunMoon = makePuzzle({
      id: 'cand-sm',
      rows: 3,
      cols: 3,
      clues: [
        { r: 0, c: 0, kind: 'sun' },
        { r: 1, c: 1, kind: 'moon' }
      ],
      rule: { type: 'sun_moon' }
    });
    const smCands = findCandidatePlacementsForShape(sunMoon, [], SHAPE_TEMPLATES.L3.cells, true);
    expect(smCands.length).toBeGreaterThan(0);
    for (const c of smCands) validatePlacementOnBoard(sunMoon, [], c);

    // shape_fixed with allowFlip: false restricts mirrored orientation
    const fixedNoFlip = makePuzzle({
      id: 'cand-fixed-noflip',
      rows: 3,
      cols: 3,
      rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.L4, allowFlip: false }
    });
    const fixedCands = findCandidatePlacementsForShape(fixedNoFlip, [], SHAPE_TEMPLATES.L4.cells, false);
    expect(fixedCands.length).toBeGreaterThan(0);
    for (const c of fixedCands) {
      expect(canonicalShapeKey(c, false)).toBe(canonicalShapeKey(SHAPE_TEMPLATES.L4.cells, false));
      validatePlacementOnBoard(fixedNoFlip, [], c);
    }

    // one_shape narrows valid placements once a pane is placed
    const oneShape = makePuzzle({
      id: 'cand-one',
      rows: 4,
      cols: 4,
      rule: {
        type: 'one_shape',
        candidates: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.O4],
        allowFlip: true
      }
    });
    const placedO4: Pane[] = [
      {
        id: 'p1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      }
    ];
    expect(findCandidatePlacementsForShape(oneShape, placedO4, SHAPE_TEMPLATES.L4.cells, true)).toEqual([]);
    const oneO4Cands = findCandidatePlacementsForShape(oneShape, placedO4, SHAPE_TEMPLATES.O4.cells, true);
    expect(oneO4Cands.length).toBeGreaterThan(0);
    for (const c of oneO4Cands) validatePlacementOnBoard(oneShape, placedO4, c);

    // shape_palette & shape_quota with maxCandidates cap
    const palette = makePuzzle({
      id: 'cand-pal',
      rows: 4,
      cols: 4,
      rule: { type: 'shape_palette', candidates: [SHAPE_TEMPLATES.O4], allowFlip: true }
    });
    expect(findCandidatePlacementsForShape(palette, [], SHAPE_TEMPLATES.O4.cells, true, 3)).toHaveLength(3);

    const quota = makePuzzle({
      id: 'cand-quota',
      rows: 4,
      cols: 4,
      rule: {
        type: 'shape_quota',
        quotas: [{ template: SHAPE_TEMPLATES.O4, count: 1 }],
        allowFlip: true
      }
    });
    const quotaCands = findCandidatePlacementsForShape(quota, [], SHAPE_TEMPLATES.O4.cells, true, 4);
    expect(quotaCands).toHaveLength(4);
    for (const c of quotaCands) validatePlacementOnBoard(quota, [], c);
  });

  it('findCandidatePlacementsForClueCell handles number, star, sun, moon clues, rejects walls/U-turns, and returns [] for out-of-bounds/placed/non-clue', () => {
    const puzzle = makePuzzle({
      id: 'clue-search',
      rows: 4,
      cols: 4,
      walls: ['h:0,0', 'v:0,0'], // (0,0) is completely walled off from (0,1) and (1,0) -> cannot form area 3!
      clues: [
        { r: 0, c: 0, kind: 'number', value: 3 },
        { r: 0, c: 2, kind: 'number', value: 3 },
        { r: 1, c: 1, kind: 'star' },
        { r: 2, c: 0, kind: 'sun' },
        { r: 2, c: 2, kind: 'moon' }
      ],
      rule: { type: 'freeform_mix', variant: 'hybrid_clues' }
    });

    // Guards: out-of-bounds, non-clue cell, already-placed cell
    expect(findCandidatePlacementsForClueCell(puzzle, [], { r: -1, c: 0 })).toEqual([]);
    expect(findCandidatePlacementsForClueCell(puzzle, [], { r: 4, c: 0 })).toEqual([]);
    expect(findCandidatePlacementsForClueCell(puzzle, [], { r: 3, c: 3 })).toEqual([]); // no clue
    const placedOverStar: Pane[] = [
      {
        id: 'placed-star',
        colorIndex: 0,
        cells: [
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      }
    ];
    expect(findCandidatePlacementsForClueCell(puzzle, placedOverStar, { r: 1, c: 1 })).toEqual([]);

    // Walled-in clue (0,0) value 3 has 0 valid placements
    expect(findCandidatePlacementsForClueCell(puzzle, [], { r: 0, c: 0 })).toEqual([]);

    // Number clue (0,2) value 3
    const numCands = findCandidatePlacementsForClueCell(puzzle, [], { r: 0, c: 2 }, 10);
    expect(numCands.length).toBeGreaterThan(0);
    expect(numCands.length).toBeLessThanOrEqual(10);
    for (const c of numCands) {
      expect(c.some((pt) => pt.r === 0 && pt.c === 2)).toBe(true);
      validatePlacementOnBoard(puzzle, [], c);
    }

    // Star clue (1,1)
    const starCands = findCandidatePlacementsForClueCell(puzzle, [], { r: 1, c: 1 }, 8);
    expect(starCands.length).toBeGreaterThan(0);
    expect(starCands.length).toBeLessThanOrEqual(8);
    for (const c of starCands) {
      expect(c.some((pt) => pt.r === 1 && pt.c === 1)).toBe(true);
      validatePlacementOnBoard(puzzle, [], c);
    }

    // Sun clue (2,0) & Moon clue (2,2) must pair with each other
    const sunCands = findCandidatePlacementsForClueCell(puzzle, [], { r: 2, c: 0 }, 8);
    expect(sunCands.length).toBeGreaterThan(0);
    for (const c of sunCands) {
      expect(c.some((pt) => pt.r === 2 && pt.c === 0)).toBe(true);
      expect(c.some((pt) => pt.r === 2 && pt.c === 2)).toBe(true);
      validatePlacementOnBoard(puzzle, [], c);
    }

    const moonCands = findCandidatePlacementsForClueCell(puzzle, [], { r: 2, c: 2 }, 8);
    expect(moonCands.length).toBeGreaterThan(0);
    for (const c of moonCands) {
      expect(c.some((pt) => pt.r === 2 && pt.c === 2)).toBe(true);
      expect(c.some((pt) => pt.r === 2 && pt.c === 0)).toBe(true);
      validatePlacementOnBoard(puzzle, [], c);
    }

    // Internal-wall U-turn prevention on number_rect / freeform_mix
    const uTurnPuzzle = makePuzzle({
      id: 'uturn-guard',
      rows: 2,
      cols: 2,
      walls: ['v:0,0'],
      clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
      rule: { type: 'freeform_mix', variant: 'area_freeform' }
    });
    expect(findCandidatePlacementsForClueCell(uTurnPuzzle, [], { r: 0, c: 0 })).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/*  4. Performance Budget (< 5ms on 9x9)                                      */
/* -------------------------------------------------------------------------- */

describe('shapeSuggestions performance: < 5ms budget on 9x9 master boards', () => {
  it('executes extractSuggestedShapes, findCandidatePlacementsForShape, and findCandidatePlacementsForClueCell strictly under 5ms on 9x9 boards', () => {
    const rules = ['number_rect', 'freeform_mix', 'star', 'sun_moon'] as const;
    const boards = rules.map((ruleType, idx) =>
      generatePuzzle({
        id: `perf-9x9-${ruleType}`,
        ruleType,
        difficulty: 'master',
        rows: 9,
        cols: 9,
        allowWalls: true,
        seed: 77100 + idx * 97
      })
    );

    // Warmup JIT across all clue kinds and shape paths
    for (const p of boards) {
      const items = extractSuggestedShapes(p, []);
      if (items[0]) {
        findCandidatePlacementsForShape(p, [], items[0].template.cells, items[0].allowFlip, 24);
      }
      const warmedKinds = new Set<Clue['kind']>();
      for (const cl of p.clues) {
        if (warmedKinds.has(cl.kind)) continue;
        warmedKinds.add(cl.kind);
        findCandidatePlacementsForClueCell(p, [], { r: cl.r, c: cl.c }, 24);
      }
    }

    const measureMedianMs = <T>(fn: () => T, runs = 5): { result: T; medianMs: number } => {
      const times: number[] = [];
      let result!: T;
      for (let i = 0; i < runs; i++) {
        const start = performance.now();
        result = fn();
        times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      return { result, medianMs: times[Math.floor(runs / 2)] };
    };

    for (const puzzle of boards) {
      const { result: items, medianMs: extractMs } = measureMedianMs(() => extractSuggestedShapes(puzzle, []));
      expect(extractMs, `extractSuggestedShapes(${puzzle.rule.type}) median took ${extractMs.toFixed(2)}ms`).toBeLessThan(5);
      expect(items.length).toBeGreaterThan(0);

      // Cold path (fresh puzzle object bypassing WeakMap cache) also stays strictly < 5ms
      const { medianMs: coldMs } = measureMedianMs(() =>
        extractSuggestedShapes({ ...puzzle, solution: puzzle.solution.slice() }, [])
      );
      expect(coldMs, `cold extractSuggestedShapes(${puzzle.rule.type}) median took ${coldMs.toFixed(2)}ms`).toBeLessThan(5);

      for (const item of items.slice(0, 3)) {
        const { result: cands, medianMs: shapeMs } = measureMedianMs(() =>
          findCandidatePlacementsForShape(puzzle, [], item.template.cells, item.allowFlip, 24)
        );
        expect(
          shapeMs,
          `findCandidatePlacementsForShape(${puzzle.rule.type}, ${item.id}) median took ${shapeMs.toFixed(2)}ms`
        ).toBeLessThan(5);
        expect(cands.length).toBeGreaterThan(0);
      }

      // Pick representative clues (number, star, sun, moon) on the 9x9 board
      const kindsSeen = new Set<Clue['kind']>();
      for (const clue of puzzle.clues) {
        if (kindsSeen.has(clue.kind) && kindsSeen.size >= 2) continue;
        kindsSeen.add(clue.kind);
        const { result: clueCands, medianMs: clueMs } = measureMedianMs(() =>
          findCandidatePlacementsForClueCell(puzzle, [], { r: clue.r, c: clue.c }, 24)
        );
        expect(
          clueMs,
          `findCandidatePlacementsForClueCell(${puzzle.rule.type}, ${clue.kind}@${clue.r},${clue.c}) median took ${clueMs.toFixed(2)}ms`
        ).toBeLessThan(5);
        expect(clueCands.length).toBeGreaterThan(0);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/*  5. UI / DOM Integration, Clearing Triggers, 3-Star Safety & Static Checks */
/* -------------------------------------------------------------------------- */

class MockStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

class HtmlMockEl {
  tagName: string;
  children: HtmlMockEl[] = [];
  parent: HtmlMockEl | null = null;
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  classSet = new Set<string>();
  listeners = new Map<string, Array<(e: unknown) => void>>();
  style = {
    props: new Map<string, string>(),
    setProperty: (k: string, v: string) => this.style.props.set(k, v)
  };
  hidden = false;
  disabled = false;
  checked = false;
  type = '';
  value = '';
  scrollLeft = 0;
  videoWidth = 0;
  private _innerHTML = '';
  private _directText = '';
  private _overrideText: string | null = null;

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  get attributes(): Array<{ name: string; value: string }> {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  set textContent(val: string) {
    this._overrideText = String(val);
    this._directText = '';
    this.children = [];
  }
  get textContent(): string {
    if (this._overrideText !== null) return this._overrideText;
    return this._directText + this.children.map((c) => c.textContent).join('');
  }

  get classList() {
    const self = this;
    const syncAttr = () => {
      const joined = [...self.classSet].join(' ');
      if (joined) self.attrs.set('class', joined);
      else self.attrs.delete('class');
    };
    return {
      add(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.add(t));
        syncAttr();
      },
      remove(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.delete(t));
        syncAttr();
      },
      toggle(token: string, force?: boolean) {
        let next: boolean;
        if (force === undefined) {
          if (self.classSet.has(token)) {
            self.classSet.delete(token);
            next = false;
          } else {
            self.classSet.add(token);
            next = true;
          }
        } else {
          if (force) self.classSet.add(token);
          else self.classSet.delete(token);
          next = force;
        }
        syncAttr();
        return next;
      },
      contains(token: string) {
        return self.classSet.has(token);
      }
    };
  }

  set className(val: string) {
    this.classSet = new Set(val.split(/\s+/).filter(Boolean));
    if (val) this.attrs.set('class', val);
    else this.attrs.delete('class');
  }
  get className() {
    return [...this.classSet].join(' ');
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
    if (k === 'hidden') this.hidden = true;
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = String(v);
    }
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
    if (k === 'class') this.classSet.clear();
    if (k === 'hidden') this.hidden = false;
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      delete this.dataset[camel];
    }
  }

  cloneNode(deep = false): HtmlMockEl {
    const copy = new HtmlMockEl(this.tagName);
    for (const [k, v] of this.attrs.entries()) copy.attrs.set(k, v);
    copy.classSet = new Set(this.classSet);
    copy.dataset = { ...this.dataset };
    copy.hidden = this.hidden;
    copy.disabled = this.disabled;
    copy.checked = this.checked;
    copy.value = this.value;
    copy._directText = this._directText;
    copy._overrideText = this._overrideText;
    copy._innerHTML = this._innerHTML;
    if (deep) {
      for (const child of this.children) {
        const childCopy = child.cloneNode(true);
        childCopy.parent = copy;
        copy.children.push(childCopy);
      }
    }
    return copy;
  }

  appendChild(child: HtmlMockEl) {
    child.parent = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }
  click() {
    for (const fn of this.listeners.get('click') ?? []) {
      fn({ target: this, currentTarget: this, preventDefault: () => {}, stopPropagation: () => {} });
    }
  }
  dispatchEvent(type: string, e: unknown = {}) {
    const evt =
      e && typeof e === 'object'
        ? { target: this, currentTarget: this, preventDefault: () => {}, stopPropagation: () => {}, ...e }
        : e;
    for (const fn of this.listeners.get(type) ?? []) {
      fn(evt);
    }
  }
  focus() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 };
  }
  get offsetWidth() {
    return 400;
  }
  load() {}
  play() {
    return Promise.resolve();
  }
  pause() {}

  set innerHTML(html: string) {
    this._innerHTML = html;
    this._overrideText = null;
    this._directText = '';
    this.children = [];
    const voidTags = new Set([
      'input',
      'br',
      'hr',
      'img',
      'meta',
      'link',
      'source',
      'path',
      'circle',
      'rect',
      'line',
      'polygon',
      'stop'
    ]);
    const stack: HtmlMockEl[] = [this];
    const re = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m.index > lastIdx) {
        stack[stack.length - 1]._directText += html.slice(lastIdx, m.index);
      }
      lastIdx = re.lastIndex;
      const full = m[0];
      const tag = m[1].toLowerCase();
      const rawAttrs = m[2] ?? '';
      if (full.startsWith('</')) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const el = new HtmlMockEl(tag);
      const attrRe = /([a-zA-Z0-9:-]+)(?:\s*=\s*"([^"]*)")?/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(rawAttrs)) !== null) {
        const key = am[1];
        if (key === '/') continue;
        el.setAttribute(key, am[2] ?? '');
      }
      stack[stack.length - 1].appendChild(el);
      const selfClosing = rawAttrs.trimEnd().endsWith('/') || voidTags.has(tag);
      if (!selfClosing) {
        stack.push(el);
      }
    }
    if (lastIdx < html.length) {
      stack[stack.length - 1]._directText += html.slice(lastIdx);
    }
  }
  get innerHTML() {
    return this._innerHTML;
  }

  private matchesCompound(sel: string): boolean {
    const s = sel.trim();
    if (!s) return false;
    const attrMatches = [...s.matchAll(/\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]/g)];
    const base = s.replace(/\[[^\]]+\]/g, '');
    if (base.length > 0) {
      const [tagPart, ...clsParts] = base.split('.');
      if (tagPart && this.tagName !== tagPart.toLowerCase()) return false;
      for (const cls of clsParts) {
        if (cls && !this.classSet.has(cls)) return false;
      }
    }
    for (const am of attrMatches) {
      const key = am[1];
      const val = am[2];
      if (!this.attrs.has(key)) return false;
      if (val !== undefined && this.attrs.get(key) !== val) return false;
    }
    return true;
  }

  private matchesSelector(sel: string): boolean {
    const parts = sel.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return false;
    if (!this.matchesCompound(parts[parts.length - 1])) return false;
    let cur: HtmlMockEl | null = this.parent;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (cur && !cur.matchesCompound(parts[i])) {
        cur = cur.parent;
      }
      if (!cur) return false;
      cur = cur.parent;
    }
    return true;
  }

  querySelectorAll(sel: string): HtmlMockEl[] {
    const out: HtmlMockEl[] = [];
    const selectors: string[] = [];
    let cur = '';
    let bracketDepth = 0;
    let inQuotes = false;
    for (let i = 0; i < sel.length; i++) {
      const ch = sel[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes) {
        if (ch === '[') bracketDepth++;
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      }
      if (ch === ',' && !inQuotes && bracketDepth === 0) {
        if (cur.trim()) selectors.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) selectors.push(cur.trim());
    const walk = (node: HtmlMockEl) => {
      for (const c of node.children) {
        if (selectors.some((s) => c.matchesSelector(s))) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel: string): HtmlMockEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

function collectLeafCssRules(css: string): { selector: string; body: string }[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: { selector: string; body: string }[] = [];

  function scan(input: string, start: number, end: number): void {
    let i = start;
    while (i < end) {
      const openIdx = input.indexOf('{', i);
      if (openIdx === -1 || openIdx >= end) break;
      const header = input.slice(i, openIdx).trim();

      let depth = 1;
      let j = openIdx + 1;
      while (j < end && depth > 0) {
        if (input[j] === '{') depth++;
        else if (input[j] === '}') depth--;
        j++;
      }
      const closeIdx = j - 1;
      if (header.startsWith('@media') || header.startsWith('@supports')) {
        scan(input, openIdx + 1, closeIdx);
      } else if (!header.startsWith('@keyframes')) {
        rules.push({ selector: header, body: input.slice(openIdx + 1, closeIdx) });
      }
      i = closeIdx + 1;
    }
  }

  scan(stripped, 0, stripped.length);
  return rules;
}

describe('shapeSuggestions UI / DOM integration, clearing triggers, 3-star safety & static invariants', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;
  const origStorage = (globalThis as { localStorage?: unknown }).localStorage;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = origStorage;
  });

  function installDomAndStorage(seedSave?: Record<string, unknown>) {
    const storage = new MockStorage();
    if (seedSave) {
      storage.setItem('dao_kinh_mau_save_v1', JSON.stringify(seedSave));
    }
    (globalThis as { localStorage?: unknown }).localStorage = storage;
    (globalThis as { document?: unknown }).document = {
      hidden: false,
      createElement: (tag: string) => new HtmlMockEl(tag),
      createElementNS: (_ns: string, tag: string) => new HtmlMockEl(tag),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      setInterval: (cb: () => void, ms: number) => setInterval(cb, ms),
      clearInterval: (id: number) => clearInterval(id)
    };
    return storage;
  }

  function setupBoard(
    puzzle: PuzzleDef,
    opts: {
      playMode?: PlayMode;
      lang?: 'vi' | 'en';
      hintBalance?: number;
      onConsumeHint?: () => void;
      onSolved?: (panes: Pane[]) => void;
    } = {}
  ) {
    installDomAndStorage();
    const container = new HtmlMockEl('div');
    const session = new PuzzleSession(puzzle);
    let hints = opts.hintBalance ?? 5;
    const onConsumeHint = opts.onConsumeHint ?? vi.fn(() => {
      hints = Math.max(0, hints - 1);
    });

    const bv = new BoardView(
      container as unknown as HTMLElement,
      session,
      { ...DEFAULT_SETTINGS, lang: opts.lang ?? 'vi' },
      GLASS_THEMES.jade,
      getStrings(opts.lang ?? 'vi'),
      {
        playMode: opts.playMode,
        initialHintBalance: hints,
        canUseHint: () => hints > 0,
        onConsumeHint,
        onChange: () => {},
        onSolved: opts.onSolved ?? (() => {})
      }
    );

    const cellW = 400 / puzzle.cols;
    const cellH = 400 / puzzle.rows;
    const ptAt = (r: number, c: number) => ({
      clientX: (c + 0.5) * cellW,
      clientY: (r + 0.5) * cellH,
      pointerId: 1
    });

    return {
      bv,
      container,
      session,
      ptAt,
      onConsumeHint,
      getHints: () => hints,
      gridEl: container.querySelector('.glass-grid')!,
      ghostPathEl: container.querySelector('.ghost-preview-shape')!,
      ghostBadgeEl: container.querySelector('.ghost-preview-badge')!,
      toastEl: container.querySelector('.board-toast')!
    };
  }

  it('renders .suggestion-tray for endless, quick_play, and freeform boards, collapses/expands via [data-toggle-suggestions="1"], and upgrades .shape-bank / .quota-bank', () => {
    const numRectPuzzle = makePuzzle({
      id: 'ui-scope-rect',
      rows: 2,
      cols: 3,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 2 },
        { r: 0, c: 1, kind: 'number', value: 4 }
      ],
      rule: { type: 'number_rect' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 1, c: 0 }
        ],
        [
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ]
      ]
    });

    // Campaign number_rect -> NO .suggestion-tray
    const campView = setupBoard(numRectPuzzle, { playMode: 'campaign' });
    expect(campView.container.querySelector('.suggestion-tray')).toBeNull();
    campView.bv.destroy();

    // Endless & quick_play number_rect -> .suggestion-tray default Open, collapses/expands via [data-toggle-suggestions="1"]
    for (const mode of ['endless', 'quick_play'] as const) {
      const view = setupBoard(numRectPuzzle, { playMode: mode });
      const tray = view.container.querySelector('.suggestion-tray')!;
      expect(tray).not.toBeNull();
      expect(tray.classList.contains('is-collapsed')).toBe(false);

      const toggleBtn = view.container.querySelector('[data-toggle-suggestions="1"]')!;
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
      const chipsWrap = view.container.querySelector('.suggestion-tray-chips')!;
      expect(chipsWrap.hidden).toBe(false);

      const chips = view.container.querySelectorAll('[data-suggest-shape]');
      expect(chips).toHaveLength(2);
      expect(chips[0].querySelector('.mini-shape-svg')).not.toBeNull();
      expect(chips[0].textContent).toContain('1×2');
      expect(chips[0].textContent).not.toContain('0/1');
      expect(chips[1].textContent).toContain('2×2');
      expect(chips[1].textContent).not.toContain('0/1');
      expect(view.container.querySelector('.suggestion-chip-count')).toBeNull();
      expect(view.container.querySelector('.shape-chip-count')).toBeNull();
      for (const ch of chips) {
        expect(ch.classList.contains('is-completed')).toBe(false);
        expect(ch.getAttribute('aria-label') ?? '').not.toMatch(/\d+\/\d+/);
      }

      toggleBtn.click();
      expect(view.container.querySelector('.suggestion-tray')!.classList.contains('is-collapsed')).toBe(true);
      expect(view.container.querySelector('[data-toggle-suggestions="1"]')!.getAttribute('aria-expanded')).toBe('false');
      expect(view.container.querySelector('.suggestion-tray-chips')!.hidden).toBe(true);

      view.container.querySelector('[data-toggle-suggestions="1"]')!.click();
      expect(view.container.querySelector('.suggestion-tray')!.classList.contains('is-collapsed')).toBe(false);
      view.bv.destroy();
    }

    // Campaign freeform_mix -> .suggestion-tray renders
    const freeformPuzzle = makePuzzle({
      id: 'ui-scope-ff',
      rows: 2,
      cols: 3,
      clues: [
        { r: 0, c: 0, kind: 'star' },
        { r: 1, c: 2, kind: 'star' }
      ],
      rule: { type: 'star' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 }
        ],
        [
          { r: 0, c: 2 },
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ]
      ]
    });
    const ffView = setupBoard(freeformPuzzle, { playMode: 'campaign' });
    expect(ffView.container.querySelector('.suggestion-tray')).not.toBeNull();
    const ffChips = ffView.container.querySelectorAll('[data-suggest-shape]');
    expect(ffChips.length).toBeGreaterThanOrEqual(2);
    expect(ffChips.some((c) => c.textContent.includes('L3'))).toBe(true);
    expect(ffChips.some((c) => c.textContent.includes('1×3') || c.textContent.includes('I3'))).toBe(true);
    expect(ffView.container.querySelector('.suggestion-chip-count')).toBeNull();
    expect(ffChips.every((c) => !c.classList.contains('is-completed'))).toBe(true);
    ffView.bv.destroy();

    // Upgraded .shape-bank (shape_fixed, one_shape, shape_palette) & .quota-bank (shape_quota)
    const quotaPuzzle = makePuzzle({
      id: 'ui-quota-upgrade',
      rows: 4,
      cols: 4,
      rule: {
        type: 'shape_quota',
        quotas: [
          { template: SHAPE_TEMPLATES.O4, count: 1 },
          { template: SHAPE_TEMPLATES.I4, count: 3 }
        ],
        allowFlip: true
      },
      solution: []
    });
    const qView = setupBoard(quotaPuzzle, { playMode: 'campaign' });
    expect(qView.container.querySelector('.suggestion-tray')).toBeNull();
    const qChips = qView.container.querySelectorAll('.quota-bank [data-suggest-shape]');
    expect(qChips).toHaveLength(2);
    expect(qChips[0].querySelector('.mini-shape-svg')).not.toBeNull();
    expect(qChips[0].textContent).toContain('0/1');
    // Place one O4 -> updates to 1/1 and marks .is-completed / .is-met
    qView.gridEl.dispatchEvent('pointerdown', qView.ptAt(0, 0));
    qView.gridEl.dispatchEvent('pointermove', qView.ptAt(0, 1));
    qView.gridEl.dispatchEvent('pointermove', qView.ptAt(1, 1));
    qView.gridEl.dispatchEvent('pointermove', qView.ptAt(1, 0));
    qView.gridEl.dispatchEvent('pointerup', qView.ptAt(1, 0));
    const updatedO4 = qView.container.querySelector('.quota-bank [data-suggest-shape="O4"]')!;
    expect(updatedO4.textContent).toContain('1/1');
    expect(updatedO4.classList.contains('is-completed') || updatedO4.classList.contains('is-met')).toBe(true);
    qView.bv.destroy();

    const palPuzzle = makePuzzle({
      id: 'ui-pal-upgrade',
      rows: 2,
      cols: 4,
      rule: {
        type: 'shape_palette',
        candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L4],
        allowFlip: true
      },
      solution: []
    });
    const pView = setupBoard(palPuzzle, { playMode: 'campaign' });
    const palChips = pView.container.querySelectorAll('.shape-bank [data-suggest-shape]');
    expect(palChips).toHaveLength(2);
    expect(palChips[0].querySelector('.mini-shape-svg')).not.toBeNull();
    expect(pView.container.querySelector('.shape-chip-count')).toBeNull();
    expect(pView.container.querySelector('.suggestion-chip-count')).toBeNull();
    for (const ch of palChips) {
      expect(ch.classList.contains('is-completed')).toBe(false);
      expect(ch.getAttribute('aria-label') ?? '').not.toMatch(/\d+\/\d+/);
    }
    pView.bv.destroy();
  });

  it('R1 DOM: hides count labels, .is-completed, and aria counts across .suggestion-tray and .shape-bank (vi/en), while preserving .quota-count', () => {
    const o4Cells: Coord[] = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    for (const lang of ['vi', 'en'] as const) {
      const trayView = setupBoard(
        makePuzzle({
          id: `r1-dom-tray-${lang}`,
          rows: 2,
          cols: 4,
          clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
          rule: { type: 'number_rect' },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        { playMode: 'endless', lang }
      );
      trayView.gridEl.dispatchEvent('pointerdown', trayView.ptAt(0, 0));
      trayView.gridEl.dispatchEvent('pointermove', trayView.ptAt(1, 1));
      trayView.gridEl.dispatchEvent('pointerup', trayView.ptAt(1, 1));
      expect(trayView.container.querySelectorAll('.suggestion-chip-count')).toHaveLength(0);
      expect(trayView.container.querySelectorAll('.shape-chip-count')).toHaveLength(0);
      expect(trayView.container.querySelectorAll('.is-completed')).toHaveLength(0);
      for (const ch of trayView.container.querySelectorAll('[data-suggest-shape]')) {
        expect(ch.getAttribute('aria-label') ?? '').not.toMatch(/\d+\/\d+/);
      }
      trayView.bv.destroy();

      const bankView = setupBoard(
        makePuzzle({
          id: `r1-dom-bank-${lang}`,
          rows: 2,
          cols: 4,
          rule: { type: 'shape_palette', candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L4], allowFlip: true },
          solution: [o4Cells, [{ r: 0, c: 2 }, { r: 0, c: 3 }, { r: 1, c: 2 }, { r: 1, c: 3 }]]
        }),
        { playMode: 'campaign', lang }
      );
      bankView.gridEl.dispatchEvent('pointerdown', bankView.ptAt(0, 0));
      bankView.gridEl.dispatchEvent('pointermove', bankView.ptAt(1, 1));
      bankView.gridEl.dispatchEvent('pointerup', bankView.ptAt(1, 1));
      expect(bankView.container.querySelectorAll('.shape-chip-count')).toHaveLength(0);
      expect(bankView.container.querySelectorAll('.suggestion-chip-count')).toHaveLength(0);
      expect(bankView.container.querySelectorAll('.is-completed')).toHaveLength(0);
      for (const ch of bankView.container.querySelectorAll('.shape-bank [data-suggest-shape]')) {
        expect(ch.getAttribute('aria-label') ?? '').not.toMatch(/\d+\/\d+/);
      }
      bankView.bv.destroy();
    }
  });

  it('R2: preserves DOM node identity, horizontal scrollLeft, and .is-selected-chip across collapse/expand, draw, edit/reshape, delete, undo, and redo', () => {
    // 1. .suggestion-tray full lifecycle: collapse/expand, chip tap (valid & 0-cand), draw, select+trim/reshape, delete, undo, redo
    const trayPuzzle = makePuzzle({
      id: 'r2-tray-persist',
      rows: 3,
      cols: 4,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 4 },
        { r: 2, c: 0, kind: 'number', value: 2 }
      ],
      rule: { type: 'number_rect' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ],
        [
          { r: 2, c: 0 },
          { r: 2, c: 1 }
        ]
      ]
    });

    const tv = setupBoard(trayPuzzle, { playMode: 'endless' });
    const scroller = tv.container.querySelector('.suggestion-tray-chips')!;
    const initialChips = tv.container.querySelectorAll('[data-suggest-shape]');
    expect(initialChips.length).toBeGreaterThanOrEqual(2);
    const chipIds = initialChips.map((c) => c.getAttribute('data-suggest-shape')!);

    const assertSameTrayNodes = (label: string) => {
      expect(tv.container.querySelector('.suggestion-tray-chips'), `${label}: scroller ===`).toBe(scroller);
      const currentChips = tv.container.querySelectorAll('[data-suggest-shape]');
      expect(currentChips.length, `${label}: chip count`).toBe(initialChips.length);
      currentChips.forEach((el, idx) => {
        expect(el, `${label}: chip[${idx}] ===`).toBe(initialChips[idx]);
      });
    };

    // Scroll to 140 and notify scroll listener
    scroller.scrollLeft = 140;
    scroller.dispatchEvent('scroll');

    // Tap first chip -> selects chip + renders ghost preview
    const targetChip = initialChips[0];
    const targetId = chipIds[0];
    targetChip.click();
    expect(tv.bv.getSelectedSuggestShapeId()).toBe(targetId);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(tv.bv.hasGhostPreview()).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after chip click');

    // Collapse -> expand preserves DOM identity, scrollLeft === 140, and .is-selected-chip
    tv.container.querySelector('[data-toggle-suggestions="1"]')!.click();
    expect(scroller.hidden).toBe(true);
    tv.container.querySelector('[data-toggle-suggestions="1"]')!.click();
    expect(scroller.hidden).toBe(false);
    expect(scroller.scrollLeft).toBe(140);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    assertSameTrayNodes('after collapse/expand');

    // Draw a 2x2 pane -> ghost preview cleared, .is-selected-chip & scrollLeft preserved
    tv.gridEl.dispatchEvent('pointerdown', tv.ptAt(0, 0));
    tv.gridEl.dispatchEvent('pointermove', tv.ptAt(1, 1));
    tv.gridEl.dispatchEvent('pointerup', tv.ptAt(1, 1));
    expect(tv.session.getPanes()).toHaveLength(1);
    expect(tv.bv.hasGhostPreview()).toBe(false);
    expect(tv.bv.getSelectedSuggestShapeId()).toBe(targetId);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after draw pane');

    // Select pane and trim/reshape (in number_rect, tapping (0,0) trims column 0 -> 1x2) -> scrollLeft & .is-selected-chip preserved
    tv.gridEl.dispatchEvent('pointerdown', tv.ptAt(0, 0));
    tv.gridEl.dispatchEvent('pointerup', tv.ptAt(0, 0));
    expect(tv.session.getSelectedPaneId()).not.toBeNull();
    tv.gridEl.dispatchEvent('pointerdown', tv.ptAt(0, 0));
    tv.gridEl.dispatchEvent('pointerup', tv.ptAt(0, 0));
    expect(tv.session.getPanes()[0].cells).toHaveLength(2);
    expect(tv.bv.hasGhostPreview()).toBe(false);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after trim/reshape');

    // Delete selected pane via edit toolbar delete button -> scrollLeft & .is-selected-chip preserved
    tv.container.querySelector('[data-edit-act="delete"]')!.click();
    expect(tv.session.getPanes()).toHaveLength(0);
    expect(tv.bv.hasGhostPreview()).toBe(false);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after delete pane');

    // Undo & Redo -> scrollLeft & .is-selected-chip preserved, ghost remains cleared
    tv.bv.triggerUndo();
    expect(tv.session.getPanes()).toHaveLength(1);
    expect(tv.bv.hasGhostPreview()).toBe(false);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after triggerUndo');

    tv.bv.triggerRedo();
    expect(tv.session.getPanes()).toHaveLength(0);
    expect(tv.bv.hasGhostPreview()).toBe(false);
    expect(targetChip.classList.contains('is-selected-chip')).toBe(true);
    expect(scroller.scrollLeft).toBe(140);
    assertSameTrayNodes('after triggerRedo');
    tv.bv.destroy();

    // 2. 0-candidate chip tap still sets selectedSuggestShapeId & .is-selected-chip
    const zeroCandView = setupBoard(
      makePuzzle({
        id: 'r2-zero-cand',
        rows: 2,
        cols: 2,
        walls: ['v:0,0', 'h:0,0'],
        clues: [{ r: 0, c: 0, kind: 'number', value: 2 }],
        rule: { type: 'number_rect' },
        solution: [[{ r: 0, c: 0 }, { r: 0, c: 1 }]]
      }),
      { playMode: 'endless' }
    );
    const zChip = zeroCandView.container.querySelector('[data-suggest-shape]')!;
    zChip.click();
    expect(zeroCandView.bv.hasGhostPreview()).toBe(false);
    expect(zeroCandView.bv.getSelectedSuggestShapeId()).toBe(zChip.getAttribute('data-suggest-shape'));
    expect(zChip.classList.contains('is-selected-chip')).toBe(true);
    zeroCandView.bv.destroy();

    // 3. .shape-bank and .quota-bank preserve DOM identity, scrollLeft, and .is-selected-chip across draw/undo/redo
    const bankView = setupBoard(
      makePuzzle({
        id: 'r2-bank-persist',
        rows: 2,
        cols: 4,
        rule: { type: 'shape_palette', candidates: [SHAPE_TEMPLATES.O4, SHAPE_TEMPLATES.L4], allowFlip: true },
        solution: []
      }),
      { playMode: 'campaign' }
    );
    const bankScroller = bankView.container.querySelector('.shape-bank')!;
    const bankChips = bankView.container.querySelectorAll('.shape-bank [data-suggest-shape]');
    bankScroller.scrollLeft = 140;
    bankScroller.dispatchEvent('scroll');
    bankChips[1].click();
    expect(bankChips[1].classList.contains('is-selected-chip')).toBe(true);

    bankView.gridEl.dispatchEvent('pointerdown', bankView.ptAt(0, 0));
    bankView.gridEl.dispatchEvent('pointermove', bankView.ptAt(1, 1));
    bankView.gridEl.dispatchEvent('pointerup', bankView.ptAt(1, 1));
    expect(bankView.bv.hasGhostPreview()).toBe(false);
    expect(bankView.container.querySelector('.shape-bank')).toBe(bankScroller);
    expect(bankView.container.querySelectorAll('.shape-bank [data-suggest-shape]')[1]).toBe(bankChips[1]);
    expect(bankChips[1].classList.contains('is-selected-chip')).toBe(true);
    expect(bankScroller.scrollLeft).toBe(140);

    bankView.bv.triggerUndo();
    expect(bankScroller.scrollLeft).toBe(140);
    expect(bankChips[1].classList.contains('is-selected-chip')).toBe(true);
    bankView.bv.triggerRedo();
    expect(bankScroller.scrollLeft).toBe(140);
    expect(bankChips[1].classList.contains('is-selected-chip')).toBe(true);
    bankView.bv.destroy();

    const quotaView = setupBoard(
      makePuzzle({
        id: 'r2-quota-persist',
        rows: 4,
        cols: 4,
        rule: {
          type: 'shape_quota',
          quotas: [
            { template: SHAPE_TEMPLATES.O4, count: 1 },
            { template: SHAPE_TEMPLATES.I4, count: 3 }
          ],
          allowFlip: true
        },
        solution: []
      }),
      { playMode: 'campaign' }
    );
    const quotaScroller = quotaView.container.querySelector('.quota-bank')!;
    const quotaChips = quotaView.container.querySelectorAll('.quota-bank [data-suggest-shape]');
    quotaScroller.scrollLeft = 140;
    quotaScroller.dispatchEvent('scroll');
    quotaChips[0].click();
    expect(quotaChips[0].classList.contains('is-selected-chip')).toBe(true);

    quotaView.gridEl.dispatchEvent('pointerdown', quotaView.ptAt(0, 0));
    quotaView.gridEl.dispatchEvent('pointermove', quotaView.ptAt(1, 1));
    quotaView.gridEl.dispatchEvent('pointerup', quotaView.ptAt(1, 1));
    expect(quotaView.container.querySelector('.quota-bank')).toBe(quotaScroller);
    expect(quotaView.container.querySelectorAll('.quota-bank [data-suggest-shape]')[0]).toBe(quotaChips[0]);
    expect(quotaChips[0].classList.contains('is-selected-chip')).toBe(true);
    expect(quotaScroller.scrollLeft).toBe(140);
    quotaView.bv.triggerUndo();
    expect(quotaScroller.scrollLeft).toBe(140);
    quotaView.bv.triggerRedo();
    expect(quotaScroller.scrollLeft).toBe(140);
    quotaView.bv.destroy();

    // 4. Switching to another puzzle (puzzle.id change) resets trayScrollLeft and selectedSuggestShapeId
    installDomAndStorage({ tutorialSeen: true });
    const appRoot = new HtmlMockEl('div');
    const app = new GlassIsleApp(appRoot as unknown as HTMLElement, new SaveStore());
    appRoot.querySelector('[data-nav="endless"]')!.click();
    appRoot.querySelector('[data-rule="freeform_mix"]')!.click();
    appRoot.querySelector('[data-size="4x4"]')!.click();
    appRoot.querySelector('[data-start-endless="1"]')!.click();

    const bv1 = app.getBoardView()!;
    const s1 = appRoot.querySelector('.suggestion-tray-chips')!;
    const ch1 = appRoot.querySelector('[data-suggest-shape]')!;
    s1.scrollLeft = 140;
    s1.dispatchEvent('scroll');
    ch1.click();
    expect(bv1.getSelectedSuggestShapeId()).toBeTruthy();

    // Navigate back and start a different puzzle -> fresh scrollLeft === 0 and selectedSuggestShapeId === null
    appRoot.querySelector('[data-back-play="1"]')!.click();
    appRoot.querySelector('[data-rule="star"]')!.click();
    appRoot.querySelector('[data-start-endless="1"]')!.click();
    const bv2 = app.getBoardView()!;
    const s2 = appRoot.querySelector('.suggestion-tray-chips')!;
    expect(bv2.getSelectedSuggestShapeId()).toBeNull();
    expect(s2.scrollLeft).toBe(0);
    expect(appRoot.querySelector('.is-selected-chip')).toBeNull();
    app.destroy();
  });

  it('cycles .ghost-preview-shape & .ghost-preview-badge on chip tap and unplaced Clue tap, while preserving explicit 1x1 placement', () => {
    const puzzle = makePuzzle({
      id: 'ui-ghost-cycle',
      rows: 3,
      cols: 3,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 1 },
        { r: 0, c: 2, kind: 'star' },
        { r: 2, c: 0, kind: 'star' }
      ],
      rule: { type: 'freeform_mix', variant: 'hybrid_clues' },
      solution: [
        [{ r: 0, c: 0 }],
        [
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ],
        [
          { r: 1, c: 0 },
          { r: 2, c: 0 },
          { r: 2, c: 1 },
          { r: 2, c: 2 }
        ]
      ]
    });

    const view = setupBoard(puzzle, { playMode: 'campaign' });
    const strings = getStrings('vi');

    // 1. Tap suggestion chip -> renders .ghost-preview-shape & cycles 1/N -> 2/N
    const chips = view.container.querySelectorAll('[data-suggest-shape]');
    expect(chips.length).toBeGreaterThanOrEqual(2);
    const largeChip = chips.find((ch) => ch.getAttribute('data-suggest-shape') !== '1,1' && ch.textContent.includes('4')) ?? chips[chips.length - 1];
    const largeChipId = largeChip.getAttribute('data-suggest-shape')!;

    largeChip.click();
    expect(view.bv.hasGhostPreview()).toBe(true);
    expect(view.ghostPathEl.classList.contains('is-visible')).toBe(true);
    expect(view.ghostPathEl.getAttribute('d')).toBeTruthy();
    expect(view.ghostBadgeEl.hidden).toBe(false);
    const firstBadge = view.ghostBadgeEl.textContent;
    expect(firstBadge).toMatch(/^1\/\d+$/);
    const totalN = Number(firstBadge.split('/')[1]);
    const firstPath = view.ghostPathEl.getAttribute('d');

    if (totalN >= 2) {
      view.container.querySelector(`[data-suggest-shape="${largeChipId}"]`)!.click();
      expect(view.ghostBadgeEl.textContent).toBe(strings.ghostPreviewBadge(2, totalN));
      expect(view.ghostPathEl.getAttribute('d')).not.toBe(firstPath);
    }

    // 2. Tap unplaced star clue in freeform_mix -> triggers Ghost Preview (does NOT place 1x1!)
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 2));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 2));
    expect(view.session.getPanes()).toHaveLength(0);
    expect(view.bv.hasGhostPreview()).toBe(true);
    expect(view.ghostPathEl.classList.contains('is-visible')).toBe(true);
    expect(view.ghostBadgeEl.textContent).toMatch(/^1\/\d+$/);
    const cluePath1 = view.ghostPathEl.getAttribute('d');
    const clueN = Number(view.ghostBadgeEl.textContent.split('/')[1]);

    if (clueN >= 2) {
      view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 2));
      view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 2));
      expect(view.ghostBadgeEl.textContent).toBe(strings.ghostPreviewBadge(2, clueN));
      expect(view.ghostPathEl.getAttribute('d')).not.toBe(cluePath1);
    }

    // 3. Tap explicit 1x1 number clue (0,0) -> clears ghost and places 1x1 pane!
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 0));
    expect(view.bv.hasGhostPreview()).toBe(false);
    expect(view.session.getPanes()).toHaveLength(1);
    expect(view.session.getPanes()[0].cells).toEqual([{ r: 0, c: 0 }]);
    view.bv.destroy();

    // 4. Star rule WITHOUT pieceSize triggers ghost preview on tap; WITH pieceSize: 1 places 1x1
    const starNoSize = setupBoard(
      makePuzzle({
        id: 'star-nosize',
        rows: 2,
        cols: 2,
        clues: [{ r: 0, c: 0, kind: 'star' }],
        rule: { type: 'star' },
        solution: [[{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }]]
      }),
      { playMode: 'campaign' }
    );
    starNoSize.gridEl.dispatchEvent('pointerdown', starNoSize.ptAt(0, 0));
    starNoSize.gridEl.dispatchEvent('pointerup', starNoSize.ptAt(0, 0));
    expect(starNoSize.session.getPanes()).toHaveLength(0);
    expect(starNoSize.bv.hasGhostPreview()).toBe(true);
    starNoSize.bv.destroy();

    const starOne = setupBoard(
      makePuzzle({
        id: 'star-one',
        rows: 1,
        cols: 2,
        clues: [
          { r: 0, c: 0, kind: 'star' },
          { r: 0, c: 1, kind: 'star' }
        ],
        rule: { type: 'star', pieceSize: 1 },
        solution: [[{ r: 0, c: 0 }], [{ r: 0, c: 1 }]]
      }),
      { playMode: 'campaign' }
    );
    starOne.gridEl.dispatchEvent('pointerdown', starOne.ptAt(0, 0));
    starOne.gridEl.dispatchEvent('pointerup', starOne.ptAt(0, 0));
    expect(starOne.session.getPanes()).toHaveLength(1);
    expect(starOne.bv.hasGhostPreview()).toBe(false);
    starOne.bv.destroy();
  });

  it('clears ghost preview on pointermove drag, place/select/lock/delete pane, setNoteMode, undo, redo, clear, hint, destroy, and stays free & 3-star safe', () => {
    vi.useFakeTimers();
    const puzzle = makePuzzle({
      id: 'ui-clear-triggers',
      rows: 2,
      cols: 4,
      clues: [
        { r: 0, c: 0, kind: 'number', value: 4 },
        { r: 0, c: 2, kind: 'number', value: 4 }
      ],
      rule: { type: 'number_rect' },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ],
        [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ]
      ]
    });

    const view = setupBoard(puzzle, { playMode: 'endless', hintBalance: 5 });

    const assertCleared = (label: string) => {
      expect(view.bv.hasGhostPreview(), `${label}: hasGhostPreview`).toBe(false);
      expect(view.ghostPathEl.classList.contains('is-visible'), `${label}: .is-visible`).toBe(false);
      expect(view.ghostPathEl.getAttribute('d'), `${label}: d`).toBe('');
      expect(view.ghostBadgeEl.hidden, `${label}: badge hidden`).toBe(true);
    };

    const activateChipGhost = () => {
      view.container.querySelector('[data-suggest-shape]')!.click();
      expect(view.bv.hasGhostPreview()).toBe(true);
    };

    // Free & 3-star safe check: repeated cycling consumes 0 hints and mutates 0 panes
    for (let i = 0; i < 4; i++) {
      view.container.querySelector('[data-suggest-shape]')!.click();
    }
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 0));
    expect(view.onConsumeHint).not.toHaveBeenCalled();
    expect(view.getHints()).toBe(5);
    expect(view.session.getPanes()).toHaveLength(0);
    expect(computePuzzleStars({ usedHintCount: 0, elapsedSec: 10, parTimeSec: 30 })).toBe(3);

    // 1. pointermove drag clears ghost
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    expect(view.bv.hasGhostPreview()).toBe(true); // pointerdown alone hasn't dragged yet
    view.gridEl.dispatchEvent('pointermove', view.ptAt(1, 1));
    assertCleared('pointermove drag');
    view.gridEl.dispatchEvent('pointerup', view.ptAt(1, 1)); // places 2x2 pane #1
    expect(view.session.getPanes()).toHaveLength(1);

    // 2. Tap unlocked pane to select -> clears ghost
    activateChipGhost();
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 0));
    assertCleared('select pane');
    expect(view.session.getSelectedPaneId()).not.toBeNull();

    // 3. Long-press lock while ghost active -> clears ghost; tapping locked pane -> clears ghost
    activateChipGhost();
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    vi.advanceTimersByTime(325);
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 0));
    assertCleared('long-press lock pane');
    expect(view.session.isPaneLocked(view.session.getPanes()[0].id)).toBe(true);
    activateChipGhost();
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 0));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(0, 0));
    assertCleared('tap locked pane');
    view.session.setPaneLocked(view.session.getPanes()[0].id, false);
    view.bv.updateBoard();

    // 4. setNoteMode -> clears ghost
    activateChipGhost();
    view.bv.setNoteMode(true);
    assertCleared('setNoteMode(true)');
    view.bv.setNoteMode(false);

    // 5. triggerUndo & triggerRedo -> clear ghost
    activateChipGhost();
    view.bv.triggerUndo();
    assertCleared('triggerUndo');
    activateChipGhost();
    view.bv.triggerRedo();
    assertCleared('triggerRedo');

    // 6. triggerClear -> clears ghost
    activateChipGhost();
    view.bv.triggerClear();
    assertCleared('triggerClear');

    // 7. triggerHint -> clears ghost (and DOES consume 1 hint here, unlike free preview)
    activateChipGhost();
    view.bv.triggerHint();
    assertCleared('triggerHint');
    expect(view.onConsumeHint).toHaveBeenCalledTimes(1);

    // 8. Ghost when 0 candidates remain (2x2 already filled everything except 1x2? Let's place second 2x2 and check toast)
    view.gridEl.dispatchEvent('pointerdown', view.ptAt(0, 2));
    view.gridEl.dispatchEvent('pointermove', view.ptAt(1, 3));
    view.gridEl.dispatchEvent('pointerup', view.ptAt(1, 3));
    // Board is now full (solvedFired becomes true on syncAfterEdit) -> destroy clears any ghost
    view.bv.destroy();

    // 8. 0-candidate chip & 0-candidate clue show appropriate toasts without consuming hints
    const zeroView = setupBoard(
      makePuzzle({
        id: 'ui-zero-cand',
        rows: 2,
        cols: 2,
        walls: ['v:0,0', 'h:0,0'],
        clues: [{ r: 0, c: 0, kind: 'number', value: 2 }],
        rule: { type: 'number_rect' },
        solution: [
          [
            { r: 0, c: 0 },
            { r: 0, c: 1 }
          ]
        ]
      }),
      { playMode: 'endless' }
    );
    zeroView.container.querySelector('[data-suggest-shape]')!.click();
    expect(zeroView.bv.hasGhostPreview()).toBe(false);
    expect(zeroView.toastEl.textContent).toBe(getStrings('vi').ghostNoCandidateToast);
    zeroView.gridEl.dispatchEvent('pointerdown', zeroView.ptAt(0, 0));
    zeroView.gridEl.dispatchEvent('pointerup', zeroView.ptAt(0, 0));
    expect(zeroView.bv.hasGhostPreview()).toBe(false);
    expect(zeroView.toastEl.textContent).toBe(getStrings('vi').ghostClueNoCandidateToast);
    zeroView.bv.destroy();

    // Verify destroy() clears active ghost cleanly
    const destroyView = setupBoard(puzzle, { playMode: 'endless' });
    destroyView.container.querySelector('[data-suggest-shape]')!.click();
    expect(destroyView.bv.hasGhostPreview()).toBe(true);
    destroyView.bv.destroy();
    expect(destroyView.bv.hasGhostPreview()).toBe(false);
  });

  it('integrates with GlassIsleApp: passes playMode, clears ghost on handleSystemBack() and [data-back-play="1"], and preserves 3-star win', () => {
    vi.useFakeTimers();
    const storage = installDomAndStorage({ tutorialSeen: true });
    const root = new HtmlMockEl('div');
    const store = new SaveStore();
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // Navigate to Endless -> select number_rect + 4x4 -> Start
    root.querySelector('[data-nav="endless"]')!.click();
    root.querySelector('[data-rule="number_rect"]')!.click();
    root.querySelector('[data-size="4x4"]')!.click();
    root.querySelector('[data-start-endless="1"]')!.click();

    expect(root.querySelector('.screen-play')).not.toBeNull();
    // playMode: 'endless' must render .suggestion-tray even for number_rect
    expect(root.querySelector('.suggestion-tray')).not.toBeNull();

    const bv = app.getBoardView()!;
    const firstChip = root.querySelector('[data-suggest-shape]')!;
    const hintsBefore = store.getHintBalance();
    firstChip.click();
    expect(bv.hasGhostPreview()).toBe(true);
    expect(store.getHintBalance()).toBe(hintsBefore);

    // handleSystemBack() clears ghost preview first and keeps user on Play screen
    expect(app.handleSystemBack()).toBe(true);
    expect(bv.hasGhostPreview()).toBe(false);
    expect(root.querySelector('.screen-play')).not.toBeNull();

    // Activate ghost again, then click [data-back-play="1"] -> clears ghost and goes back
    root.querySelector('[data-suggest-shape]')!.click();
    expect(bv.hasGhostPreview()).toBe(true);
    root.querySelector('[data-back-play="1"]')!.click();
    expect(bv.hasGhostPreview()).toBe(false);
    expect(root.querySelector('.screen-play')).toBeNull();

    // Campaign number_rect board (shore-1-1) does NOT show .suggestion-tray, and previewing on clue stays 3-star
    root.querySelector('[data-back="home"]')!.click();
    root.querySelector('[data-nav="shores"]')!.click();
    root.querySelector('[data-shore-id="1"]')!.click();
    root.querySelector('.arch-pane[data-puzzle-id="shore-1-1"]')!.click();

    const p1 = CAMPAIGN_SHORES[0].puzzles[0];
    expect(root.querySelector('.suggestion-tray')).toBeNull();
    const bvCamp = app.getBoardView()!;
    const campGrid = root.querySelector('.glass-grid')!;
    const previewClue = p1.clues.find((c) => c.kind !== 'number' || c.value > 1);
    const cellW = 400 / p1.cols;
    const cellH = 400 / p1.rows;
    if (previewClue) {
      campGrid.dispatchEvent('pointerdown', {
        clientX: (previewClue.c + 0.5) * cellW,
        clientY: (previewClue.r + 0.5) * cellH,
        pointerId: 1
      });
      campGrid.dispatchEvent('pointerup', {
        clientX: (previewClue.c + 0.5) * cellW,
        clientY: (previewClue.r + 0.5) * cellH,
        pointerId: 1
      });
      expect(bvCamp.hasGhostPreview()).toBe(true);
    }
    expect(store.getHintBalance()).toBe(hintsBefore);

    // Solve shore-1-1 cleanly via drag gestures -> must award 3 stars
    for (const group of p1.solution) {
      const minR = Math.min(...group.map((c) => c.r));
      const maxR = Math.max(...group.map((c) => c.r));
      const minC = Math.min(...group.map((c) => c.c));
      const maxC = Math.max(...group.map((c) => c.c));
      campGrid.dispatchEvent('pointerdown', {
        clientX: (minC + 0.5) * cellW,
        clientY: (minR + 0.5) * cellH,
        pointerId: 2
      });
      if (maxR !== minR || maxC !== minC) {
        campGrid.dispatchEvent('pointermove', {
          clientX: (maxC + 0.5) * cellW,
          clientY: (maxR + 0.5) * cellH,
          pointerId: 2
        });
      }
      campGrid.dispatchEvent('pointerup', {
        clientX: (maxC + 0.5) * cellW,
        clientY: (maxR + 0.5) * cellH,
        pointerId: 2
      });
    }
    vi.advanceTimersByTime(650);
    expect(store.getPuzzleStars('shore-1-1')).toBe(3);
    expect(root.querySelectorAll('.win-star-icon.is-earned')).toHaveLength(3);
    expect(storage.getItem('dao_kinh_mau_save_v1')).toBeTruthy();

    void bvCamp;
    app.destroy();
  });

  it('enforces static invariants across shapeSuggestions.ts, strings.ts, and styles.css', () => {
    const coreSrc = readFileSync(resolve(process.cwd(), 'src/core/shapeSuggestions.ts'), 'utf8');
    expect(coreSrc).not.toMatch(/\b(window|document|HTMLElement|SVGElement)\b/);
    expect(coreSrc).not.toContain('@capacitor');

    const stringsSrc = readFileSync(resolve(process.cwd(), 'src/i18n/strings.ts'), 'utf8');
    expect(stringsSrc).not.toMatch(EMOJI_PATTERN);
    for (const lang of ['vi', 'en'] as const) {
      const s = getStrings(lang);
      expect(s.suggestionTrayTitle).toBeTruthy();
      expect(s.suggestionTrayCollapse).toBeTruthy();
      expect(s.suggestionTrayExpand).toBeTruthy();
      expect(typeof s.suggestionChipAria).toBe('function');
      expect(s.ghostPreviewBadge(1, 4)).toBe('1/4');
      expect(s.ghostNoCandidateToast).not.toMatch(EMOJI_PATTERN);
      expect(s.ghostClueNoCandidateToast).not.toMatch(EMOJI_PATTERN);
    }

    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
    const rules = collectLeafCssRules(css);

    // backdrop-filter ONLY on .top-bar, .win-overlay, .modal-backdrop
    const allowedBackdrop = ['.top-bar', '.win-overlay', '.modal-backdrop'];
    for (const r of rules) {
      const matches = [...r.body.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;]+)/gi)];
      const hasActive = matches.some((m) => m[1].trim().toLowerCase() !== 'none');
      if (hasActive) {
        for (const part of r.selector.split(',').map((p) => p.trim())) {
          expect(allowedBackdrop.some((a) => part === a || part.endsWith(` ${a}`))).toBe(true);
        }
      }
    }

    // touch-action: none ONLY on .glass-grid-wrap
    const touchNoneRules = rules.filter((r) => /touch-action\s*:\s*none\b/i.test(r.body));
    expect(touchNoneRules).toHaveLength(1);
    expect(touchNoneRules[0].selector.trim()).toBe('.glass-grid-wrap');

    // @keyframes only animate transform/opacity & includes ghostPreviewPulse
    const keyframeBlocks = [...css.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)\s*\{([\s\S]*?\})\s*\}/g)];
    expect(keyframeBlocks.some((m) => m[1] === 'ghostPreviewPulse')).toBe(true);
    for (const m of keyframeBlocks) {
      expect(m[2]).not.toMatch(/\b(width|height|top|left|right|bottom|filter)\s*:/i);
    }

    // Reduced motion disables ghost animation & responsive 360x640 query present
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)[\s\S]*\.ghost-preview-shape\.is-visible/);
    expect(css).toMatch(/@media\s*\(\s*max-width\s*:\s*380px\s*\)\s*,\s*\(\s*max-height\s*:\s*700px\s*\)/);
    expect(css).toContain('.suggestion-tray');
    expect(css).toContain('.ghost-preview-shape');

    // R3 CSS invariants: .is-selected-chip present for all 3 chip kinds, count/non-quota completion selectors removed
    expect(css).toContain('.suggestion-chip.is-selected-chip');
    expect(css).toContain('.shape-chip.is-selected-chip');
    expect(css).toContain('.quota-chip.is-selected-chip');
    expect(css).not.toContain('.shape-chip-count');
    expect(css).not.toContain('.suggestion-chip-count');
    expect(css).not.toContain('.suggestion-chip.is-completed');
    expect(css).not.toContain('.shape-chip.is-completed');
    expect(css).not.toMatch(EMOJI_PATTERN);
  });
});
