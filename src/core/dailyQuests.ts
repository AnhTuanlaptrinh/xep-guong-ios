export type DailyQuestKind =
  | 'solve_any'
  | 'solve_no_hint'
  | 'earn_three_stars'
  | 'solve_hard_master';

export interface DailyQuestDef {
  id: string;
  kind: DailyQuestKind;
  titleVi: string;
  titleEn: string;
  target: number;
  hintReward: number;
}

export interface DailyQuestState {
  date: string;
  progress: Record<string, number>;
  claimedIds: string[];
}

const QUEST_POOL: DailyQuestDef[] = [
  {
    id: 'dq_solve_any_3',
    kind: 'solve_any',
    titleVi: 'Giải 3 màn bất kỳ trong ngày',
    titleEn: 'Solve any 3 boards today',
    target: 3,
    hintReward: 1
  },
  {
    id: 'dq_no_hint_2',
    kind: 'solve_no_hint',
    titleVi: 'Hoàn thành 2 màn không dùng Gợi ý',
    titleEn: 'Solve 2 boards without Hints',
    target: 2,
    hintReward: 2
  },
  {
    id: 'dq_three_stars_2',
    kind: 'earn_three_stars',
    titleVi: 'Đạt 3★ Hoàn Mỹ ở 2 màn chơi',
    titleEn: 'Earn 3★ Perfect on 2 boards',
    target: 2,
    hintReward: 2
  },
  {
    id: 'dq_hard_master_1',
    kind: 'solve_hard_master',
    titleVi: 'Vượt qua 1 màn độ khó Khó hoặc Đại Sư',
    titleEn: 'Clear 1 Hard or Master board',
    target: 1,
    hintReward: 2
  }
];

function hashDateKey(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailyQuestsForDate(dateStr: string): DailyQuestDef[] {
  const pool = [...QUEST_POOL];
  let state = hashDateKey(dateStr || '2026-01-01');
  for (let i = pool.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}
