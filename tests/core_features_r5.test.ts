import { afterEach, describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  VALID_ACHIEVEMENT_IDS,
  evaluateNewlyUnlockedAchievements
} from '../src/core/achievements';
import { getDailyQuestsForDate } from '../src/core/dailyQuests';
import { evaluateBoard } from '../src/core/evaluator';
import { describeHintReason } from '../src/core/hintReason';
import { buildQuickPlayPuzzle, quickPlayDifficultyForSolved } from '../src/core/quickPlay';
import { coordKey, wallKeyBetween } from '../src/core/shapes';
import {
  STAR_CHEST_REWARD,
  STAR_CHEST_STEP,
  computePuzzleStars,
  getParTimeSec,
  isStarEligiblePuzzleId
} from '../src/core/stars';
import { TRAIL_EFFECTS, evaluateUnlockedTrails, type TrailEffectId } from '../src/core/trails';
import type { Pane, PaneInvalidReason, PuzzleDef, ShapeTemplate } from '../src/core/types';
import { SaveStore } from '../src/storage/saveStore';

const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;
const STORAGE_KEY = 'dao_kinh_mau_save_v1';

function installMemoryStorage(seedData?: Record<string, string>): () => void {
  const map = new Map<string, string>(Object.entries(seedData ?? {}));
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mockStorage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    }
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: mockStorage
  });

  return () => {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  };
}

let cleanupStorage: (() => void) | null = null;

afterEach(() => {
  cleanupStorage?.();
  cleanupStorage = null;
});

