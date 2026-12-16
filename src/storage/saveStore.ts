import { VALID_ACHIEVEMENT_IDS } from '../core/achievements';
import { computeStreak, formatLocalDateKey } from '../core/daily';
import {
  getDailyQuestsForDate,
  type DailyQuestDef,
  type DailyQuestState
} from '../core/dailyQuests';
import {
  STAR_CHEST_REWARD,
  STAR_CHEST_STEP,
  isStarEligiblePuzzleId
} from '../core/stars';
import {
  TRAIL_EFFECTS,
  VALID_TRAIL_IDS,
  evaluateUnlockedTrails,
  type TrailEffectId
} from '../core/trails';
import type { Difficulty, Pane, PuzzleDef } from '../core/types';

export type Language = 'vi' | 'en';
export type ThemeId = 'jade' | 'amber' | 'sapphire' | 'prism' | 'ruby' | 'aurora';

export interface ExpeditionProgress {
  tier: 3 | 5;
  currentIndex: number;
  seeds: number[];
  startedAt: string;
}

export interface GameSettings {
  lang: Language;
  theme: ThemeId;
  sfx: boolean;
  music: boolean;
  haptics: boolean;
  instantError: boolean;
  showTimer: boolean;
  trailEffect: TrailEffectId;
}

export interface DailyQuestProgressEvent {
  usedHintCount?: number;
  noHint?: boolean;
  stars?: 1 | 2 | 3;
  difficulty?: Difficulty;
}

export interface SaveState {
  solvedIds: string[];
  bestTimesSec: Record<string, number>;
  inProgress: Record<string, Pane[]>;
  dailyCompletedDates: string[];
  bestStreak: number;
  endlessSolvedCount: number;
  endlessSeedCounter: number;
  quickPlaySolvedCount: number;
  tutorialSeen: boolean;
  hintBalance: number;
  lastDailyHintDate: string;
  hintRewardedIds: string[];
  settings: GameSettings;
  unlockedAchievements: string[];
  unlockedThemes: ThemeId[];
  puzzleStars: Record<string, 1 | 2 | 3>;
  claimedStarChests: number[];
  unlockedTrails: TrailEffectId[];
  dailyQuests: DailyQuestState;
  expeditionState: ExpeditionProgress | null;
  expeditionClears: number;
  noHintSolveCount: number;
  multiShapeSolveCount: number;
  masterSolveCount: number;
}

const STORAGE_KEY = 'dao_kinh_mau_save_v1';
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_LANGS = new Set<Language>(['vi', 'en']);
const BASE_THEMES: ThemeId[] = ['jade', 'amber', 'sapphire', 'prism'];
const VALID_THEMES = new Set<ThemeId>(['jade', 'amber', 'sapphire', 'prism', 'ruby', 'aurora']);
const MAX_ENDLESS_REWARD_KEYS = 1000;

function isEndlessRewardId(id: string): boolean {
  return id.startsWith('endless-') || id.startsWith('gen-');
}

function capEndlessRewardIds(ids: string[]): string[] {
  const endlessKeys = ids.filter(isEndlessRewardId);
  if (endlessKeys.length <= MAX_ENDLESS_REWARD_KEYS) {
    return ids;
  }
  const dropSet = new Set(endlessKeys.slice(0, endlessKeys.length - MAX_ENDLESS_REWARD_KEYS));
  return ids.filter((id) => !dropSet.has(id));
}

export const DEFAULT_SETTINGS: GameSettings = {
  lang: 'vi',
  theme: 'jade',
  sfx: true,
  music: false,
  haptics: true,
  instantError: true,
  showTimer: false,
  trailEffect: 'mirror'
};

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function dedupeStrings(arr: unknown, filterFn?: (s: string) => boolean): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item === 'string' && item.length > 0 && (!filterFn || filterFn(item)) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function sanitizeSettings(raw: unknown): GameSettings {
  const s = isPlainObject(raw) ? raw : {};
  return {
    lang: VALID_LANGS.has(s.lang as Language) ? (s.lang as Language) : DEFAULT_SETTINGS.lang,
    theme: VALID_THEMES.has(s.theme as ThemeId) ? (s.theme as ThemeId) : DEFAULT_SETTINGS.theme,
    sfx: typeof s.sfx === 'boolean' ? s.sfx : DEFAULT_SETTINGS.sfx,
    music: typeof s.music === 'boolean' ? s.music : DEFAULT_SETTINGS.music,
    haptics: typeof s.haptics === 'boolean' ? s.haptics : DEFAULT_SETTINGS.haptics,
    instantError: typeof s.instantError === 'boolean' ? s.instantError : DEFAULT_SETTINGS.instantError,
    showTimer: typeof s.showTimer === 'boolean' ? s.showTimer : DEFAULT_SETTINGS.showTimer,
    trailEffect: VALID_TRAIL_IDS.has(s.trailEffect as TrailEffectId)
      ? (s.trailEffect as TrailEffectId)
      : DEFAULT_SETTINGS.trailEffect
  };
}

