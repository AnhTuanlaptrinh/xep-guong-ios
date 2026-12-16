import type { PuzzleDef } from './types';

export const STAR_CHEST_STEP = 25;
export const STAR_CHEST_REWARD = 3;

const STAR_ELIGIBLE_ID_RE = /^(shore-\d+-\d+|daily-\d{4}-\d{2}-\d{2})$/;

export function isStarEligiblePuzzleId(puzzleId: string): boolean {
  return STAR_ELIGIBLE_ID_RE.test(puzzleId);
}

export function getParTimeSec(puzzle: Pick<PuzzleDef, 'rows' | 'cols' | 'difficulty'>): number {
  const multiplier = puzzle.difficulty === 'master' ? 4 : puzzle.difficulty === 'hard' ? 3 : 2.5;
  return Math.max(30, Math.round(puzzle.rows * puzzle.cols * multiplier));
}

export function computePuzzleStars(params: {
  usedHintCount: number;
  elapsedSec?: number;
  parTimeSec?: number;
}): 1 | 2 | 3 {
  const hints =
    Number.isFinite(params.usedHintCount) && params.usedHintCount > 0
      ? Math.floor(params.usedHintCount)
      : 0;
  if (hints >= 2) return 1;
  if (hints === 1) return 2;

  const hasTiming =
    params.elapsedSec !== undefined &&
    params.parTimeSec !== undefined &&
    Number.isFinite(params.elapsedSec) &&
    Number.isFinite(params.parTimeSec) &&
    params.elapsedSec >= 0 &&
    params.parTimeSec > 0;

  if (hasTiming && params.elapsedSec! > params.parTimeSec!) {
    return 2;
  }
  return 3;
}
