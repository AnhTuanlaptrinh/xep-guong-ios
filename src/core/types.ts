export interface Coord {
  r: number;
  c: number;
}

export type Clue =
  | { r: number; c: number; kind: 'number'; value: number }
  | { r: number; c: number; kind: 'star' }
  | { r: number; c: number; kind: 'sun' }
  | { r: number; c: number; kind: 'moon' };

export interface ShapeTemplate {
  id: string;
  labelVi: string;
  labelEn: string;
  cells: Coord[];
}

export type RuleCard =
  | { type: 'number_rect' }
  | { type: 'shape_fixed'; template: ShapeTemplate; allowFlip: boolean }
  | { type: 'one_shape'; candidates: ShapeTemplate[]; allowFlip: boolean }
  | { type: 'shape_palette'; candidates: ShapeTemplate[]; allowFlip: boolean }
  | { type: 'shape_quota'; quotas: { template: ShapeTemplate; count: number }[]; allowFlip: boolean }
  | { type: 'freeform_mix'; variant: 'area_freeform' | 'hybrid_clues' }
  | { type: 'star'; pieceSize?: number; rectOnly?: boolean }
  | { type: 'sun_moon'; pieceSize?: number; rectOnly?: boolean };

export type RuleCategory = RuleCard['type'];

export type Difficulty = 'easy' | 'medium' | 'hard' | 'master';

export interface PuzzleDef {
  id: string;
  shoreId?: number;
  indexInShore?: number;
  difficulty?: Difficulty;
  titleVi: string;
  titleEn: string;
  rows: number;
  cols: number;
  walls: string[];
  clues: Clue[];
  rule: RuleCard;
  solution: Coord[][];
}

export interface Pane {
  id: string;
  cells: Coord[];
  colorIndex: number;
  locked?: boolean;
}

export type PaneInvalidReason =
  | 'disconnected'
  | 'wall_straddle'
  | 'not_rectangle'
  | 'wrong_clue_count'
  | 'wrong_size'
  | 'shape_mismatch'
  | 'one_shape_conflict'
  | 'missing_star'
  | 'too_many_stars'
  | 'missing_sun_moon'
  | 'too_many_sun_moon'
  | 'quota_exceeded';

export interface PaneStatus {
  valid: boolean;
  reason?: PaneInvalidReason;
}

export interface BoardEvaluation {
  paneStatuses: Record<string, PaneStatus>;
  activeCandidateIds?: string[];
  quotaCounts?: Record<string, { placed: number; required: number }>;
  coveredCount: number;
  totalCells: number;
  isSolved: boolean;
}

export interface ShoreDef {
  id: number;
  nameVi: string;
  nameEn: string;
  subtitleVi: string;
  subtitleEn: string;
  accentColor: string;
  unlockRequired: number;
  primaryRule?: RuleCategory;
  puzzleIds?: string[];
  puzzles: PuzzleDef[];
}