describe('R5 Core Features: Stars, Trails, Daily Quests, Hint Reasons, Quick Play & SaveStore v3', () => {
  describe('stars.ts: getParTimeSec, computePuzzleStars & isStarEligiblePuzzleId', () => {
    it('computes par times scaled by board size and difficulty with 30s floor', () => {
      expect(getParTimeSec({ rows: 3, cols: 3, difficulty: 'easy' })).toBe(30); // 9 * 2.5 = 22.5 -> floor 30
      expect(getParTimeSec({ rows: 4, cols: 4, difficulty: 'easy' })).toBe(40); // 16 * 2.5 = 40
      expect(getParTimeSec({ rows: 4, cols: 4, difficulty: 'medium' })).toBe(40); // 16 * 2.5 = 40
      expect(getParTimeSec({ rows: 6, cols: 6, difficulty: 'hard' })).toBe(108); // 36 * 3 = 108
      expect(getParTimeSec({ rows: 9, cols: 9, difficulty: 'master' })).toBe(324); // 81 * 4 = 324
    });

    it('awards 3★/2★/1★ along exact hint and par-time boundaries', () => {
      // 0 hints within or at par time -> 3★
      expect(computePuzzleStars({ usedHintCount: 0, elapsedSec: 40, parTimeSec: 40 })).toBe(3);
      expect(computePuzzleStars({ usedHintCount: 0, elapsedSec: 0, parTimeSec: 40 })).toBe(3);
      // 0 hints without timing -> 3★
      expect(computePuzzleStars({ usedHintCount: 0 })).toBe(3);
      // 0 hints strictly over par time -> 2★
      expect(computePuzzleStars({ usedHintCount: 0, elapsedSec: 41, parTimeSec: 40 })).toBe(2);
      // 1 hint -> 2★ regardless of fast time
      expect(computePuzzleStars({ usedHintCount: 1, elapsedSec: 5, parTimeSec: 40 })).toBe(2);
      expect(computePuzzleStars({ usedHintCount: 1, elapsedSec: 999, parTimeSec: 40 })).toBe(2);
      // 2+ hints -> 1★
      expect(computePuzzleStars({ usedHintCount: 2, elapsedSec: 1, parTimeSec: 40 })).toBe(1);
      expect(computePuzzleStars({ usedHintCount: 5 })).toBe(1);
      // Negative or NaN hint counts sanitize cleanly to 0
      expect(computePuzzleStars({ usedHintCount: -3, elapsedSec: 10, parTimeSec: 40 })).toBe(3);
      expect(computePuzzleStars({ usedHintCount: Number.NaN, elapsedSec: 10, parTimeSec: 40 })).toBe(3);
    });

    it('accepts bounded campaign/daily IDs and rejects unbounded mode IDs', () => {
      expect(isStarEligiblePuzzleId('shore-1-1')).toBe(true);
      expect(isStarEligiblePuzzleId('shore-80-15')).toBe(true);
      expect(isStarEligiblePuzzleId('daily-2026-12-16')).toBe(true);

      expect(isStarEligiblePuzzleId('endless-123')).toBe(false);
      expect(isStarEligiblePuzzleId('gen-quick-42')).toBe(false);
      expect(isStarEligiblePuzzleId('exp-3-0-99')).toBe(false);
      expect(isStarEligiblePuzzleId('custom-1')).toBe(false);
      expect(isStarEligiblePuzzleId('')).toBe(false);
    });
  });

  describe('SaveStore v3: puzzleStars, Star Chests, star_collector, legacy migration & bestStreak', () => {
    it('records upgrade-only stars, grants +3 hints every 25 stars idempotently, and guards unbounded IDs', () => {
      const store = new SaveStore(undefined, '2026-12-16');
      const startHints = store.getHintBalance();
      expect(STAR_CHEST_STEP).toBe(25);
      expect(STAR_CHEST_REWARD).toBe(3);

      // Unbounded IDs must be rejected
      for (const badId of ['endless-100', 'gen-quick-55', 'exp-3-1-12', 'gen-999']) {
        const res = store.recordPuzzleStars(badId, 3);
        expect(res.updated).toBe(false);
        expect(res.totalStars).toBe(0);
        expect(res.newlyClaimedChests).toEqual([]);
        expect(res.hintsGranted).toBe(0);
        expect(store.getPuzzleStars(badId)).toBe(0);
      }

      // Upgrade-only behavior
      const first = store.recordPuzzleStars('shore-1-1', 2);
      expect(first.updated).toBe(true);
      expect(store.getPuzzleStars('shore-1-1')).toBe(2);

      const downgrade = store.recordPuzzleStars('shore-1-1', 1);
      expect(downgrade.updated).toBe(false);
      expect(store.getPuzzleStars('shore-1-1')).toBe(2);

      const upgrade = store.recordPuzzleStars('shore-1-1', 3);
      expect(upgrade.updated).toBe(true);
      expect(store.getPuzzleStars('shore-1-1')).toBe(3);

      // Reach 24 stars (8 x 3★): no chest yet
      for (let i = 2; i <= 8; i++) {
        store.recordPuzzleStars(`shore-1-${i}`, 3);
      }
      expect(store.getTotalStars()).toBe(24);
      expect(store.getNextStarChestInfo()).toEqual({
        totalStars: 24,
        nextMilestone: 25,
        remaining: 1,
        claimedCount: 0
      });

      // 9th 3★ pushes total to 27 -> crosses 25-star milestone (+3 hints)
      const chestRes = store.recordPuzzleStars('shore-1-9', 3);
      expect(chestRes.updated).toBe(true);
      expect(chestRes.totalStars).toBe(27);
      expect(chestRes.newlyClaimedChests).toEqual([25]);
      expect(chestRes.hintsGranted).toBe(3);
      expect(store.getHintBalance()).toBe(startHints + 3);

      // Replaying shore-1-9 is idempotent (no duplicate chest reward)
      const replay = store.recordPuzzleStars('shore-1-9', 3);
      expect(replay.updated).toBe(false);
      expect(replay.newlyClaimedChests).toEqual([]);
      expect(replay.hintsGranted).toBe(0);
      expect(store.getHintBalance()).toBe(startHints + 3);

      // Cross 50-star milestone (total 51 stars with 17 x 3★)
      for (let i = 10; i <= 15; i++) {
        store.recordPuzzleStars(`shore-1-${i}`, 3);
      }
      store.recordPuzzleStars('shore-2-1', 3);
      const chest50 = store.recordPuzzleStars('shore-2-2', 3);
      expect(chest50.totalStars).toBe(51);
      expect(chest50.newlyClaimedChests).toEqual([50]);
      expect(chest50.hintsGranted).toBe(3);
      expect(store.getNextStarChestInfo()).toEqual({
        totalStars: 51,
        nextMilestone: 75,
        remaining: 24,
        claimedCount: 2
      });
    });

    it('replaces glassblower with star_collector (30 3★ -> +3 hints) among 12 valid achievements', () => {
      expect(ACHIEVEMENTS).toHaveLength(12);
      expect(VALID_ACHIEVEMENT_IDS.has('glassblower')).toBe(false);
      expect(VALID_ACHIEVEMENT_IDS.has('star_collector')).toBe(true);

      const starAch = ACHIEVEMENTS.find((a) => a.id === 'star_collector')!;
      expect(starAch.target).toBe(30);
      expect(starAch.hintReward).toBe(3);

      const store = new SaveStore(undefined, '2026-12-16');
      for (let i = 1; i <= 15; i++) {
        store.recordPuzzleStars(`shore-1-${i}`, 3);
      }
      for (let i = 1; i <= 14; i++) {
        store.recordPuzzleStars(`shore-2-${i}`, 3);
      }
      expect(store.getThreeStarCount()).toBe(29);
      let unlocked = evaluateNewlyUnlockedAchievements(
        {
          totalSolved: 29,
          dailyStreak: 0,
          multiShapeSolved: 0,
          masterSolved: 0,
          threeStarCount: store.getThreeStarCount(),
          expeditionsCleared: 0,
          noHintSolved: 29
        },
        store.getState().unlockedAchievements
      );
      expect(unlocked.some((a) => a.id === 'star_collector')).toBe(false);

      store.recordPuzzleStars('shore-2-15', 3);
      expect(store.getThreeStarCount()).toBe(30);
      unlocked = evaluateNewlyUnlockedAchievements(
        {
          totalSolved: 30,
          dailyStreak: 0,
          multiShapeSolved: 0,
          masterSolved: 0,
          threeStarCount: store.getThreeStarCount(),
          expeditionsCleared: 0,
          noHintSolved: 30
        },
        store.getState().unlockedAchievements
      );
      const collector = unlocked.find((a) => a.id === 'star_collector');
      expect(collector).toBeDefined();

      const hintsBefore = store.getHintBalance();
      expect(store.unlockAchievement(collector!.id, collector!.hintReward)).toBe(true);
      expect(store.getHintBalance()).toBe(hintsBefore + 3);
      // Duplicate unlock is ignored
      expect(store.unlockAchievement('star_collector', 3)).toBe(false);
    });

    it('migrates legacy saves cleanly: ignores customPuzzles, strips glassblower, backfills bestStreak & resets locked trails', () => {
      const legacySave = {
        solvedIds: ['shore-1-1', 'shore-1-2'],
        bestTimesSec: { 'shore-1-1': 19 },
        dailyCompletedDates: ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'],
        hintBalance: 11,
        unlockedAchievements: ['first_light', 'glassblower', 'nonexistent_id'],
        unlockedThemes: ['jade', 'ruby'],
        unlockedTrails: ['mirror'],
        settings: {
          lang: 'en',
          theme: 'ruby',
          trailEffect: 'prism' // locked trail must reset to 'mirror'
        },
        customPuzzles: [
          { id: 'ws-1', title: 'Old Workshop Puzzle' },
          'malformed-entry'
        ]
      };
      cleanupStorage = installMemoryStorage({
        [STORAGE_KEY]: JSON.stringify(legacySave)
      });

      const store = new SaveStore(undefined, '2026-12-16');
      const st = store.getState();

      expect('customPuzzles' in st).toBe(false);
      expect(st.solvedIds).toEqual(['shore-1-1', 'shore-1-2']);
      expect(st.bestTimesSec['shore-1-1']).toBe(19);
      expect(st.hintBalance).toBe(11);
      expect(st.unlockedAchievements).toEqual(['first_light']);
      expect(st.unlockedThemes).toContain('ruby');
      expect(st.settings.lang).toBe('en');
      expect(st.settings.theme).toBe('ruby');
      expect(st.settings.trailEffect).toBe('mirror');
      // 4-day streak ending yesterday (2026-12-15) relative to 2026-12-16
      expect(st.bestStreak).toBe(4);

      // Completing a newer daily updates bestStreak when it beats previous best
      store.markDailyCompleted('2026-12-16');
      expect(store.getState().bestStreak).toBe(5);

      // markQuickPlaySolved increments quickPlaySolvedCount + endlessSeedCounter + grants 1st-solve hint
      const beforeQpHints = store.getHintBalance();
      const seedBefore = store.getState().endlessSeedCounter;
      const qp = store.markQuickPlaySolved('gen-quick-123');
      expect(qp).toEqual({ count: 1, hintGranted: true });
      expect(store.getState().quickPlaySolvedCount).toBe(1);
      expect(store.getState().endlessSeedCounter).toBe(seedBefore + 1);
      expect(store.getHintBalance()).toBe(beforeQpHints + 1);
    });
  });

  describe('trails.ts & SaveStore.syncUnlockedTrails', () => {
    it('defines all 4 trail effects at 0/15/45/90 star thresholds with zero emoji', () => {
      expect(TRAIL_EFFECTS.map((t) => [t.id, t.requiredStars])).toEqual([
        ['mirror', 0],
        ['stardust', 15],
        ['emerald', 45],
        ['prism', 90]
      ]);
      for (const trail of TRAIL_EFFECTS) {
        expect(trail.nameVi).not.toMatch(EMOJI_PATTERN);
        expect(trail.nameEn).not.toMatch(EMOJI_PATTERN);
        expect(trail.descVi).not.toMatch(EMOJI_PATTERN);
        expect(trail.descEn).not.toMatch(EMOJI_PATTERN);
        expect(trail.previewColors.length).toBeGreaterThanOrEqual(3);
      }

      expect(evaluateUnlockedTrails(14, ['mirror'])).toEqual([]);
      expect(evaluateUnlockedTrails(15, ['mirror'])).toEqual(['stardust']);
      expect(evaluateUnlockedTrails(45, ['mirror', 'stardust'])).toEqual(['emerald']);
      expect(evaluateUnlockedTrails(90, ['mirror'])).toEqual(['stardust', 'emerald', 'prism']);
      expect(evaluateUnlockedTrails(-5, ['mirror'])).toEqual([]);
      expect(evaluateUnlockedTrails(Number.NaN, ['mirror'])).toEqual([]);
    });

    it('syncs unlocked trails in SaveStore and resets locked trail on resetProgress', () => {
      const store = new SaveStore(undefined, '2026-12-16');
      expect(store.getUnlockedTrails()).toEqual(['mirror']);
      expect(store.isTrailUnlocked('mirror')).toBe(true);
      expect(store.isTrailUnlocked('stardust')).toBe(false);

      expect(store.syncUnlockedTrails(14)).toEqual([]);
      expect(store.syncUnlockedTrails(15)).toEqual(['stardust']);
      expect(store.isTrailUnlocked('stardust')).toBe(true);

      store.updateSettings({ trailEffect: 'stardust' });
      expect(store.getSettings().trailEffect).toBe('stardust');

      expect(store.syncUnlockedTrails(90)).toEqual(['emerald', 'prism']);
      expect(store.getUnlockedTrails()).toEqual<TrailEffectId[]>([
        'mirror',
        'stardust',
        'emerald',
        'prism'
      ]);

      store.resetProgress('2026-12-16');
      expect(store.getUnlockedTrails()).toEqual(['mirror']);
      expect(store.getSettings().trailEffect).toBe('mirror');
    });
  });

  describe('dailyQuests.ts & SaveStore daily quest progression', () => {
    it('deterministically generates 3 distinct quests per date with zero emoji', () => {
      const dayA1 = getDailyQuestsForDate('2026-12-16');
      const dayA2 = getDailyQuestsForDate('2026-12-16');
      expect(dayA1).toHaveLength(3);
      expect(dayA1.map((q) => q.id)).toEqual(dayA2.map((q) => q.id));
      expect(new Set(dayA1.map((q) => q.id)).size).toBe(3);

      // Across a month, all 4 quest kinds should appear
      const seenKinds = new Set<string>();
      for (let d = 1; d <= 31; d++) {
        const quests = getDailyQuestsForDate(`2026-12-${String(d).padStart(2, '0')}`);
        expect(quests).toHaveLength(3);
        expect(new Set(quests.map((q) => q.id)).size).toBe(3);
        for (const q of quests) {
          seenKinds.add(q.kind);
          expect(q.titleVi).not.toMatch(EMOJI_PATTERN);
          expect(q.titleEn).not.toMatch(EMOJI_PATTERN);
        }
      }
      expect(seenKinds.size).toBe(4);
    });

    it('tracks progress, grants rewards idempotently once, and resets on a new day', () => {
      // Pick a date that includes multiple quest kinds
      const today = '2026-12-16';
      const questsToday = getDailyQuestsForDate(today);
      const store = new SaveStore(undefined, today);
      let hints = store.getHintBalance();

      // Clear 3 boards with 0 hints, 3★, and master difficulty -> completes all 3 quests for today
      for (let i = 0; i < 3; i++) {
        const res = store.recordDailyQuestProgress(
          { usedHintCount: 0, noHint: true, stars: 3, difficulty: 'master' },
          today
        );
        hints += res.hintsGranted;
        expect(store.getHintBalance()).toBe(hints);
      }

      const expectedTotalReward = questsToday.reduce((sum, q) => sum + q.hintReward, 0);
      expect(store.getState().dailyQuests.claimedIds).toHaveLength(3);
      expect(store.getHintBalance()).toBe(5 + expectedTotalReward);

      // Extra solves on same day do not re-grant rewards
      const extra = store.recordDailyQuestProgress(
        { usedHintCount: 0, noHint: true, stars: 3, difficulty: 'master' },
        today
      );
      expect(extra.completedQuests).toHaveLength(0);
      expect(extra.hintsGranted).toBe(0);
      expect(store.getHintBalance()).toBe(5 + expectedTotalReward);

      // Next day resets progress & claimedIds
      const nextDay = '2026-12-17';
      const synced = store.syncDailyQuests(nextDay);
      expect(synced.date).toBe(nextDay);
      expect(synced.progress).toEqual({});
      expect(synced.claimedIds).toEqual([]);
    });
  });

  describe('hintReason.ts: all 12 PaneInvalidReason types, off-solution/locked & revealed_pane', () => {
    const l3Template: ShapeTemplate = {
      id: 'L3',
      labelVi: 'L3',
      labelEn: 'L3',
      cells: [
        { r: 0, c: 0 },
        { r: 1, c: 0 },
        { r: 1, c: 1 }
      ]
    };
    const i2Template: ShapeTemplate = {
      id: 'I2',
      labelVi: 'I2',
      labelEn: 'I2',
      cells: [
        { r: 0, c: 0 },
        { r: 0, c: 1 }
      ]
    };
    const o4Template: ShapeTemplate = {
      id: 'O4',
      labelVi: 'O4',
      labelEn: 'O4',
      cells: [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 1, c: 0 },
        { r: 1, c: 1 }
      ]
    };

    const makeBasePuzzle = (partial: Partial<PuzzleDef>): PuzzleDef => ({
      id: 'hint-reason-test',
      titleVi: 'Test',
      titleEn: 'Test',
      rows: 4,
      cols: 4,
      walls: [],
      clues: [],
      rule: { type: 'number_rect' },
      solution: [],
      ...partial
    });

    it('produces distinct bilingual explanations (zero emoji) for all 12 PaneInvalidReason values', () => {
      const scenarios: Array<{
        reason: PaneInvalidReason;
        puzzle: PuzzleDef;
        panesBefore: Pane[];
        removedCells: { r: number; c: number }[];
      }> = [
        {
          reason: 'disconnected',
          puzzle: makeBasePuzzle({ rule: { type: 'number_rect' } }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: [
                { r: 0, c: 0 },
                { r: 0, c: 2 }
              ]
            }
          ],
          removedCells: [
            { r: 0, c: 0 },
            { r: 0, c: 2 }
          ]
        },
        {
          reason: 'wall_straddle',
          puzzle: makeBasePuzzle({
            rule: { type: 'number_rect' },
            walls: [wallKeyBetween({ r: 0, c: 0 }, { r: 0, c: 1 })]
          }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: o4Template.cells
            }
          ],
          removedCells: o4Template.cells
        },
        {
          reason: 'not_rectangle',
          puzzle: makeBasePuzzle({ rule: { type: 'number_rect' } }),
          panesBefore: [{ id: 'p1', colorIndex: 0, cells: l3Template.cells }],
          removedCells: l3Template.cells
        },
        {
          reason: 'wrong_clue_count',
          puzzle: makeBasePuzzle({
            rule: { type: 'number_rect' },
            clues: [
              { r: 0, c: 0, kind: 'number', value: 2 },
              { r: 0, c: 1, kind: 'number', value: 2 }
            ]
          }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: [
                { r: 0, c: 0 },
                { r: 0, c: 1 }
              ]
            }
          ],
          removedCells: [
            { r: 0, c: 0 },
            { r: 0, c: 1 }
          ]
        },
        {
          reason: 'wrong_size',
          puzzle: makeBasePuzzle({
            rule: { type: 'number_rect' },
            clues: [{ r: 0, c: 0, kind: 'number', value: 4 }]
          }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: [
                { r: 0, c: 0 },
                { r: 0, c: 1 }
              ]
            }
          ],
          removedCells: [
            { r: 0, c: 0 },
            { r: 0, c: 1 }
          ]
        },
        {
          reason: 'shape_mismatch',
          puzzle: makeBasePuzzle({
            rule: { type: 'shape_fixed', template: l3Template, allowFlip: true }
          }),
          panesBefore: [{ id: 'p1', colorIndex: 0, cells: i2Template.cells }],
          removedCells: i2Template.cells
        },
        {
          reason: 'one_shape_conflict',
          puzzle: makeBasePuzzle({
            rule: { type: 'one_shape', candidates: [l3Template, i2Template], allowFlip: true }
          }),
          panesBefore: [
            { id: 'p1', colorIndex: 0, cells: l3Template.cells },
            {
              id: 'p2',
              colorIndex: 1,
              cells: [
                { r: 2, c: 0 },
                { r: 2, c: 1 }
              ]
            }
          ],
          removedCells: [
            { r: 2, c: 0 },
            { r: 2, c: 1 }
          ]
        },
        {
          reason: 'missing_star',
          puzzle: makeBasePuzzle({
            rule: { type: 'star' },
            clues: [{ r: 3, c: 3, kind: 'star' }]
          }),
          panesBefore: [{ id: 'p1', colorIndex: 0, cells: i2Template.cells }],
          removedCells: i2Template.cells
        },
        {
          reason: 'too_many_stars',
          puzzle: makeBasePuzzle({
            rule: { type: 'star' },
            clues: [
              { r: 0, c: 0, kind: 'star' },
              { r: 0, c: 1, kind: 'star' }
            ]
          }),
          panesBefore: [{ id: 'p1', colorIndex: 0, cells: i2Template.cells }],
          removedCells: i2Template.cells
        },
        {
          reason: 'missing_sun_moon',
          puzzle: makeBasePuzzle({
            rule: { type: 'sun_moon' },
            clues: [{ r: 0, c: 0, kind: 'sun' }]
          }),
          panesBefore: [{ id: 'p1', colorIndex: 0, cells: i2Template.cells }],
          removedCells: i2Template.cells
        },
        {
          reason: 'too_many_sun_moon',
          puzzle: makeBasePuzzle({
            rule: { type: 'sun_moon' },
            clues: [
              { r: 0, c: 0, kind: 'sun' },
              { r: 0, c: 1, kind: 'sun' },
              { r: 1, c: 0, kind: 'moon' }
            ]
          }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: [
                { r: 0, c: 0 },
                { r: 0, c: 1 },
                { r: 1, c: 0 }
              ]
            }
          ],
          removedCells: [
            { r: 0, c: 0 },
            { r: 0, c: 1 },
            { r: 1, c: 0 }
          ]
        },
        {
          reason: 'quota_exceeded',
          puzzle: makeBasePuzzle({
            rule: {
              type: 'shape_quota',
              quotas: [
                { template: i2Template, count: 1 },
                { template: o4Template, count: 1 }
              ],
              allowFlip: true
            }
          }),
          panesBefore: [
            {
              id: 'p1',
              colorIndex: 0,
              cells: [
                { r: 0, c: 0 },
                { r: 0, c: 1 }
              ]
            },
            {
              id: 'p2',
              colorIndex: 1,
              cells: [
                { r: 2, c: 0 },
                { r: 2, c: 1 }
              ]
            }
          ],
          removedCells: [
            { r: 2, c: 0 },
            { r: 2, c: 1 }
          ]
        }
      ];

      const seenVi = new Set<string>();
      const seenEn = new Set<string>();

      for (const sc of scenarios) {
        const ev = evaluateBoard(sc.puzzle, sc.panesBefore);
        const offending = sc.panesBefore.find(
          (p) => p.cells.map(coordKey).sort().join(',') === sc.removedCells.map(coordKey).sort().join(',')
        )!;
        expect(ev.paneStatuses[offending.id]).toEqual({ valid: false, reason: sc.reason });

        const vi = describeHintReason(
          sc.puzzle,
          sc.panesBefore,
          { kind: 'removed_invalid', paneCells: sc.removedCells, wasLocked: false },
          'vi'
        );
        const en = describeHintReason(
          sc.puzzle,
          sc.panesBefore,
          { kind: 'removed_invalid', paneCells: sc.removedCells, wasLocked: false },
          'en'
        );
        expect(vi).not.toMatch(EMOJI_PATTERN);
        expect(en).not.toMatch(EMOJI_PATTERN);
        expect(vi.length).toBeGreaterThan(15);
        expect(en.length).toBeGreaterThan(15);
        seenVi.add(vi);
        seenEn.add(en);
      }

      expect(seenVi.size).toBe(12);
      expect(seenEn.size).toBe(12);
    });

    it('handles locally valid off-solution (locked & unlocked), already_solved, and revealed_pane across anchor contexts', () => {
      const puzzle = makeBasePuzzle({
        walls: [wallKeyBetween({ r: 0, c: 1 }, { r: 0, c: 2 })],
        clues: [
          { r: 0, c: 0, kind: 'number', value: 2 },
          { r: 1, c: 1, kind: 'star' },
          { r: 2, c: 2, kind: 'sun' },
          { r: 2, c: 3, kind: 'moon' }
        ],
        rule: { type: 'freeform_mix', variant: 'hybrid_clues' }
      });

      const validOffSolutionPane: Pane = {
        id: 'p1',
        colorIndex: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 1, c: 0 }
        ]
      };

      const unlockedVi = describeHintReason(
        puzzle,
        [validOffSolutionPane],
        { kind: 'removed_invalid', paneCells: validOffSolutionPane.cells, wasLocked: false },
        'vi'
      );
      const lockedEn = describeHintReason(
        puzzle,
        [{ ...validOffSolutionPane, locked: true }],
        { kind: 'removed_invalid', paneCells: validOffSolutionPane.cells, wasLocked: true },
        'en'
      );
      expect(unlockedVi).toContain('hợp lệ cục bộ');
      expect(lockedEn.toLowerCase()).toContain('locked');
      expect(unlockedVi).not.toMatch(EMOJI_PATTERN);
      expect(lockedEn).not.toMatch(EMOJI_PATTERN);

      // Corner + wall + number clue revealed pane
      const revCornerWallVi = describeHintReason(
        puzzle,
        [],
        {
          kind: 'revealed_pane',
          pane: {
            id: 'r1',
            colorIndex: 0,
            cells: [
              { r: 0, c: 0 },
              { r: 0, c: 1 }
            ]
          }
        },
        'vi'
      );
      expect(revCornerWallVi).toContain('số 2');
      expect(revCornerWallVi).toContain('góc bàn');
      expect(revCornerWallVi).toContain('vách ngăn');
      expect(revCornerWallVi).not.toMatch(EMOJI_PATTERN);

      // Inner center + star clue revealed pane
      const revCenterStarEn = describeHintReason(
        puzzle,
        [],
        {
          kind: 'revealed_pane',
          pane: {
            id: 'r2',
            colorIndex: 1,
            cells: [
              { r: 1, c: 1 },
              { r: 1, c: 2 }
            ]
          }
        },
        'en'
      );
      expect(revCenterStarEn).toContain('1 Star');
      expect(revCenterStarEn).toContain('inner board gap');
      expect(revCenterStarEn).not.toMatch(EMOJI_PATTERN);

      // Already solved message
      expect(describeHintReason(puzzle, [], { kind: 'already_solved' }, 'vi')).not.toMatch(
        EMOJI_PATTERN
      );
      expect(describeHintReason(puzzle, [], { kind: 'already_solved' }, 'en')).not.toMatch(
        EMOJI_PATTERN
      );
    });
  });

  describe('quickPlay.ts: difficulty scaling, ID format & solvability', () => {
    it('maps totalSolved thresholds accurately (<15, 15..74, 75..199, >=200)', () => {
      expect(quickPlayDifficultyForSolved(0)).toBe('easy');
      expect(quickPlayDifficultyForSolved(14)).toBe('easy');
      expect(quickPlayDifficultyForSolved(15)).toBe('medium');
      expect(quickPlayDifficultyForSolved(74)).toBe('medium');
      expect(quickPlayDifficultyForSolved(75)).toBe('hard');
      expect(quickPlayDifficultyForSolved(199)).toBe('hard');
      expect(quickPlayDifficultyForSolved(200)).toBe('master');
      expect(quickPlayDifficultyForSolved(-5)).toBe('easy');
    });

    it('builds solvable gen-quick-* boards across all 8 rules and 4 difficulty tiers', () => {
      const solvedSamples = [0, 15, 75, 200];
      const seenRules = new Set<string>();

      for (const solved of solvedSamples) {
        const expectedDiff = quickPlayDifficultyForSolved(solved);
        for (let seed = 0; seed < 8; seed++) {
          const puzzle = buildQuickPlayPuzzle(solved, seed + solved);
          expect(puzzle.id).toBe(`gen-quick-${(seed + solved) >>> 0}`);
          expect(puzzle.difficulty).toBe(expectedDiff);
          seenRules.add(puzzle.rule.type);

          const panes: Pane[] = puzzle.solution.map((cells, idx) => ({
            id: `qp-${idx}`,
            cells,
            colorIndex: idx % 6
          }));
          const evalRes = evaluateBoard(puzzle, panes);
          expect(evalRes.isSolved).toBe(true);
        }
      }

      expect(seenRules.size).toBe(8);
    });
  });
});
