import { describe, expect, it } from 'vitest';
import { evaluateBoard } from '../src/core/evaluator';
import { generatePuzzle, mulberry32, type Difficulty, type RuleCategory } from '../src/core/generator';
import { describeHintReason } from '../src/core/hintReason';
import { buildPaneSvgPath } from '../src/core/paneGeometry';
import { PuzzleSession, getPuzzleDrawMode } from '../src/core/session';
import {
  coordKey,
  hasNoInternalWall,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls
} from '../src/core/shapes';
import { computePuzzleStars, getParTimeSec } from '../src/core/stars';
import type { Coord, Pane, PuzzleDef } from '../src/core/types';
import { SaveStore } from '../src/storage/saveStore';

const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;

function paneSignature(panes: Pane[]): string {
  return panes
    .map((p) => {
      const cells = p.cells
        .map(coordKey)
        .sort()
        .join(',');
      return `${p.id}:${p.locked ? 'L' : 'U'}:[${cells}]`;
    })
    .sort()
    .join('|');
}

function assertSessionInvariants(session: PuzzleSession): void {
  const puzzle = session.puzzle;
  const wallSet = session.getWallSet();
  const panes = session.getPanes();
  const seen = new Set<string>();

  expect(session.getDrawMode()).toBe(getPuzzleDrawMode(puzzle));
  if (puzzle.rule.type === 'number_rect') {
    expect(session.drawMode).toBe('rect');
  } else if ((puzzle.rule.type === 'star' || puzzle.rule.type === 'sun_moon') && puzzle.rule.rectOnly === true) {
    expect(session.drawMode).toBe('rect');
  } else {
    expect(session.drawMode).toBe('freeform');
  }

  for (const mark of session.getCellMarks()) {
    expect(Number.isInteger(mark.r)).toBe(true);
    expect(Number.isInteger(mark.c)).toBe(true);
    expect(mark.r).toBeGreaterThanOrEqual(0);
    expect(mark.r).toBeLessThan(puzzle.rows);
    expect(mark.c).toBeGreaterThanOrEqual(0);
    expect(mark.c).toBeLessThan(puzzle.cols);
    expect(session.hasCellMark(mark)).toBe(true);
  }

  for (const pane of panes) {
    expect(pane.cells.length).toBeGreaterThanOrEqual(1);
    for (const c of pane.cells) {
      expect(Number.isInteger(c.r)).toBe(true);
      expect(Number.isInteger(c.c)).toBe(true);
      expect(c.r).toBeGreaterThanOrEqual(0);
      expect(c.r).toBeLessThan(puzzle.rows);
      expect(c.c).toBeGreaterThanOrEqual(0);
      expect(c.c).toBeLessThan(puzzle.cols);

      const k = coordKey(c);
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }

    expect(isConnectedRespectingWalls(pane.cells, wallSet)).toBe(true);
    expect(hasNoInternalWall(pane.cells, wallSet)).toBe(true);
    if (session.drawMode === 'rect') {
      expect(isAxisAlignedRectangle(pane.cells, wallSet)).toBe(true);
    }

    const svgPath = buildPaneSvgPath(pane.cells, { cellSize: 100, inset: 3, convexRadius: 16 });
    expect(svgPath.length).toBeGreaterThan(0);
    expect(svgPath).not.toMatch(/NaN|Infinity|undefined/);
  }

  const evalRes = session.evaluate();
  expect(evalRes.totalCells).toBe(puzzle.rows * puzzle.cols);
  expect(evalRes.coveredCount).toBe(seen.size);
  expect(evalRes.coveredCount).toBeGreaterThanOrEqual(0);
  expect(evalRes.coveredCount).toBeLessThanOrEqual(evalRes.totalCells);
  for (const pane of panes) {
    expect(evalRes.paneStatuses[pane.id]).toBeDefined();
  }

  // Also cross-check direct evaluateBoard consistency
  const directEval = evaluateBoard(puzzle, panes);
  expect(directEval.coveredCount).toBe(evalRes.coveredCount);
  expect(directEval.isSolved).toBe(evalRes.isSolved);
}

function assertLockedPreserved(before: Pane[], after: Pane[]): void {
  const afterById = new Map(after.map((p) => [p.id, p]));
  for (const p of before) {
    if (!p.locked) continue;
    const match = afterById.get(p.id);
    expect(match).toBeDefined();
    expect(match!.locked).toBe(true);
    expect(match!.cells.map(coordKey).sort()).toEqual(p.cells.map(coordKey).sort());
  }
}

