import { describe, expect, it } from 'vitest';
import { evaluateBoard } from '../src/core/evaluator';
import { SHAPE_TEMPLATES } from '../src/core/shapes';
import type { Pane, PuzzleDef } from '../src/core/types';

describe('Slice B: Rule Cards & Board Evaluation', () => {
  it('validates number_rect rule and rejects L-shape or wrong area or internal wall straddle', () => {
    const puzzle: PuzzleDef = {
      id: 'test-num',
      titleVi: 'Test',
      titleEn: 'Test',
      rows: 2,
      cols: 3,
      walls: ['v:0,0'],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 2 },
        { r: 0, c: 2, kind: 'number', value: 4 }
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
    };

    // Valid solved placement
    const validPanes: Pane[] = [
      { id: 'p1', colorIndex: 0, cells: puzzle.solution[0] },
      { id: 'p2', colorIndex: 1, cells: puzzle.solution[1] }
    ];
    const okEval = evaluateBoard(puzzle, validPanes);
    expect(okEval.paneStatuses.p1.valid).toBe(true);
    expect(okEval.paneStatuses.p2.valid).toBe(true);
    expect(okEval.isSolved).toBe(true);

    // Invalid U-turn 2x2 straddling wall v:0,0
    const badPanes: Pane[] = [
      {
        id: 'bad',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      }
    ];
    const badEval = evaluateBoard(puzzle, badPanes);
    expect(badEval.paneStatuses.bad.valid).toBe(false);
    expect(badEval.isSolved).toBe(false);
  });

  it('validates shape_fixed with rotation and flip support', () => {
    const puzzle: PuzzleDef = {
      id: 'test-l4',
      titleVi: 'L4',
      titleEn: 'L4',
      rows: 2,
      cols: 4,
      walls: [],
      clues: [],
      rule: { type: 'shape_fixed', template: SHAPE_TEMPLATES.L4, allowFlip: true },
      solution: [
        [
          { r: 0, c: 0 },
          { r: 1, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 }
        ],
        [
          { r: 1, c: 1 },
          { r: 1, c: 2 },
          { r: 1, c: 3 },
          { r: 0, c: 3 }
        ]
      ]
    };

    const res = evaluateBoard(puzzle, [
      { id: 'a', colorIndex: 0, cells: puzzle.solution[0] },
      { id: 'b', colorIndex: 1, cells: puzzle.solution[1] }
    ]);
    expect(res.paneStatuses.a.valid).toBe(true);
    expect(res.paneStatuses.b.valid).toBe(true);
    expect(res.isSolved).toBe(true);
  });

  it('validates one_shape rule: narrows activeCandidateIds and flags conflict X when two Panes disagree', () => {
    const puzzle: PuzzleDef = {
      id: 'test-one-shape',
      titleVi: 'One Shape',
      titleEn: 'One Shape',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [],
      rule: {
        type: 'one_shape',
        candidates: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.O4],
        allowFlip: true
      },
      solution: []
    };

    // Single L4 pane narrows activeCandidateIds to ['L4']
    const singleEval = evaluateBoard(puzzle, [
      {
        id: 'p1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 1, c: 0 },
          { r: 2, c: 0 },
          { r: 2, c: 1 }
        ]
      }
    ]);
    expect(singleEval.paneStatuses.p1.valid).toBe(true);
    expect(singleEval.activeCandidateIds).toEqual(['L4']);

    // Adding an O4 pane causes global intersection to be empty -> conflict!
    const conflictEval = evaluateBoard(puzzle, [
      {
        id: 'p1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 1, c: 0 },
          { r: 2, c: 0 },
          { r: 2, c: 1 }
        ]
      },
      {
        id: 'p2',
        colorIndex: 1,
        cells: [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 2 },
          { r: 1, c: 3 }
        ]
      }
    ]);
    expect(conflictEval.paneStatuses.p1.valid).toBe(false);
    expect(conflictEval.paneStatuses.p1.reason).toBe('one_shape_conflict');
    expect(conflictEval.paneStatuses.p2.valid).toBe(false);
    expect(conflictEval.activeCandidateIds).toEqual([]);
  });

  it('validates star and sun_moon rules accurately', () => {
    const starPuzzle: PuzzleDef = {
      id: 'test-star',
      titleVi: 'Star',
      titleEn: 'Star',
      rows: 2,
      cols: 3,
      walls: [],
      clues: [
        { r: 0, c: 0, kind: 'star' },
        { r: 1, c: 2, kind: 'star' }
      ],
      rule: { type: 'star', pieceSize: 3 },
      solution: []
    };

    const starEval = evaluateBoard(starPuzzle, [
      {
        id: 's1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 }
        ]
      },
      {
        id: 's2',
        colorIndex: 1,
        cells: [
          { r: 0, c: 2 },
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ]
      }
    ]);
    expect(starEval.isSolved).toBe(true);

    const sunMoonPuzzle: PuzzleDef = {
      id: 'test-sm',
      titleVi: 'SunMoon',
      titleEn: 'SunMoon',
      rows: 2,
      cols: 2,
      walls: [],
      clues: [
        { r: 0, c: 0, kind: 'sun' },
        { r: 0, c: 1, kind: 'moon' }
      ],
      rule: { type: 'sun_moon' },
      solution: []
    };

    const smBad = evaluateBoard(sunMoonPuzzle, [
      { id: 'onlySun', colorIndex: 0, cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }] }
    ]);
    expect(smBad.paneStatuses.onlySun.valid).toBe(false);
    expect(smBad.paneStatuses.onlySun.reason).toBe('missing_sun_moon');

    const smGood = evaluateBoard(sunMoonPuzzle, [
      {
        id: 'all',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 1, c: 0 },
          { r: 1, c: 1 }
        ]
      }
    ]);
    expect(smGood.isSolved).toBe(true);
  });

  it('validates shape_palette rule: allows combining different candidate shapes on one board and rejects shapes outside candidates', () => {
    // 4x5 = 20 cells tiled cleanly by O4 + O4 + T4 + T4 + L4
    const o4TopLeft = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    const o4BottomLeft = [
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 3, c: 0 },
      { r: 3, c: 1 }
    ];
    const t4TopRight = [
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
      { r: 1, c: 3 }
    ];
    const t4BottomRight = [
      { r: 1, c: 4 },
      { r: 2, c: 3 },
      { r: 2, c: 4 },
      { r: 3, c: 4 }
    ];
    const l4Middle = [
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 3, c: 2 },
      { r: 3, c: 3 }
    ];

    const puzzle: PuzzleDef = {
      id: 'test-palette',
      titleVi: 'Palette',
      titleEn: 'Palette',
      rows: 4,
      cols: 5,
      walls: [],
      clues: [],
      rule: {
        type: 'shape_palette',
        candidates: [SHAPE_TEMPLATES.L4, SHAPE_TEMPLATES.T4, SHAPE_TEMPLATES.O4],
        allowFlip: true
      },
      solution: [o4TopLeft, o4BottomLeft, t4TopRight, t4BottomRight, l4Middle]
    };

    const solvedEval = evaluateBoard(puzzle, [
      { id: 'p1', colorIndex: 0, cells: o4TopLeft },
      { id: 'p2', colorIndex: 1, cells: o4BottomLeft },
      { id: 'p3', colorIndex: 2, cells: t4TopRight },
      { id: 'p4', colorIndex: 3, cells: t4BottomRight },
      { id: 'p5', colorIndex: 4, cells: l4Middle }
    ]);
    expect(solvedEval.paneStatuses.p1.valid).toBe(true);
    expect(solvedEval.paneStatuses.p2.valid).toBe(true);
    expect(solvedEval.paneStatuses.p3.valid).toBe(true);
    expect(solvedEval.paneStatuses.p4.valid).toBe(true);
    expect(solvedEval.paneStatuses.p5.valid).toBe(true);
    expect(solvedEval.activeCandidateIds).toEqual(['L4', 'T4', 'O4']);
    expect(solvedEval.isSolved).toBe(true);

    // Shape outside candidates (I4 bar) must be rejected with shape_mismatch
    const mismatchEval = evaluateBoard(puzzle, [
      {
        id: 'bad-i4',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 0, c: 3 }
        ]
      },
      { id: 'ok-o4', colorIndex: 1, cells: o4BottomLeft }
    ]);
    expect(mismatchEval.paneStatuses['bad-i4'].valid).toBe(false);
    expect(mismatchEval.paneStatuses['bad-i4'].reason).toBe('shape_mismatch');
    expect(mismatchEval.paneStatuses['ok-o4'].valid).toBe(true);
    expect(mismatchEval.isSolved).toBe(false);
  });

  it('validates shape_quota rule: tracks quotaCounts, keeps first required valid, flags excess with quota_exceeded, and requires exact quotas', () => {
    const o4A = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    const o4B = [
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 3, c: 0 },
      { r: 3, c: 1 }
    ];
    const o4Extra = [
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 1, c: 2 },
      { r: 1, c: 3 }
    ];
    const t4A = [
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
      { r: 1, c: 3 }
    ];
    const t4B = [
      { r: 1, c: 4 },
      { r: 2, c: 3 },
      { r: 2, c: 4 },
      { r: 3, c: 4 }
    ];
    const l4A = [
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 3, c: 2 },
      { r: 3, c: 3 }
    ];

    const puzzle: PuzzleDef = {
      id: 'test-quota',
      titleVi: 'Quota',
      titleEn: 'Quota',
      rows: 4,
      cols: 5,
      walls: [],
      clues: [],
      rule: {
        type: 'shape_quota',
        quotas: [
          { template: SHAPE_TEMPLATES.O4, count: 2 },
          { template: SHAPE_TEMPLATES.T4, count: 2 },
          { template: SHAPE_TEMPLATES.L4, count: 1 }
        ],
        allowFlip: true
      },
      solution: [o4A, o4B, t4A, t4B, l4A]
    };

    // Partial placement tracks quotaCounts and leaves board unsolved
    const partialEval = evaluateBoard(puzzle, [
      { id: 'q1', colorIndex: 0, cells: o4A },
      { id: 'q2', colorIndex: 1, cells: t4A }
    ]);
    expect(partialEval.quotaCounts).toEqual({
      O4: { placed: 1, required: 2 },
      T4: { placed: 1, required: 2 },
      L4: { placed: 0, required: 1 }
    });
    expect(partialEval.paneStatuses.q1.valid).toBe(true);
    expect(partialEval.paneStatuses.q2.valid).toBe(true);
    expect(partialEval.isSolved).toBe(false);

    // 3rd O4 exceeds required count (2): first 2 stay valid, 3rd flagged quota_exceeded
    const excessEval = evaluateBoard(puzzle, [
      { id: 'o1', colorIndex: 0, cells: o4A },
      { id: 'o2', colorIndex: 1, cells: o4B },
      { id: 'o3', colorIndex: 2, cells: o4Extra }
    ]);
    expect(excessEval.quotaCounts?.O4).toEqual({ placed: 3, required: 2 });
    expect(excessEval.paneStatuses.o1.valid).toBe(true);
    expect(excessEval.paneStatuses.o2.valid).toBe(true);
    expect(excessEval.paneStatuses.o3.valid).toBe(false);
    expect(excessEval.paneStatuses.o3.reason).toBe('quota_exceeded');
    expect(excessEval.isSolved).toBe(false);

    // Exact quotas solve cleanly
    const solvedEval = evaluateBoard(puzzle, [
      { id: 'o1', colorIndex: 0, cells: o4A },
      { id: 'o2', colorIndex: 1, cells: o4B },
      { id: 't1', colorIndex: 2, cells: t4A },
      { id: 't2', colorIndex: 3, cells: t4B },
      { id: 'l1', colorIndex: 4, cells: l4A }
    ]);
    expect(solvedEval.quotaCounts).toEqual({
      O4: { placed: 2, required: 2 },
      T4: { placed: 2, required: 2 },
      L4: { placed: 1, required: 1 }
    });
    expect(solvedEval.isSolved).toBe(true);
  });

  it('validates freeform_mix (area_freeform & hybrid_clues) while rejecting wall straddle, disconnected, and mismatched clues', () => {
    const p1 = [
      { r: 0, c: 0 },
      { r: 1, c: 0 },
      { r: 1, c: 1 }
    ];
    const p2 = [
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 1, c: 2 }
    ];
    const p3 = [
      { r: 1, c: 3 },
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 2, c: 2 },
      { r: 2, c: 3 }
    ];

    // 1. area_freeform variant
    const areaFreeformPuzzle: PuzzleDef = {
      id: 'test-freeform-area',
      titleVi: 'Freeform Area',
      titleEn: 'Freeform Area',
      rows: 3,
      cols: 4,
      walls: ['h:1,0'],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 3 },
        { r: 0, c: 2, kind: 'number', value: 4 },
        { r: 2, c: 1, kind: 'number', value: 5 }
      ],
      rule: { type: 'freeform_mix', variant: 'area_freeform' },
      solution: [p1, p2, p3]
    };

    const areaOk = evaluateBoard(areaFreeformPuzzle, [
      { id: 'a1', colorIndex: 0, cells: p1 },
      { id: 'a2', colorIndex: 1, cells: p2 },
      { id: 'a3', colorIndex: 2, cells: p3 }
    ]);
    expect(areaOk.paneStatuses.a1.valid).toBe(true);
    expect(areaOk.paneStatuses.a2.valid).toBe(true);
    expect(areaOk.paneStatuses.a3.valid).toBe(true);
    expect(areaOk.isSolved).toBe(true);

    // 2. hybrid_clues variant (number + star + sun/moon on same board)
    const hybridPuzzle: PuzzleDef = {
      id: 'test-freeform-hybrid',
      titleVi: 'Hybrid Clues',
      titleEn: 'Hybrid Clues',
      rows: 3,
      cols: 4,
      walls: ['h:1,0'],
      clues: [
        { r: 0, c: 0, kind: 'number', value: 3 },
        { r: 0, c: 2, kind: 'star' },
        { r: 2, c: 0, kind: 'sun' },
        { r: 1, c: 3, kind: 'moon' }
      ],
      rule: { type: 'freeform_mix', variant: 'hybrid_clues' },
      solution: [p1, p2, p3]
    };

    const hybridOk = evaluateBoard(hybridPuzzle, [
      { id: 'h1', colorIndex: 0, cells: p1 },
      { id: 'h2', colorIndex: 1, cells: p2 },
      { id: 'h3', colorIndex: 2, cells: p3 }
    ]);
    expect(hybridOk.paneStatuses.h1.valid).toBe(true);
    expect(hybridOk.paneStatuses.h2.valid).toBe(true);
    expect(hybridOk.paneStatuses.h3.valid).toBe(true);
    expect(hybridOk.isSolved).toBe(true);

    // Reject wall straddle, disconnected, and mismatched clues
    const badEval = evaluateBoard(hybridPuzzle, [
      {
        id: 'straddle',
        colorIndex: 0,
        cells: [
          { r: 1, c: 0 },
          { r: 1, c: 1 },
          { r: 2, c: 1 },
          { r: 2, c: 0 }
        ]
      },
      {
        id: 'disconnected',
        colorIndex: 1,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 3 }
        ]
      },
      {
        id: 'missing-moon',
        colorIndex: 2,
        cells: [
          { r: 2, c: 0 },
          { r: 2, c: 1 }
        ]
      },
      {
        id: 'star-plus-moon',
        colorIndex: 3,
        cells: [
          { r: 0, c: 2 },
          { r: 0, c: 3 },
          { r: 1, c: 3 }
        ]
      },
      {
        id: 'wrong-num-size',
        colorIndex: 4,
        cells: [
          { r: 0, c: 0 },
          { r: 1, c: 0 }
        ]
      },
      {
        id: 'no-clue',
        colorIndex: 5,
        cells: [
          { r: 1, c: 1 },
          { r: 1, c: 2 }
        ]
      }
    ]);
    expect(badEval.paneStatuses.straddle).toEqual({ valid: false, reason: 'wall_straddle' });
    expect(badEval.paneStatuses.disconnected).toEqual({ valid: false, reason: 'disconnected' });
    expect(badEval.paneStatuses['missing-moon']).toEqual({ valid: false, reason: 'missing_sun_moon' });
    expect(badEval.paneStatuses['star-plus-moon']).toEqual({ valid: false, reason: 'too_many_stars' });
    expect(badEval.paneStatuses['wrong-num-size']).toEqual({ valid: false, reason: 'wrong_size' });
    expect(badEval.paneStatuses['no-clue']).toEqual({ valid: false, reason: 'wrong_clue_count' });
    expect(badEval.isSolved).toBe(false);
  });
});