function sanitizePane(raw: unknown, maxRows?: number, maxCols?: number): Pane | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (typeof raw.colorIndex !== 'number' || !Number.isFinite(raw.colorIndex) || raw.colorIndex < 0) {
    return null;
  }
  if (!Array.isArray(raw.cells) || raw.cells.length === 0) return null;

  const cells: { r: number; c: number }[] = [];
  for (const cell of raw.cells) {
    if (!isPlainObject(cell)) return null;
    if (
      typeof cell.r !== 'number' ||
      typeof cell.c !== 'number' ||
      !Number.isInteger(cell.r) ||
      !Number.isInteger(cell.c) ||
      cell.r < 0 ||
      cell.c < 0
    ) {
      return null;
    }
    if (maxRows !== undefined && cell.r >= maxRows) return null;
    if (maxCols !== undefined && cell.c >= maxCols) return null;
    cells.push({ r: cell.r, c: cell.c });
  }

  const pane: Pane & { locked?: boolean } = {
    id: raw.id,
    cells,
    colorIndex: Math.floor(raw.colorIndex)
  };
  if (raw.locked === true) {
    pane.locked = true;
  }
  return pane;
}

function sanitizeInProgress(raw: unknown): Record<string, Pane[]> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, Pane[]> = {};
  for (const [puzzleId, val] of Object.entries(raw)) {
    if (!Array.isArray(val) || val.length === 0) continue;
    const validPanes: Pane[] = [];
    let allValid = true;
    for (const p of val) {
      const sanitized = sanitizePane(p);
      if (!sanitized) {
        allValid = false;
        break;
      }
      validPanes.push(sanitized);
    }
    if (allValid && validPanes.length > 0) {
      out[puzzleId] = validPanes;
    }
  }
  return out;
}