describe('R5: Stability Fuzz Suite (>= 1,400 Deterministic Operation Sequences)', () => {
  it('maintains 100% invariants across 1,440 seeded random sequences over all 8 rule types, rect/freeform, 4x4..9x9, walls, lock, free-edit, cell marks, undo/redo, hint & SaveStore', () => {
    const rng = mulberry32(20261216);

    const boardConfigs: Array<{
      ruleType: RuleCategory;
      difficulty: Difficulty;
      rows: number;
      cols: number;
      allowWalls: boolean;
      rectOnly?: boolean;
    }> = [
      { ruleType: 'number_rect', difficulty: 'easy', rows: 4, cols: 4, allowWalls: false },
      { ruleType: 'number_rect', difficulty: 'hard', rows: 6, cols: 6, allowWalls: true },
      { ruleType: 'number_rect', difficulty: 'master', rows: 9, cols: 9, allowWalls: true },
      { ruleType: 'shape_fixed', difficulty: 'easy', rows: 4, cols: 4, allowWalls: false },
      { ruleType: 'shape_fixed', difficulty: 'medium', rows: 5, cols: 5, allowWalls: true },
      { ruleType: 'shape_fixed', difficulty: 'master', rows: 8, cols: 8, allowWalls: true },
      { ruleType: 'one_shape', difficulty: 'medium', rows: 4, cols: 6, allowWalls: true },
      { ruleType: 'one_shape', difficulty: 'hard', rows: 6, cols: 6, allowWalls: true },
      { ruleType: 'one_shape', difficulty: 'master', rows: 9, cols: 9, allowWalls: true },
      { ruleType: 'star', difficulty: 'easy', rows: 4, cols: 4, allowWalls: true, rectOnly: false },
      { ruleType: 'star', difficulty: 'medium', rows: 5, cols: 6, allowWalls: true, rectOnly: true },
      { ruleType: 'star', difficulty: 'master', rows: 8, cols: 8, allowWalls: true, rectOnly: false },
      { ruleType: 'sun_moon', difficulty: 'easy', rows: 4, cols: 4, allowWalls: false, rectOnly: false },
      { ruleType: 'sun_moon', difficulty: 'hard', rows: 6, cols: 6, allowWalls: true, rectOnly: true },
      { ruleType: 'sun_moon', difficulty: 'master', rows: 9, cols: 9, allowWalls: true, rectOnly: false },
      { ruleType: 'shape_palette', difficulty: 'easy', rows: 4, cols: 5, allowWalls: false },
      { ruleType: 'shape_palette', difficulty: 'hard', rows: 6, cols: 8, allowWalls: true },
      { ruleType: 'shape_palette', difficulty: 'master', rows: 9, cols: 9, allowWalls: true },
      { ruleType: 'shape_quota', difficulty: 'easy', rows: 4, cols: 4, allowWalls: false },
      { ruleType: 'shape_quota', difficulty: 'medium', rows: 5, cols: 6, allowWalls: true },
      { ruleType: 'shape_quota', difficulty: 'master', rows: 8, cols: 8, allowWalls: true },
      { ruleType: 'freeform_mix', difficulty: 'easy', rows: 4, cols: 4, allowWalls: false },
      { ruleType: 'freeform_mix', difficulty: 'hard', rows: 6, cols: 7, allowWalls: true },
      { ruleType: 'freeform_mix', difficulty: 'master', rows: 9, cols: 9, allowWalls: true }
    ];

    const puzzles: PuzzleDef[] = boardConfigs.map((cfg, i) =>
      generatePuzzle({
        ...cfg,
        id: `fuzz-${i}`,
        seed: 90000 + i * 7919
      })
    );

    const randCell = (p: PuzzleDef): Coord => ({
      r: Math.floor(rng() * p.rows),
      c: Math.floor(rng() * p.cols)
    });

    const store = new SaveStore(undefined, '2026-12-16');
    const TOTAL_SEQUENCES = 1440;
    let totalStepsExecuted = 0;
    let sawRemovedHintReason = false;
    let sawRevealedHintReason = false;

    for (let seq = 0; seq < TOTAL_SEQUENCES; seq++) {
      const puzzle = puzzles[seq % puzzles.length];
      const session = new PuzzleSession(puzzle);

      // Seed 1-2 initial panes on some sequences so edit/lock/trim/hint are exercised immediately
      if (seq % 2 === 0 && puzzle.solution.length > 0) {
        const s0 = puzzle.solution[0];
        if (session.drawMode === 'rect') {
          const minR = Math.min(...s0.map((c) => c.r));
          const maxR = Math.max(...s0.map((c) => c.r));
          const minC = Math.min(...s0.map((c) => c.c));
          const maxC = Math.max(...s0.map((c) => c.c));
          session.startStroke({ r: minR, c: minC });
          session.extendStroke({ r: maxR, c: maxC });
          session.endStroke();
        } else {
          session.applyHint();
        }
      }

      const steps = 4 + Math.floor(rng() * 4);
      for (let step = 0; step < steps; step++) {
        totalStepsExecuted++;
        const op = Math.floor(rng() * 11);
        const beforePanes = session.getPanes();
        const beforeSig = paneSignature(beforePanes);

        switch (op) {
          case 0:
          case 1: {
            // Normal stroke (multi-step drag + endStroke)
            const c0 = randCell(puzzle);
            session.startStroke(c0);
            const drags = 1 + Math.floor(rng() * 4);
            for (let d = 0; d < drags; d++) {
              session.extendStroke(randCell(puzzle));
            }
            const endRes = session.endStroke();
            assertLockedPreserved(beforePanes, session.getPanes());
            if (endRes.action === 'place' || endRes.action === 'delete') {
              const afterSig = paneSignature(session.getPanes());
              expect(session.undo()).toBe(true);
              expect(paneSignature(session.getPanes())).toBe(beforeSig);
              expect(session.redo()).toBe(true);
              expect(paneSignature(session.getPanes())).toBe(afterSig);
            }
            break;
          }

          case 2: {
            // Select pane + reshape drag
            const panes = session.getPanes().filter((p) => !p.locked);
            if (panes.length > 0) {
              const target = panes[Math.floor(rng() * panes.length)];
              expect(session.selectPane(target.id)).toBe(true);
              const anchor = target.cells[Math.floor(rng() * target.cells.length)];
              if (session.startReshapeStroke(anchor)) {
                session.extendReshapeStroke(randCell(puzzle));
                session.extendReshapeStroke(randCell(puzzle));
                const rRes = session.endReshapeStroke();
                assertLockedPreserved(beforePanes, session.getPanes());
                if (rRes.action === 'updated') {
                  const afterSig = paneSignature(session.getPanes());
                  expect(session.undo()).toBe(true);
                  expect(paneSignature(session.getPanes())).toBe(beforeSig);
                  expect(session.redo()).toBe(true);
                  expect(paneSignature(session.getPanes())).toBe(afterSig);
                }
              }
            }
            break;
          }

          case 3: {
            // Select pane + trim edge cell
            const panes = session.getPanes().filter((p) => !p.locked);
            if (panes.length > 0) {
              const target = panes[Math.floor(rng() * panes.length)];
              session.selectPane(target.id);
              const cell = target.cells[Math.floor(rng() * target.cells.length)];
              const trimRes = session.trimSelectedCell(cell);
              assertLockedPreserved(beforePanes, session.getPanes());
              if (trimRes.action === 'trimmed' || trimRes.action === 'deleted') {
                const afterSig = paneSignature(session.getPanes());
                expect(session.undo()).toBe(true);
                expect(paneSignature(session.getPanes())).toBe(beforeSig);
                expect(session.redo()).toBe(true);
                expect(paneSignature(session.getPanes())).toBe(afterSig);
              }
            }
            break;
          }

          case 4: {
            // Toggle lock / unlock
            const panes = session.getPanes();
            if (panes.length > 0) {
              const target = panes[Math.floor(rng() * panes.length)];
              const res = session.togglePaneLock(target.id);
              if (res.changed) {
                expect(session.isPaneLocked(target.id)).toBe(res.locked);
                const afterSig = paneSignature(session.getPanes());
                expect(session.undo()).toBe(true);
                expect(paneSignature(session.getPanes())).toBe(beforeSig);
                expect(session.redo()).toBe(true);
                expect(paneSignature(session.getPanes())).toBe(afterSig);
              }
            }
            break;
          }

          case 5: {
            // Delete selected unlocked pane
            const panes = session.getPanes().filter((p) => !p.locked);
            if (panes.length > 0) {
              const target = panes[Math.floor(rng() * panes.length)];
              session.selectPane(target.id);
              expect(session.deleteSelectedPane()).toBe(true);
              expect(session.getSelectedPaneId()).toBeNull();
              assertLockedPreserved(beforePanes, session.getPanes());
            }
            break;
          }

          case 6: {
            // Clear board (must keep locked panes intact)
            session.clearBoard();
            expect(session.getSelectedPaneId()).toBeNull();
            assertLockedPreserved(beforePanes, session.getPanes());
            expect(session.getPanes().every((p) => p.locked === true)).toBe(true);
            break;
          }

          case 7: {
            // Undo / Redo
            if (rng() < 0.65) {
              session.undo();
            } else {
              session.redo();
            }
            expect(session.getSelectedPaneId()).toBeNull();
            break;
          }

          case 8: {
            // Smart Hint + describeHintReason invariants (using pre-hint panesBefore)
            const panesBefore = session.getPanes();
            const hintRes = session.applyHint();
            expect(session.getSelectedPaneId()).toBeNull();
            const msgVi = describeHintReason(puzzle, panesBefore, hintRes, 'vi');
            const msgEn = describeHintReason(puzzle, panesBefore, hintRes, 'en');
            expect(msgVi.length).toBeGreaterThan(8);
            expect(msgEn.length).toBeGreaterThan(8);
            expect(msgVi).not.toMatch(EMOJI_PATTERN);
            expect(msgEn).not.toMatch(EMOJI_PATTERN);
            if (hintRes.kind === 'removed_invalid') {
              sawRemovedHintReason = true;
            } else if (hintRes.kind === 'revealed_pane') {
              sawRevealedHintReason = true;
            }
            break;
          }

          case 9: {
            // SaveStore draft roundtrip + reload check
            const cur = session.getPanes();
            store.saveDraft(puzzle.id, cur);
            const loaded = store.getValidDraft(puzzle);
            expect(paneSignature(loaded)).toBe(paneSignature(cur));
            break;
          }

          case 10: {
            // Pencil cell marks: toggleCellMark / setCellMark / clearCellMarks invariants
            const target = randCell(puzzle);
            const hasPane = session.getPaneAt(target) !== undefined;
            const wasMarked = session.hasCellMark(target);
            const markRoll = rng();
            if (markRoll < 0.45) {
              const nowMarked = session.toggleCellMark(target);
              if (wasMarked) {
                expect(nowMarked).toBe(false);
                expect(session.hasCellMark(target)).toBe(false);
              } else if (hasPane) {
                expect(nowMarked).toBe(false);
                expect(session.hasCellMark(target)).toBe(false);
              } else {
                expect(nowMarked).toBe(true);
                expect(session.hasCellMark(target)).toBe(true);
              }
            } else if (markRoll < 0.85) {
              const desired = rng() < 0.7;
              const changed = session.setCellMark(target, desired);
              if (desired && hasPane) {
                expect(changed).toBe(false);
                expect(session.hasCellMark(target)).toBe(false);
              } else {
                expect(changed).toBe(desired !== wasMarked);
                expect(session.hasCellMark(target)).toBe(desired);
              }
            } else {
              const hadAny = session.getCellMarks().length > 0;
              const cleared = session.clearCellMarks();
              expect(cleared).toBe(hadAny);
              expect(session.getCellMarks()).toHaveLength(0);
            }
            break;
          }
        }

        assertSessionInvariants(session);
      }
    }

    expect(totalStepsExecuted).toBeGreaterThanOrEqual(TOTAL_SEQUENCES * 4);
    expect(sawRemovedHintReason).toBe(true);
    expect(sawRevealedHintReason).toBe(true);
  });

  it('fuzzes computePuzzleStars, recordDailyQuestProgress, and SaveStore v3 legacy sanitization across 300 deterministic cases', () => {
    const rng = mulberry32(20261217);

    // 1. Fuzz computePuzzleStars + getParTimeSec monotonicity
    const difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'master'];
    for (let i = 0; i < 300; i++) {
      const rows = 3 + Math.floor(rng() * 7);
      const cols = 3 + Math.floor(rng() * 7);
      const difficulty = difficulties[Math.floor(rng() * difficulties.length)];
      const parTimeSec = getParTimeSec({ rows, cols, difficulty });
      expect(parTimeSec).toBeGreaterThanOrEqual(30);

      const hints = Math.floor(rng() * 5);
      const elapsedSec = Math.floor(rng() * (parTimeSec * 2 + 20));
      const stars = computePuzzleStars({ usedHintCount: hints, elapsedSec, parTimeSec });
      expect([1, 2, 3]).toContain(stars);

      // More hints cannot yield strictly higher stars with same timing
      const starsMoreHints = computePuzzleStars({
        usedHintCount: hints + 1,
        elapsedSec,
        parTimeSec
      });
      expect(starsMoreHints).toBeLessThanOrEqual(stars);

      // Faster solve cannot yield strictly lower stars with same hint count
      const starsFaster = computePuzzleStars({
        usedHintCount: hints,
        elapsedSec: Math.max(0, Math.floor(elapsedSec / 2)),
        parTimeSec
      });
      expect(starsFaster).toBeGreaterThanOrEqual(stars);
    }

    // 2. Fuzz SaveStore.recordDailyQuestProgress idempotency & date rollover
    const store = new SaveStore(undefined, '2026-12-01');
    let expectedHints = store.getHintBalance();
    for (let day = 1; day <= 20; day++) {
      const dateStr = `2026-12-${String(day).padStart(2, '0')}`;
      const questsState = store.syncDailyQuests(dateStr);
      expect(questsState.date).toBe(dateStr);
      expect(questsState.claimedIds).toHaveLength(0);

      for (let step = 0; step < 6; step++) {
        const res = store.recordDailyQuestProgress(
          {
            usedHintCount: rng() < 0.6 ? 0 : 1,
            stars: rng() < 0.5 ? 3 : 2,
            difficulty: rng() < 0.5 ? 'hard' : 'easy'
          },
          dateStr
        );
        expectedHints += res.hintsGranted;
        expect(store.getHintBalance()).toBe(expectedHints);
        // No duplicate claimed IDs
        expect(new Set(res.state.claimedIds).size).toBe(res.state.claimedIds.length);
      }
    }

    // 3. Fuzz SaveStore.load() v3 sanitization with legacy customPuzzles & glassblower via localStorage
    const prevStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storageMap = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        get length() {
          return storageMap.size;
        },
        clear: () => storageMap.clear(),
        getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
        key: (idx: number) => [...storageMap.keys()][idx] ?? null,
        removeItem: (k: string) => storageMap.delete(k),
        setItem: (k: string, v: string) => storageMap.set(k, String(v))
      }
    });

    try {
      for (let i = 0; i < 40; i++) {
        const legacyPayload = {
          solvedIds: [`shore-1-${(i % 15) + 1}`, '', 123],
          unlockedAchievements: ['first_light', 'glassblower', 'unknown_ach'],
          puzzleStars: {
            'shore-1-1': ((i % 3) + 1) as 1 | 2 | 3,
            'endless-99': 3,
            'gen-quick-12': 3
          },
          claimedStarChests: [25, 25, 13, -25, 50],
          unlockedTrails: ['stardust', 'bogus_trail'],
          settings: {
            lang: i % 2 === 0 ? 'vi' : 'en',
            theme: 'jade',
            sfx: true,
            music: false,
            haptics: true,
            instantError: true,
            showTimer: false,
            trailEffect: 'prism' // locked if 'prism' is not in unlockedTrails
          },
          customPuzzles: [{ bogus: true }, 'corrupt']
        };
        globalThis.localStorage.setItem('dao_kinh_mau_save_v1', JSON.stringify(legacyPayload));
        const sanitized = new SaveStore(undefined, '2026-12-16');
        const st = sanitized.getState();
        expect('customPuzzles' in st).toBe(false);
        expect(st.unlockedAchievements).toEqual(['first_light']);
        expect(Object.keys(st.puzzleStars)).toEqual(['shore-1-1']);
        expect(st.claimedStarChests).toEqual([25, 50]);
        expect(st.unlockedTrails).toEqual(['mirror', 'stardust']);
        expect(st.settings.trailEffect).toBe('mirror');
      }
    } finally {
      if (prevStorageDesc) {
        Object.defineProperty(globalThis, 'localStorage', prevStorageDesc);
      } else {
        Reflect.deleteProperty(globalThis, 'localStorage');
      }
    }
  });
});
