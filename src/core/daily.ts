import { generatePuzzle, type Difficulty, type RuleCategory } from './generator';
import type { PuzzleDef } from './types';

function hashDateStr(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekdayFromDateKey(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  // Use UTC noon to avoid timezone/DST drift
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
}

export function addDaysToDateKey(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getDailyPuzzle(dateStr: string): PuzzleDef {
  const seed = hashDateStr(`daily-glass:${dateStr}`);
  const weekday = getWeekdayFromDateKey(dateStr); // 0 Sun, 1 Mon ... 6 Sat
  // Mon/Tue gentle -> Wed/Thu/Fri medium -> Sat hard -> Sun master
  const difficulty: Difficulty =
    weekday === 1 || weekday === 2
      ? 'easy'
      : weekday === 0
        ? 'master'
        : weekday === 6
          ? 'hard'
          : 'medium';

  const ruleCycle: RuleCategory[] = [
    'sun_moon',     // Sun
    'number_rect',  // Mon
    'shape_palette',// Tue
    'one_shape',    // Wed
    'freeform_mix', // Thu
    'shape_quota',  // Fri
    'star'          // Sat
  ];

  const ruleType = ruleCycle[weekday];
  const puzzle = generatePuzzle({
    id: `daily-${dateStr}`,
    titleVi: `Kính Ngày ${dateStr}`,
    titleEn: `Daily Glass ${dateStr}`,
    ruleType,
    difficulty,
    seed,
    allowWalls: weekday !== 1
  });

  return puzzle;
}

export function computeStreak(completedDates: string[], todayStr: string): number {
  const set = new Set(completedDates);
  let cursor = todayStr;
  if (!set.has(cursor)) {
    const yesterday = addDaysToDateKey(todayStr, -1);
    if (!set.has(yesterday)) return 0;
    cursor = yesterday;
  }

  let streak = 0;
  while (set.has(cursor)) {
    streak++;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}