function seedRewardedIds(solvedIds: string[], dailyDates: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of solvedIds) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const d of dailyDates) {
    const key = `daily-${d}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function sanitizeUnlockedThemes(raw: unknown): ThemeId[] {
  const seen = new Set<ThemeId>(BASE_THEMES);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_THEMES.has(item as ThemeId)) {
        seen.add(item as ThemeId);
      }
    }
  }
  return [...seen];
}

function sanitizeUnlockedTrails(raw: unknown): TrailEffectId[] {
  const seen = new Set<TrailEffectId>(['mirror']);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_TRAIL_IDS.has(item as TrailEffectId)) {
        seen.add(item as TrailEffectId);
      }
    }
  }
  return TRAIL_EFFECTS.filter((t) => seen.has(t.id)).map((t) => t.id);
}

function sanitizePuzzleStars(raw: unknown): Record<string, 1 | 2 | 3> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, 1 | 2 | 3> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (isStarEligiblePuzzleId(k) && (v === 1 || v === 2 || v === 3)) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeClaimedStarChests(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    if (
      typeof item === 'number' &&
      Number.isInteger(item) &&
      item >= STAR_CHEST_STEP &&
      item % STAR_CHEST_STEP === 0
    ) {
      seen.add(item);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

function sanitizeNonNegInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : fallback;
}

function sanitizeDailyQuests(raw: unknown, fallbackDate: string): DailyQuestState {
  if (!isPlainObject(raw) || typeof raw.date !== 'string' || !DATE_KEY_RE.test(raw.date)) {
    return { date: fallbackDate, progress: {}, claimedIds: [] };
  }
  const progress: Record<string, number> = {};
  if (isPlainObject(raw.progress)) {
    for (const [k, v] of Object.entries(raw.progress)) {
      if (k.length > 0 && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        progress[k] = Math.floor(v);
      }
    }
  }
  const claimedIds = dedupeStrings(raw.claimedIds);
  return {
    date: raw.date,
    progress,
    claimedIds
  };
}

function sanitizeExpeditionState(raw: unknown): ExpeditionProgress | null {
  if (!isPlainObject(raw)) return null;
  if (raw.tier !== 3 && raw.tier !== 5) return null;
  if (!Array.isArray(raw.seeds) || raw.seeds.length !== raw.tier) return null;
  const seeds: number[] = [];
  for (const s of raw.seeds) {
    if (typeof s !== 'number' || !Number.isInteger(s) || s < 0) return null;
    seeds.push(s);
  }
  if (
    typeof raw.currentIndex !== 'number' ||
    !Number.isInteger(raw.currentIndex) ||
    raw.currentIndex < 0 ||
    raw.currentIndex >= seeds.length
  ) {
    return null;
  }
  if (typeof raw.startedAt !== 'string' || raw.startedAt.length === 0) return null;
  return {
    tier: raw.tier,
    currentIndex: raw.currentIndex,
    seeds,
    startedAt: raw.startedAt
  };
}

export function createInitialSaveState(todayStr: string = formatLocalDateKey()): SaveState {
  const validToday = DATE_KEY_RE.test(todayStr) ? todayStr : formatLocalDateKey();
  return {
    solvedIds: [],
    bestTimesSec: {},
    inProgress: {},
    dailyCompletedDates: [],
    bestStreak: 0,
    endlessSolvedCount: 0,
    endlessSeedCounter: 1,
    quickPlaySolvedCount: 0,
    tutorialSeen: false,
    hintBalance: 5,
    lastDailyHintDate: validToday,
    hintRewardedIds: [],
    settings: { ...DEFAULT_SETTINGS },
    unlockedAchievements: [],
    unlockedThemes: [...BASE_THEMES],
    puzzleStars: {},
    claimedStarChests: [],
    unlockedTrails: ['mirror'],
    dailyQuests: { date: validToday, progress: {}, claimedIds: [] },
    expeditionState: null,
    expeditionClears: 0,
    noHintSolveCount: 0,
    multiShapeSolveCount: 0,
    masterSolveCount: 0
  };
}

export class SaveStore {
  private state: SaveState;
  private readonly defaultTodayStr: string;

  constructor(initial?: Partial<SaveState>, todayStr: string = formatLocalDateKey()) {
    this.defaultTodayStr = DATE_KEY_RE.test(todayStr) ? todayStr : formatLocalDateKey();
    this.state = this.load(this.defaultTodayStr);
    if (initial) {
      const mergedSolvedIds =
        initial.solvedIds !== undefined ? dedupeStrings(initial.solvedIds) : this.state.solvedIds;
      const mergedDaily =
        initial.dailyCompletedDates !== undefined
          ? dedupeStrings(initial.dailyCompletedDates, (s) => DATE_KEY_RE.test(s)).sort()
          : this.state.dailyCompletedDates;
      const mergedRewarded =
        initial.hintRewardedIds !== undefined
          ? dedupeStrings(initial.hintRewardedIds)
          : dedupeStrings([
              ...this.state.hintRewardedIds,
              ...seedRewardedIds(mergedSolvedIds, mergedDaily)
            ]);

      const mergedUnlockedThemes =
        initial.unlockedThemes !== undefined
          ? sanitizeUnlockedThemes(initial.unlockedThemes)
          : this.state.unlockedThemes;

      const mergedUnlockedTrails =
        initial.unlockedTrails !== undefined
          ? sanitizeUnlockedTrails(initial.unlockedTrails)
          : this.state.unlockedTrails;

      const mergedSettings = sanitizeSettings({ ...this.state.settings, ...(initial.settings ?? {}) });
      if (!mergedUnlockedThemes.includes(mergedSettings.theme)) {
        mergedSettings.theme = 'jade';
      }
      if (!mergedUnlockedTrails.includes(mergedSettings.trailEffect)) {
        mergedSettings.trailEffect = 'mirror';
      }

      const rawBestStreak =
        initial.bestStreak !== undefined ? sanitizeNonNegInt(initial.bestStreak) : this.state.bestStreak;
      const computedStreak = computeStreak(mergedDaily, this.defaultTodayStr);

      this.state = {
        ...this.state,
        ...initial,
        solvedIds: mergedSolvedIds,
        dailyCompletedDates: mergedDaily,
        bestStreak: Math.max(rawBestStreak, computedStreak),
        bestTimesSec:
          initial.bestTimesSec !== undefined
            ? this.sanitizeBestTimes(initial.bestTimesSec)
            : this.state.bestTimesSec,
        inProgress:
          initial.inProgress !== undefined
            ? sanitizeInProgress(initial.inProgress)
            : this.state.inProgress,
        endlessSolvedCount:
          typeof initial.endlessSolvedCount === 'number' &&
          Number.isFinite(initial.endlessSolvedCount) &&
          initial.endlessSolvedCount >= 0
            ? Math.floor(initial.endlessSolvedCount)
            : this.state.endlessSolvedCount,
        endlessSeedCounter:
          typeof initial.endlessSeedCounter === 'number' &&
          Number.isFinite(initial.endlessSeedCounter) &&
          initial.endlessSeedCounter >= 1
            ? Math.floor(initial.endlessSeedCounter)
            : this.state.endlessSeedCounter,
        quickPlaySolvedCount:
          initial.quickPlaySolvedCount !== undefined
            ? sanitizeNonNegInt(initial.quickPlaySolvedCount)
            : this.state.quickPlaySolvedCount,
        tutorialSeen:
          typeof initial.tutorialSeen === 'boolean'
            ? initial.tutorialSeen
            : this.state.tutorialSeen,
        hintBalance:
          typeof initial.hintBalance === 'number' &&
          Number.isFinite(initial.hintBalance) &&
          initial.hintBalance >= 0
            ? Math.floor(initial.hintBalance)
            : this.state.hintBalance,
        lastDailyHintDate:
          typeof initial.lastDailyHintDate === 'string' && DATE_KEY_RE.test(initial.lastDailyHintDate)
            ? initial.lastDailyHintDate
            : this.state.lastDailyHintDate,
        hintRewardedIds: mergedRewarded,
        settings: mergedSettings,
        unlockedAchievements:
          initial.unlockedAchievements !== undefined
            ? dedupeStrings(initial.unlockedAchievements, (id) => VALID_ACHIEVEMENT_IDS.has(id))
            : this.state.unlockedAchievements,
        unlockedThemes: mergedUnlockedThemes,
        puzzleStars:
          initial.puzzleStars !== undefined
            ? sanitizePuzzleStars(initial.puzzleStars)
            : this.state.puzzleStars,
        claimedStarChests:
          initial.claimedStarChests !== undefined
            ? sanitizeClaimedStarChests(initial.claimedStarChests)
            : this.state.claimedStarChests,
        unlockedTrails: mergedUnlockedTrails,
        dailyQuests:
          initial.dailyQuests !== undefined
            ? sanitizeDailyQuests(initial.dailyQuests, this.defaultTodayStr)
            : this.state.dailyQuests,
        expeditionState:
          initial.expeditionState !== undefined
            ? sanitizeExpeditionState(initial.expeditionState)
            : this.state.expeditionState,
        expeditionClears:
          initial.expeditionClears !== undefined
            ? sanitizeNonNegInt(initial.expeditionClears)
            : this.state.expeditionClears,
        noHintSolveCount:
          initial.noHintSolveCount !== undefined
            ? sanitizeNonNegInt(initial.noHintSolveCount)
            : this.state.noHintSolveCount,
        multiShapeSolveCount:
          initial.multiShapeSolveCount !== undefined
            ? sanitizeNonNegInt(initial.multiShapeSolveCount)
            : this.state.multiShapeSolveCount,
        masterSolveCount:
          initial.masterSolveCount !== undefined
            ? sanitizeNonNegInt(initial.masterSolveCount)
            : this.state.masterSolveCount
      };
    }
  }

  private sanitizeBestTimes(raw: unknown): Record<string, number> {
    if (!isPlainObject(raw)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      }
    }
    return out;
  }

  private getStorage(): Storage | null {
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
        return globalThis.localStorage;
      }
    } catch {
      // Ignore storage access errors
    }
    return null;
  }

  private load(todayStr: string): SaveState {
    const base = createInitialSaveState(todayStr);
    const storage = this.getStorage();
    if (!storage) return base;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as unknown;
      if (!isPlainObject(parsed)) return base;

      const solvedIds = dedupeStrings(parsed.solvedIds);
      const dailyCompletedDates = dedupeStrings(parsed.dailyCompletedDates, (s) => DATE_KEY_RE.test(s)).sort();
      const hasRewardedArray = Array.isArray(parsed.hintRewardedIds);
      const hintRewardedIds = hasRewardedArray
        ? capEndlessRewardIds(dedupeStrings(parsed.hintRewardedIds))
        : seedRewardedIds(solvedIds, dailyCompletedDates);

      const unlockedThemes = sanitizeUnlockedThemes(parsed.unlockedThemes);
      const unlockedTrails = sanitizeUnlockedTrails(parsed.unlockedTrails);
      const settings = sanitizeSettings(parsed.settings);
      if (!unlockedThemes.includes(settings.theme)) {
        settings.theme = 'jade';
      }
      if (!unlockedTrails.includes(settings.trailEffect)) {
        settings.trailEffect = 'mirror';
      }

      const bestStreak = Math.max(
        sanitizeNonNegInt(parsed.bestStreak),
        computeStreak(dailyCompletedDates, todayStr)
      );

      return {
        solvedIds,
        bestTimesSec: this.sanitizeBestTimes(parsed.bestTimesSec),
        inProgress: sanitizeInProgress(parsed.inProgress),
        dailyCompletedDates,
        bestStreak,
        endlessSolvedCount:
          typeof parsed.endlessSolvedCount === 'number' &&
          Number.isFinite(parsed.endlessSolvedCount) &&
          parsed.endlessSolvedCount >= 0
            ? Math.floor(parsed.endlessSolvedCount)
            : 0,
        endlessSeedCounter:
          typeof parsed.endlessSeedCounter === 'number' &&
          Number.isFinite(parsed.endlessSeedCounter) &&
          parsed.endlessSeedCounter >= 1
            ? Math.floor(parsed.endlessSeedCounter)
            : 1,
        quickPlaySolvedCount: sanitizeNonNegInt(parsed.quickPlaySolvedCount),
        tutorialSeen: parsed.tutorialSeen === true,
        hintBalance:
          typeof parsed.hintBalance === 'number' &&
          Number.isFinite(parsed.hintBalance) &&
          parsed.hintBalance >= 0
            ? Math.floor(parsed.hintBalance)
            : 5,
        lastDailyHintDate:
          typeof parsed.lastDailyHintDate === 'string' && DATE_KEY_RE.test(parsed.lastDailyHintDate)
            ? parsed.lastDailyHintDate
            : todayStr,
        hintRewardedIds,
        settings,
        unlockedAchievements: dedupeStrings(parsed.unlockedAchievements, (id) =>
          VALID_ACHIEVEMENT_IDS.has(id)
        ),
        unlockedThemes,
        puzzleStars: sanitizePuzzleStars(parsed.puzzleStars),
        claimedStarChests: sanitizeClaimedStarChests(parsed.claimedStarChests),
        unlockedTrails,
        dailyQuests: sanitizeDailyQuests(parsed.dailyQuests, todayStr),
        expeditionState: sanitizeExpeditionState(parsed.expeditionState),
        expeditionClears: sanitizeNonNegInt(parsed.expeditionClears),
        noHintSolveCount: sanitizeNonNegInt(parsed.noHintSolveCount),
        multiShapeSolveCount: sanitizeNonNegInt(parsed.multiShapeSolveCount),
        masterSolveCount: sanitizeNonNegInt(parsed.masterSolveCount)
      };
    } catch {
      return base;
    }
  }

  private persist(): void {
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors
    }
  }

  public getState(): SaveState {
    return this.state;
  }

  public getSettings(): GameSettings {
    return this.state.settings;
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    this.state.settings = sanitizeSettings({ ...this.state.settings, ...patch });
    this.persist();
  }

  public getHintBalance(): number {
    return this.state.hintBalance;
  }

  public checkAndGrantDailyHints(todayStr: string = formatLocalDateKey()): number {
    if (!DATE_KEY_RE.test(todayStr)) return 0;
    if (todayStr > this.state.lastDailyHintDate) {
      this.state.hintBalance += 5;
      this.state.lastDailyHintDate = todayStr;
      this.persist();
      return 5;
    }
    return 0;
  }

  public rewardHintForFirstSolve(rewardId: string): boolean {
    if (!rewardId || this.state.hintRewardedIds.includes(rewardId)) {
      return false;
    }
    this.state.hintRewardedIds = capEndlessRewardIds([...this.state.hintRewardedIds, rewardId]);

    this.state.hintBalance += 1;
    this.persist();
    return true;
  }

  public consumeHint(): boolean {
    if (this.state.hintBalance <= 0) {
      return false;
    }
    this.state.hintBalance -= 1;
    this.persist();
    return true;
  }

  public isSolved(puzzleId: string): boolean {
    return this.state.solvedIds.includes(puzzleId);
  }

  public markSolved(puzzleId: string, elapsedSec?: number): boolean {
    const isFirst = !this.state.solvedIds.includes(puzzleId);
    if (isFirst) {
      this.state.solvedIds.push(puzzleId);
    }
    if (elapsedSec !== undefined && Number.isFinite(elapsedSec) && elapsedSec >= 0) {
      const prev = this.state.bestTimesSec[puzzleId];
      if (prev === undefined || elapsedSec < prev) {
        this.state.bestTimesSec[puzzleId] = elapsedSec;
      }
    }
    delete this.state.inProgress[puzzleId];
    if (isFirst) {
      this.rewardHintForFirstSolve(puzzleId);
    }
    this.persist();
    return isFirst;
  }

  public saveDraft(puzzleId: string, panes: Pane[]): void {
    if (panes.length === 0) {
      delete this.state.inProgress[puzzleId];
    } else {
      this.state.inProgress[puzzleId] = panes;
    }
    this.persist();
  }

  public getDraft(puzzleId: string): Pane[] {
    return this.state.inProgress[puzzleId] ?? [];
  }

  public getValidDraft(puzzle: Pick<PuzzleDef, 'id' | 'rows' | 'cols'>): Pane[] {
    const rawDraft = this.state.inProgress[puzzle.id];
    if (!rawDraft) return [];
    if (!Array.isArray(rawDraft)) {
      delete this.state.inProgress[puzzle.id];
      this.persist();
      return [];
    }

    const usedCells = new Set<string>();
    const validPanes: Pane[] = [];

    for (const rawPane of rawDraft) {
      const pane = sanitizePane(rawPane, puzzle.rows, puzzle.cols);
      if (!pane) {
        delete this.state.inProgress[puzzle.id];
        this.persist();
        return [];
      }
      for (const cell of pane.cells) {
        const key = `${cell.r},${cell.c}`;
        if (usedCells.has(key)) {
          delete this.state.inProgress[puzzle.id];
          this.persist();
          return [];
        }
        usedCells.add(key);
      }
      validPanes.push(pane);
    }

    return validPanes;
  }

  public markDailyCompleted(dateStr: string): boolean {
    const isFirst = !this.state.dailyCompletedDates.includes(dateStr);
    if (isFirst) {
      this.state.dailyCompletedDates.push(dateStr);
      this.state.dailyCompletedDates.sort();
      const streakAtDate = computeStreak(this.state.dailyCompletedDates, dateStr);
      const streakAtDefault = computeStreak(this.state.dailyCompletedDates, this.defaultTodayStr);
      this.state.bestStreak = Math.max(this.state.bestStreak, streakAtDate, streakAtDefault);
      this.rewardHintForFirstSolve(`daily-${dateStr}`);
      this.persist();
    }
    return isFirst;
  }

  public markEndlessSolved(puzzleId: string): { count: number; hintGranted: boolean } {
    this.state.endlessSolvedCount += 1;
    this.state.endlessSeedCounter += 1;
    const hintGranted = this.rewardHintForFirstSolve(puzzleId);
    this.persist();
    return { count: this.state.endlessSolvedCount, hintGranted };
  }

  public incrementEndlessSolved(puzzleId?: string): number {
    this.state.endlessSolvedCount += 1;
    this.state.endlessSeedCounter += 1;
    if (puzzleId) {
      this.rewardHintForFirstSolve(puzzleId);
    }
    this.persist();
    return this.state.endlessSolvedCount;
  }

  public markQuickPlaySolved(puzzleId: string): { count: number; hintGranted: boolean } {
    this.state.quickPlaySolvedCount += 1;
    this.state.endlessSeedCounter += 1;
    const hintGranted = this.rewardHintForFirstSolve(puzzleId);
    this.persist();
    return { count: this.state.quickPlaySolvedCount, hintGranted };
  }

  public nextEndlessSeed(): number {
    const val = this.state.endlessSeedCounter;
    this.state.endlessSeedCounter += 1;
    this.persist();
    return val;
  }

  public markTutorialSeen(): void {
    this.state.tutorialSeen = true;
    this.persist();
  }

  public getUnlockedThemes(): ThemeId[] {
    return [...this.state.unlockedThemes];
  }

  public isThemeUnlocked(themeId: ThemeId): boolean {
    return this.state.unlockedThemes.includes(themeId);
  }

  public unlockAchievement(id: string, rewardHints: number, unlockTheme?: ThemeId): boolean {
    if (!id || !VALID_ACHIEVEMENT_IDS.has(id) || this.state.unlockedAchievements.includes(id)) {
      return false;
    }
    this.state.unlockedAchievements.push(id);
    const hints =
      typeof rewardHints === 'number' && Number.isFinite(rewardHints) && rewardHints > 0
        ? Math.floor(rewardHints)
        : 0;
    this.state.hintBalance += hints;
    if (unlockTheme && VALID_THEMES.has(unlockTheme) && !this.state.unlockedThemes.includes(unlockTheme)) {
      this.state.unlockedThemes.push(unlockTheme);
    }
    this.persist();
    return true;
  }

  public getPuzzleStars(puzzleId: string): 0 | 1 | 2 | 3 {
    return this.state.puzzleStars[puzzleId] ?? 0;
  }

  public getTotalStars(): number {
    let total = 0;
    for (const s of Object.values(this.state.puzzleStars)) {
      total += s;
    }
    return total;
  }

  public getThreeStarCount(): number {
    let count = 0;
    for (const s of Object.values(this.state.puzzleStars)) {
      if (s === 3) count += 1;
    }
    return count;
  }

  public recordPuzzleStars(
    puzzleId: string,
    stars: 1 | 2 | 3
  ): { updated: boolean; totalStars: number; newlyClaimedChests: number[]; hintsGranted: number } {
    if (!isStarEligiblePuzzleId(puzzleId) || (stars !== 1 && stars !== 2 && stars !== 3)) {
      return {
        updated: false,
        totalStars: this.getTotalStars(),
        newlyClaimedChests: [],
        hintsGranted: 0
      };
    }

    const prev = this.state.puzzleStars[puzzleId] ?? 0;
    const nextStars = Math.max(prev, stars) as 1 | 2 | 3;
    const updated = nextStars > prev;
    if (updated) {
      this.state.puzzleStars[puzzleId] = nextStars;
    }

    const totalStars = this.getTotalStars();
    const newlyClaimedChests: number[] = [];
    for (let m = STAR_CHEST_STEP; m <= totalStars; m += STAR_CHEST_STEP) {
      if (!this.state.claimedStarChests.includes(m)) {
        this.state.claimedStarChests.push(m);
        newlyClaimedChests.push(m);
      }
    }

    let hintsGranted = 0;
    if (newlyClaimedChests.length > 0) {
      this.state.claimedStarChests.sort((a, b) => a - b);
      hintsGranted = newlyClaimedChests.length * STAR_CHEST_REWARD;
      this.state.hintBalance += hintsGranted;
    }

    if (updated || newlyClaimedChests.length > 0) {
      this.persist();
    }

    return {
      updated,
      totalStars,
      newlyClaimedChests,
      hintsGranted
    };
  }

  public getNextStarChestInfo(): {
    totalStars: number;
    nextMilestone: number;
    remaining: number;
    claimedCount: number;
  } {
    const totalStars = this.getTotalStars();
    const claimedSet = new Set(this.state.claimedStarChests);
    let nextMilestone = STAR_CHEST_STEP;
    while (claimedSet.has(nextMilestone)) {
      nextMilestone += STAR_CHEST_STEP;
    }
    return {
      totalStars,
      nextMilestone,
      remaining: Math.max(0, nextMilestone - totalStars),
      claimedCount: this.state.claimedStarChests.length
    };
  }

  public getUnlockedTrails(): TrailEffectId[] {
    return [...this.state.unlockedTrails];
  }

  public isTrailUnlocked(id: TrailEffectId): boolean {
    return this.state.unlockedTrails.includes(id);
  }

  public syncUnlockedTrails(totalStars: number = this.getTotalStars()): TrailEffectId[] {
    const newlyUnlocked = evaluateUnlockedTrails(totalStars, this.state.unlockedTrails);
    if (newlyUnlocked.length > 0) {
      this.state.unlockedTrails = sanitizeUnlockedTrails([
        ...this.state.unlockedTrails,
        ...newlyUnlocked
      ]);
      this.persist();
    }
    return newlyUnlocked;
  }

  public syncDailyQuests(todayStr: string = formatLocalDateKey()): DailyQuestState {
    const validToday = DATE_KEY_RE.test(todayStr) ? todayStr : this.defaultTodayStr;
    if (this.state.dailyQuests.date !== validToday) {
      this.state.dailyQuests = { date: validToday, progress: {}, claimedIds: [] };
      this.persist();
    }
    return this.state.dailyQuests;
  }

  public recordDailyQuestProgress(
    event: DailyQuestProgressEvent,
    todayStr: string = formatLocalDateKey()
  ): { completedQuests: DailyQuestDef[]; hintsGranted: number; state: DailyQuestState } {
    this.syncDailyQuests(todayStr);
    const quests = getDailyQuestsForDate(this.state.dailyQuests.date);
    const completedQuests: DailyQuestDef[] = [];
    let hintsGranted = 0;
    let changed = false;

    for (const quest of quests) {
      let matches = false;
      switch (quest.kind) {
        case 'solve_any':
          matches = true;
          break;
        case 'solve_no_hint':
          matches = event.usedHintCount === 0 || event.noHint === true;
          break;
        case 'earn_three_stars':
          matches = event.stars === 3;
          break;
        case 'solve_hard_master':
          matches = event.difficulty === 'hard' || event.difficulty === 'master';
          break;
      }
      if (!matches) continue;

      const prev = this.state.dailyQuests.progress[quest.id] ?? 0;
      if (prev < quest.target) {
        this.state.dailyQuests.progress[quest.id] = prev + 1;
        changed = true;
      }

      const current = this.state.dailyQuests.progress[quest.id] ?? 0;
      if (current >= quest.target && !this.state.dailyQuests.claimedIds.includes(quest.id)) {
        this.state.dailyQuests.claimedIds.push(quest.id);
        this.state.hintBalance += quest.hintReward;
        hintsGranted += quest.hintReward;
        completedQuests.push(quest);
        changed = true;
      }
    }

    if (changed) {
      this.persist();
    }

    return {
      completedQuests,
      hintsGranted,
      state: this.state.dailyQuests
    };
  }

  public getExpeditionState(): ExpeditionProgress | null {
    return this.state.expeditionState;
  }

  public setExpeditionState(state: ExpeditionProgress | null): void {
    this.state.expeditionState = state === null ? null : sanitizeExpeditionState(state);
    this.persist();
  }

  public completeExpedition(rewardHints: number): number {
    this.state.expeditionState = null;
    this.state.expeditionClears += 1;
    const hints =
      typeof rewardHints === 'number' && Number.isFinite(rewardHints) && rewardHints > 0
        ? Math.floor(rewardHints)
        : 0;
    this.state.hintBalance += hints;
    this.persist();
    return this.state.expeditionClears;
  }

  public recordSolveStats(meta: { multiShape?: boolean; master?: boolean; usedHint?: boolean }): void {
    if (meta.multiShape) {
      this.state.multiShapeSolveCount += 1;
    }
    if (meta.master) {
      this.state.masterSolveCount += 1;
    }
    if (meta.usedHint === false) {
      this.state.noHintSolveCount += 1;
    }
    this.persist();
  }

  public resetProgress(todayStr: string = formatLocalDateKey()): void {
    const keepSettings = { ...this.state.settings };
    const validToday = DATE_KEY_RE.test(todayStr) ? todayStr : this.defaultTodayStr;
    this.state = createInitialSaveState(validToday);
    if (!this.state.unlockedThemes.includes(keepSettings.theme)) {
      keepSettings.theme = 'jade';
    }
    if (!this.state.unlockedTrails.includes(keepSettings.trailEffect)) {
      keepSettings.trailEffect = 'mirror';
    }
    this.state.settings = keepSettings;
    this.persist();
  }
}
