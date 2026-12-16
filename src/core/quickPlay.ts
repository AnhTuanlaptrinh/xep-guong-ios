import { generatePuzzle, type Difficulty, type RuleCategory } from './generator';
import type { PuzzleDef } from './types';

const QUICK_PLAY_RULES: RuleCategory[] = [
  'number_rect',
  'shape_fixed',
  'one_shape',
  'shape_palette',
  'shape_quota',
  'freeform_mix',
  'star',
  'sun_moon'
];

export function quickPlayDifficultyForSolved(totalSolved: number): Difficulty {
  const safe = Number.isFinite(totalSolved) && totalSolved > 0 ? Math.floor(totalSolved) : 0;
  if (safe < 15) return 'easy';
  if (safe < 75) return 'medium';
  if (safe < 200) return 'hard';
  return 'master';
}

export function buildQuickPlayPuzzle(totalSolved: number, seed: number): PuzzleDef {
  const safeSeed = seed >>> 0;
  const difficulty = quickPlayDifficultyForSolved(totalSolved);
  const ruleType = QUICK_PLAY_RULES[safeSeed % QUICK_PLAY_RULES.length];

  return generatePuzzle({
    id: `gen-quick-${safeSeed}`,
    titleVi: 'Ván Nhanh',
    titleEn: 'Quick Play',
    ruleType,
    difficulty,
    seed: safeSeed,
    allowWalls: difficulty !== 'easy' || safeSeed % 2 === 0
  });
}
