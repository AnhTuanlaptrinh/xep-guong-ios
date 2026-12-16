import { generatePuzzle, type Difficulty, type RuleCategory } from '../core/generator';
import type { PuzzleDef, ShoreDef } from '../core/types';

export const TOTAL_CAMPAIGN_SHORES = 80;
export const PUZZLES_PER_SHORE = 15;
export const TOTAL_CAMPAIGN_BOARDS = TOTAL_CAMPAIGN_SHORES * PUZZLES_PER_SHORE;

interface ShoreBlueprint {
  id: number;
  nameVi: string;
  nameEn: string;
  subtitleVi: string;
  subtitleEn: string;
  accentColor: string;
  unlockRequired: number;
  ruleForIndex: (idx: number) => {
    ruleType: RuleCategory;
    difficulty: Difficulty;
    rows?: number;
    cols?: number;
    allowWalls?: boolean;
    rectOnly?: boolean;
    pieceSize?: number;
    maxArea?: number;
  };
}

const WAVE_DIFFS: Difficulty[] = [
  'medium',
  'hard',
  'medium',
  'hard',
  'master',
  'medium',
  'hard',
  'master',
  'hard',
  'medium',
  'master',
  'hard',
  'master'
];

function waveDifficulty(i: number, warmup: [Difficulty, Difficulty] = ['easy', 'medium']): Difficulty {
  if (i === 0) return warmup[0];
  if (i === 1) return warmup[1];
  return WAVE_DIFFS[i - 2];
}

function dimsForRuleAndDiff(
  ruleType: RuleCategory,
  difficulty: Difficulty,
  i: number,
  pieceSize?: number
): [number, number] {
  if (ruleType === 'one_shape' || ruleType === 'shape_fixed') {
    if (pieceSize === 5) {
      if (difficulty === 'easy') return [4, 5];
      if (difficulty === 'medium') return [5, 6];
      if (difficulty === 'hard') return [5, 8];
      return i % 2 === 0 ? [6, 10] : [8, 5];
    }
    if (pieceSize === 3) {
      if (difficulty === 'easy') return [3, 6];
      if (difficulty === 'medium') return [6, 6];
      if (difficulty === 'hard') return [6, 9];
      return [9, 9];
    }
    if (difficulty === 'easy') return [4, 4];
    if (difficulty === 'medium') return i % 2 === 0 ? [4, 6] : [5, 6];
    if (difficulty === 'hard') return i % 2 === 0 ? [6, 6] : [6, 8];
    return i % 3 === 0 ? [9, 9] : i % 2 === 0 ? [8, 8] : [6, 9];
  }
  if (ruleType === 'shape_palette' || ruleType === 'shape_quota') {
    if (difficulty === 'easy') return i % 2 === 0 ? [4, 4] : [4, 5];
    if (difficulty === 'medium') return i % 2 === 0 ? [4, 6] : [5, 6];
    if (difficulty === 'hard') return i % 2 === 0 ? [6, 6] : [6, 8];
    return i % 3 === 0 ? [9, 9] : i % 2 === 0 ? [8, 8] : [8, 9];
  }
  if (difficulty === 'easy') return i % 2 === 0 ? [4, 4] : [4, 5];
  if (difficulty === 'medium') return i % 2 === 0 ? [5, 6] : [6, 6];
  if (difficulty === 'hard') return i % 2 === 0 ? [6, 7] : [7, 7];
  return i % 2 === 0 ? [8, 8] : [9, 9];
}

function makeWaveRuleForIndex(
  cycle: RuleCategory[],
  warmup: [Difficulty, Difficulty] = ['easy', 'medium'],
  opts?: { masterMaxArea?: number; hardMaxArea?: number; defaultMaxArea?: number }
): ShoreBlueprint['ruleForIndex'] {
  return (i) => {
    const difficulty = waveDifficulty(i, warmup);
    const ruleType = cycle[i % cycle.length];
    const pieceSize =
      (ruleType === 'one_shape' || ruleType === 'shape_fixed') && difficulty === 'master' && i % 4 === 2
        ? 3
        : ruleType === 'shape_fixed' && difficulty === 'hard' && i % 3 === 0
          ? 5
          : undefined;
    const [rows, cols] = dimsForRuleAndDiff(ruleType, difficulty, i, pieceSize);
    return {
      ruleType,
      difficulty,
      rows,
      cols,
      pieceSize,
      rectOnly: ruleType === 'star' || ruleType === 'sun_moon' ? i % 2 === 0 : undefined,
      maxArea:
        difficulty === 'master'
          ? (opts?.masterMaxArea ?? 14)
          : difficulty === 'hard'
            ? (opts?.hardMaxArea ?? 11)
            : (opts?.defaultMaxArea ?? 8),
      allowWalls: i >= 1
    };
  };
}

const SHORE_BLUEPRINTS: ShoreBlueprint[] = [
  {
    id: 1,
    nameVi: 'Bờ Sương Sớm',
    nameEn: 'The Dawn Shore',
    subtitleVi: 'Số diện tích, Kính chữ nhật & Khai mở tự do',
    subtitleEn: 'Area Numbers, Rectangles & First Freeform',
    accentColor: '#38BDF8',
    unlockRequired: 0,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i, ['easy', 'easy']);
      const mix: RuleCategory =
        i === 5
          ? 'freeform_mix'
          : i === 10
            ? 'shape_palette'
            : i === 13
              ? 'shape_quota'
              : i >= 4 && i % 5 === 4
                ? 'star'
                : i >= 6 && i % 5 === 3
                  ? 'shape_fixed'
                  : 'number_rect';
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly: mix === 'star' ? true : undefined,
        maxArea: difficulty === 'master' ? 12 : difficulty === 'hard' ? 9 : 6,
        allowWalls: i >= 2
      };
    }
  },
  {
    id: 2,
    nameVi: 'Vườn Kính Chữ L',
    nameEn: 'The L-Glass Garden',
    subtitleVi: 'Hình mẫu cố định, Bộ hình & Chỉ tiêu',
    subtitleEn: 'Fixed Shapes, Palettes & Quotas',
    accentColor: '#34D399',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i, ['easy', 'easy']);
      const mix: RuleCategory =
        i === 4
          ? 'shape_palette'
          : i === 9
            ? 'shape_quota'
            : i === 12
              ? 'freeform_mix'
              : i >= 3 && i % 5 === 4
                ? 'one_shape'
                : i >= 5 && i % 5 === 2
                  ? 'star'
                  : 'shape_fixed';
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        allowWalls: i >= 2
      };
    }
  },
  {
    id: 3,
    nameVi: 'Thung Lũng Đồng Hình',
    nameEn: 'One-Shape Hollow',
    subtitleVi: 'Tìm duy nhất 1 hình lát kín bảng',
    subtitleEn: 'One-Shape Deduction Boards',
    accentColor: '#A78BFA',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i, ['easy', 'easy']);
      const pieceSize = difficulty === 'master' && i % 2 === 1 ? 3 : i % 4 === 3 ? 5 : undefined;
      const [rows, cols] = dimsForRuleAndDiff('one_shape', difficulty, i, pieceSize);
      return {
        ruleType: 'one_shape',
        difficulty,
        rows,
        cols,
        pieceSize,
        allowWalls: true
      };
    }
  },
  {
    id: 4,
    nameVi: 'Vịnh Sao Khuê',
    nameEn: 'Starlight Cove',
    subtitleVi: 'Ngôi sao đơn & Kính tự do đa manh mối',
    subtitleEn: 'Single Stars & Freeform Clues',
    accentColor: '#FBBF24',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i, ['easy', 'easy']);
      const mix: RuleCategory =
        i === 6
          ? 'freeform_mix'
          : i === 11
            ? 'shape_palette'
            : i >= 4 && i % 5 === 4
              ? 'sun_moon'
              : i >= 5 && i % 5 === 2
                ? 'number_rect'
                : 'star';
      const rectOnly = mix === 'star' || mix === 'sun_moon' ? i % 2 === 0 : undefined;
      const pieceSize = mix === 'star' && difficulty !== 'easy' ? (i % 3 === 0 ? 3 : 4) : undefined;
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i, pieceSize);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly,
        pieceSize,
        maxArea: difficulty === 'master' ? 12 : 9,
        allowWalls: i >= 2
      };
    }
  },
  {
    id: 5,
    nameVi: 'Đỉnh Nhật Nguyệt',
    nameEn: 'Sun & Moon Heights',
    subtitleVi: 'Mặt trời, Mặt trăng & Chỉ tiêu đa hình',
    subtitleEn: 'Suns, Moons & Multi-Shape Quotas',
    accentColor: '#FB7185',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i, ['easy', 'medium']);
      const mix: RuleCategory =
        i === 6
          ? 'shape_quota'
          : i === 11
            ? 'freeform_mix'
            : i >= 4 && i % 5 === 4
              ? 'star'
              : i >= 5 && i % 5 === 2
                ? 'shape_fixed'
                : 'sun_moon';
      const rectOnly = mix === 'sun_moon' || mix === 'star' ? i % 2 === 1 : undefined;
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly,
        allowWalls: i >= 2
      };
    }
  },
  {
    id: 6,
    nameVi: 'Thánh Đường Kính Màu',
    nameEn: 'Cathedral of Glass',
    subtitleVi: 'Tổng hợp sóng 2★–4★ mọi thẻ luật',
    subtitleEn: '2★–4★ Wave Mix Across All Rules',
    accentColor: '#2DD4BF',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const cycle: RuleCategory[] = [
        'number_rect',
        'one_shape',
        'shape_palette',
        'star',
        'shape_quota',
        'sun_moon',
        'freeform_mix',
        'shape_fixed'
      ];
      const ruleType = i < 2 ? (i === 0 ? 'number_rect' : 'shape_palette') : cycle[i % cycle.length];
      const [rows, cols] = dimsForRuleAndDiff(ruleType, difficulty, i);
      return {
        ruleType,
        difficulty,
        rows,
        cols,
        rectOnly: ruleType === 'star' || ruleType === 'sun_moon' ? i % 2 === 0 : undefined,
        maxArea: difficulty === 'master' ? 14 : 9,
        allowWalls: true
      };
    }
  },
  {
    id: 7,
    nameVi: 'Quần Đảo Ngũ Giác',
    nameEn: 'Pentomino Isles',
    subtitleVi: 'Mảnh kính ngũ giác 5 ô & Bộ hình đa dạng',
    subtitleEn: 'Area-5 Pentominoes & Shape Palettes',
    accentColor: '#10B981',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const mix: RuleCategory =
        i === 5
          ? 'shape_palette'
          : i === 10
            ? 'shape_quota'
            : i >= 4 && i % 5 === 4
              ? 'star'
              : i >= 5 && i % 5 === 2
                ? 'one_shape'
                : 'shape_fixed';
      const pieceSize = mix === 'shape_fixed' || mix === 'one_shape' || mix === 'star' ? 5 : undefined;
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i, pieceSize);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        pieceSize,
        rectOnly: mix === 'star' ? false : undefined,
        allowWalls: true
      };
    }
  },
  {
    id: 8,
    nameVi: 'Eo Biển Đối Xứng',
    nameEn: 'Mirror Strait',
    subtitleVi: 'One-Shape nâng cao 2–3 ứng viên',
    subtitleEn: 'Advanced One-Shape Deduction',
    accentColor: '#8B5CF6',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const pieceSize = difficulty === 'master' && i % 2 === 0 ? 3 : i % 3 === 2 ? 4 : undefined;
      const [rows, cols] = dimsForRuleAndDiff('one_shape', difficulty, i, pieceSize);
      return {
        ruleType: 'one_shape',
        difficulty,
        rows,
        cols,
        pieceSize,
        allowWalls: true
      };
    }
  },
  {
    id: 9,
    nameVi: 'Rạn San Hô Song Tinh',
    nameEn: 'Twin-Star Reef',
    subtitleVi: 'Chòm sao & Đa hình tự do trên lưới lớn',
    subtitleEn: 'Stars & Freeform Mix on Large Sheets',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const mix: RuleCategory =
        i === 6
          ? 'freeform_mix'
          : i === 11
            ? 'shape_quota'
            : i >= 4 && i % 5 === 4
              ? 'number_rect'
              : i >= 5 && i % 5 === 2
                ? 'sun_moon'
                : 'star';
      const rectOnly = mix === 'star' || mix === 'sun_moon' ? i % 2 === 0 : undefined;
      const pieceSize = mix === 'star' && difficulty !== 'easy' ? (i % 3 === 0 ? 3 : 4) : undefined;
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i, pieceSize);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly,
        pieceSize,
        maxArea: difficulty === 'master' ? 14 : 10,
        allowWalls: true
      };
    }
  },
  {
    id: 10,
    nameVi: 'Vịnh Nguyệt Thực',
    nameEn: 'Eclipse Bay',
    subtitleVi: 'Nhật Nguyệt & Tập hợp hình tới lưới 9×9',
    subtitleEn: 'Suns, Moons & Shape Palettes up to 9×9',
    accentColor: '#EC4899',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const mix: RuleCategory =
        i === 6
          ? 'shape_palette'
          : i === 12
            ? 'freeform_mix'
            : i >= 4 && i % 5 === 4
              ? 'star'
              : i >= 5 && i % 5 === 2
                ? 'shape_fixed'
                : 'sun_moon';
      const rectOnly = mix === 'sun_moon' || mix === 'star' ? i % 2 === 0 : undefined;
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly,
        allowWalls: true
      };
    }
  },
  {
    id: 11,
    nameVi: 'Hải Đăng Số Học',
    nameEn: 'Lighthouse Matrix',
    subtitleVi: 'Mảnh chữ nhật diện tích lớn & Chỉ tiêu hình',
    subtitleEn: 'Large Rectangles & Shape Quotas',
    accentColor: '#06B6D4',
    unlockRequired: 8,
    ruleForIndex: (i) => {
      const difficulty = waveDifficulty(i);
      const mix: RuleCategory =
        i === 5
          ? 'shape_quota'
          : i === 11
            ? 'freeform_mix'
            : i >= 4 && i % 5 === 4
              ? 'star'
              : i >= 5 && i % 5 === 2
                ? 'sun_moon'
                : 'number_rect';
      const [rows, cols] = dimsForRuleAndDiff(mix, difficulty, i);
      return {
        ruleType: mix,
        difficulty,
        rows,
        cols,
        rectOnly: mix === 'star' || mix === 'sun_moon' ? true : undefined,
        maxArea: difficulty === 'master' ? 14 : difficulty === 'hard' ? 11 : 8,
        allowWalls: true
      };
    }
  },
  {
    id: 12,
    nameVi: 'Đỉnh Quang Minh',
    nameEn: 'Prism Citadel',
    subtitleVi: 'Thử thách 8×8 & 9×9 mọi thẻ luật',
    subtitleEn: '8×8 & 9×9 Wave Mix Across All Rules',
    accentColor: '#F97316',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'one_shape', 'star', 'shape_quota', 'sun_moon', 'freeform_mix', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 13,
    nameVi: 'Quần Đảo Lưu Ly',
    nameEn: 'Cobalt Archipelago',
    subtitleVi: 'Vách ngăn chiến thuật & Đa hình sóng 2★–4★',
    subtitleEn: 'Tactical Walls & Multi-Shape Waves',
    accentColor: '#3B82F6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_fixed', 'shape_quota', 'star', 'freeform_mix', 'number_rect', 'shape_palette', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 10 }
    )
  },
  {
    id: 14,
    nameVi: 'Vực Thẳm Hổ Phách',
    nameEn: 'Amber Abyss',
    subtitleVi: 'Nhật Nguyệt, Bộ hình & Lưới sâu 8×8–9×9',
    subtitleEn: 'Suns, Moons & Palettes up to 9×9',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'shape_palette', 'one_shape', 'freeform_mix', 'number_rect', 'shape_quota', 'star'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 11 }
    )
  },
  {
    id: 15,
    nameVi: 'Mê Cung Ngọc Lục',
    nameEn: 'Emerald Labyrinth',
    subtitleVi: 'Mê cung vách vàng & Ngũ giác biến hóa',
    subtitleEn: 'Golden Wall Mazes & Shifting Pentominoes',
    accentColor: '#10B981',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'shape_quota', 'shape_fixed', 'freeform_mix', 'sun_moon', 'shape_palette', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 16,
    nameVi: 'Vương Miện Hải Đăng',
    nameEn: 'Crown of the Lighthouse',
    subtitleVi: 'Giao điểm 16 Vùng Đầu • Khởi đầu hành trình mới',
    subtitleEn: 'Gateway of the 16th Shore • New Horizons',
    accentColor: '#F43F5E',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'freeform_mix', 'one_shape', 'star', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 17,
    nameVi: 'Vịnh Bộ Hình Sắc',
    nameEn: 'Palette Cove',
    subtitleVi: 'Tự do phối hợp 2–4 mẫu kính trên cùng mặt lưới',
    subtitleEn: 'Combine 2–4 Shape Templates on One Sheet',
    accentColor: '#14B8A6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_palette', 'freeform_mix', 'shape_palette', 'shape_quota'],
      ['easy', 'medium']
    )
  },
  {
    id: 18,
    nameVi: 'Xưởng Chỉ Tiêu Kính',
    nameEn: 'Quota Atelier',
    subtitleVi: 'Cân bằng đúng số lượng từng khuôn kính',
    subtitleEn: 'Match Exact Counts for Each Glass Template',
    accentColor: '#E11D48',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'shape_quota', 'shape_palette', 'shape_quota', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 19,
    nameVi: 'Bãi Đá Tự Do',
    nameEn: 'Freeform Atoll',
    subtitleVi: 'Mảnh kính uốn lượn & manh mối lai đa tầng',
    subtitleEn: 'Organic Polyominoes & Hybrid Clues',
    accentColor: '#0EA5E9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'freeform_mix', 'star', 'freeform_mix', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 20,
    nameVi: 'Mũi Thạch Anh Tím',
    nameEn: 'Amethyst Cape',
    subtitleVi: 'Ngũ giác V5 & W5 đối đầu mê cung vách đồng',
    subtitleEn: 'V5 & W5 Pentominoes in Brass Mazes',
    accentColor: '#9333EA',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'one_shape', 'freeform_mix', 'shape_fixed'],
      ['easy', 'medium']
    )
  },
  {
    id: 21,
    nameVi: 'Hồ Thủy Triều Bạc',
    nameEn: 'Silver Tide Lagoon',
    subtitleVi: 'Đo diện tích tự do & phân tách không chữ nhật',
    subtitleEn: 'Freeform Area Sums & Non-Rect Splits',
    accentColor: '#64748B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'number_rect', 'shape_palette', 'freeform_mix', 'shape_quota'],
      ['easy', 'medium']
    )
  },
  {
    id: 22,
    nameVi: 'Pháo Đài Hoàng Kim',
    nameEn: 'Gilded Bastion',
    subtitleVi: 'Vách đồng dày đặc chia cắt khối vuông & chữ T',
    subtitleEn: 'Dense Brass Walls Splitting T & O Panes',
    accentColor: '#D97706',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'number_rect', 'shape_palette', 'star', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 23,
    nameVi: 'Vườn San Hô Đỏ',
    nameEn: 'Crimson Coral Garden',
    subtitleVi: 'Nhật Nguyệt hòa quyện cùng bộ đa hình 4–5 ô',
    subtitleEn: 'Suns & Moons Meet 4–5 Cell Palettes',
    accentColor: '#EF4444',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'freeform_mix', 'shape_palette', 'shape_quota', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 24,
    nameVi: 'Đảo Gió Chướng',
    nameEn: 'Tradewind Isle',
    subtitleVi: 'Suy luận Đồng Hình kết hợp Chỉ Tiêu khắt khe',
    subtitleEn: 'One-Shape Deduction Meets Strict Quotas',
    accentColor: '#0284C7',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_quota', 'shape_palette', 'freeform_mix', 'number_rect'],
      ['easy', 'medium']
    )
  },
  {
    id: 25,
    nameVi: 'Tháp Chuông Lam Ngọc',
    nameEn: 'Turquoise Belfry',
    subtitleVi: 'Cửa sổ cao tầng 7×7–9×9 đa luật xen kẽ',
    subtitleEn: 'Tall 7×7–9×9 Windows Across All Rules',
    accentColor: '#0D9488',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'star', 'freeform_mix', 'shape_quota', 'sun_moon', 'number_rect'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 26,
    nameVi: 'Kênh Đào Pha Lê',
    nameEn: 'Crystal Canal',
    subtitleVi: 'Dòng chảy kính tự do & sao đêm song hành',
    subtitleEn: 'Flowing Freeform Panes & Twin Stars',
    accentColor: '#22D3EE',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'star', 'shape_quota', 'freeform_mix', 'shape_palette'],
      ['easy', 'medium']
    )
  },
  {
    id: 27,
    nameVi: 'Đầm Phá Hoàng Hôn',
    nameEn: 'Sunset Lagoon',
    subtitleVi: 'Sắc cam hổ phách & chỉ tiêu đa giác 3–5 ô',
    subtitleEn: 'Amber Dusk & 3–5 Cell Polygon Quotas',
    accentColor: '#FB923C',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'sun_moon', 'shape_palette', 'freeform_mix', 'shape_fixed'],
      ['easy', 'medium']
    )
  },
  {
    id: 28,
    nameVi: 'Vách Đá Nguyệt Quang',
    nameEn: 'Moonstone Cliffs',
    subtitleVi: 'Vách đá dựng đứng & lưới chữ nhật đại số',
    subtitleEn: 'Sheer Brass Cliffs & Matrix Rectangles',
    accentColor: '#6366F1',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'freeform_mix', 'shape_quota', 'one_shape', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 29,
    nameVi: 'Rừng Thông Thủy Tinh',
    nameEn: 'Glass Pine Grove',
    subtitleVi: 'Bộ hình 3–4 khuôn đan xen không gian hẹp',
    subtitleEn: '3–4 Shape Palettes in Tight Corridors',
    accentColor: '#16A34A',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'freeform_mix', 'shape_palette', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 30,
    nameVi: 'Quần Đảo Sao Băng',
    nameEn: 'Meteor Archipelago',
    subtitleVi: 'Cột mốc 30 Vùng • Sóng Đại Sư rực sáng',
    subtitleEn: '30-Shore Milestone • Radiant Master Waves',
    accentColor: '#FACC15',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'shape_palette', 'shape_quota', 'freeform_mix', 'sun_moon', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 31,
    nameVi: 'Cảng Đèn Lồng',
    nameEn: 'Lantern Harbor',
    subtitleVi: 'Manh mối hỗn hợp Số – Sao – Nhật Nguyệt',
    subtitleEn: 'Hybrid Clues: Numbers, Stars & Suns/Moons',
    accentColor: '#F43F5E',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_palette', 'freeform_mix', 'shape_quota', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 32,
    nameVi: 'Gương Biển Tĩnh Lặng',
    nameEn: 'Stillwater Mirror',
    subtitleVi: 'Suy luận Đồng Hình & Chỉ tiêu đối xứng',
    subtitleEn: 'Symmetric One-Shape & Quota Puzzles',
    accentColor: '#0EA5E9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_quota', 'shape_fixed', 'shape_palette', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 33,
    nameVi: 'Hành Lang Lăng Kính',
    nameEn: 'Prism Corridor',
    subtitleVi: '8 thẻ luật luân phiên trên từng khung kính',
    subtitleEn: 'All 8 Rule Cards Rotating Per Pane',
    accentColor: '#C084FC',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_fixed', 'one_shape', 'star', 'sun_moon', 'shape_palette', 'shape_quota', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 34,
    nameVi: 'Đỉnh Băng Tuyết Lam',
    nameEn: 'Glacier Crest',
    subtitleVi: 'Lưới lớn 8×8–9×9 với vách ngăn sắc lạnh',
    subtitleEn: 'Crisp 8×8–9×9 Grids & Dense Brass Dividers',
    accentColor: '#38BDF8',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'freeform_mix', 'number_rect', 'shape_palette', 'star'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 35,
    nameVi: 'Thung Lũng Hoa Đăng',
    nameEn: 'Floating Lantern Vale',
    subtitleVi: 'Mảnh ngũ giác V5, W5, P5, U5 ghép chuẩn xác',
    subtitleEn: 'Precision V5, W5, P5 & U5 Pentomino Craft',
    accentColor: '#E879F9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'shape_fixed', 'freeform_mix', 'one_shape'],
      ['easy', 'medium']
    )
  },
  {
    id: 36,
    nameVi: 'Bến Đỗ Huyền Vũ',
    nameEn: 'Basalt Pier',
    subtitleVi: 'Thử thách cường độ cao trên từng mảnh tự do',
    subtitleEn: 'High-Intensity Freeform & Quota Trials',
    accentColor: '#475569',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_quota', 'sun_moon', 'shape_palette', 'number_rect'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 37,
    nameVi: 'Vòm Trời Thiên Thanh',
    nameEn: 'Cerulean Vault',
    subtitleVi: 'Vòm kính cổ đại hội tụ sao, trăng & bộ hình',
    subtitleEn: 'Ancient Vault of Stars, Moons & Palettes',
    accentColor: '#2563EB',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'sun_moon', 'shape_palette', 'freeform_mix', 'shape_quota'],
      ['easy', 'medium']
    )
  },
  {
    id: 38,
    nameVi: 'Cung Điện Hồng Ngọc',
    nameEn: 'Ruby Pavilion',
    subtitleVi: 'Ánh hồng ngọc rực rỡ & mê cung 9×9 tinh vi',
    subtitleEn: 'Radiant Ruby Glass & Intricate 9×9 Mazes',
    accentColor: '#DC2626',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'freeform_mix', 'one_shape', 'shape_palette', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 39,
    nameVi: 'Cực Quang Phương Bắc',
    nameEn: 'Aurora Horizon',
    subtitleVi: 'Dải cực quang trước ngưỡng cửa Thánh Đường Cuối',
    subtitleEn: 'Northern Lights Before the Final Sanctuary',
    accentColor: '#34D399',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_palette', 'shape_quota', 'star', 'sun_moon', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 40,
    nameVi: 'Đại Thánh Đường Kính Màu',
    nameEn: 'Grand Stained Cathedral',
    subtitleVi: 'Cột mốc 40 Chương • Nửa chặng đường Hành Trình',
    subtitleEn: '40-Chapter Milestone • Midpoint Sanctuary',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'freeform_mix', 'one_shape', 'star', 'sun_moon', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 41,
    nameVi: 'Bến Cảng Gió Bấc',
    nameEn: 'Northwind Harbor',
    subtitleVi: 'Khởi đầu chặng 2 • Sóng Đa Hình & Chỉ Tiêu',
    subtitleEn: 'Act II Opening • Palette & Quota Waves',
    accentColor: '#0EA5E9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'freeform_mix', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 42,
    nameVi: 'Hành Lang Lưu Ly',
    nameEn: 'Cobalt Gallery',
    subtitleVi: 'Khuôn gương đối xứng & vách đồng dẫn hướng',
    subtitleEn: 'Symmetric Molds & Brass Guide Walls',
    accentColor: '#3B82F6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_fixed', 'one_shape', 'shape_palette', 'number_rect', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 43,
    nameVi: 'Vịnh San Hô Ngọc',
    nameEn: 'Jade Coral Bay',
    subtitleVi: 'Đa giác tự do kết hợp định mức ngũ giác',
    subtitleEn: 'Freeform Polygons & Pentomino Quotas',
    accentColor: '#10B981',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_quota', 'shape_palette', 'star', 'one_shape'],
      ['easy', 'medium']
    )
  },
  {
    id: 44,
    nameVi: 'Tháp Đồng Hồ Ánh Kim',
    nameEn: 'Gilded Belfry',
    subtitleVi: 'Ma trận gương số & cặp Nhật Nguyệt',
    subtitleEn: 'Numbered Matrices & Sun-Moon Pairs',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'number_rect', 'shape_quota', 'freeform_mix', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 45,
    nameVi: 'Đỉnh Sương Mù Bạc',
    nameEn: 'Silvermist Peak',
    subtitleVi: 'Suy luận Đồng Khuôn trên lưới chia vách',
    subtitleEn: 'Mystery Single-Mold Boards with Dividers',
    accentColor: '#94A3B8',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_palette', 'star', 'shape_quota', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 46,
    nameVi: 'Vườn Hoa Đá Quý',
    nameEn: 'Gemstone Conservatory',
    subtitleVi: 'Khay gương đa hình 3–5 ô tinh xảo',
    subtitleEn: 'Refined 3–5 Cell Multi-Shape Trays',
    accentColor: '#EC4899',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'freeform_mix', 'shape_fixed', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 47,
    nameVi: 'Eo Biển Thủy Tinh Đỏ',
    nameEn: 'Garnet Strait',
    subtitleVi: 'Ngôi sao độc đạo & đường cắt lắt léo',
    subtitleEn: 'Lone Stars & Intricate Divider Lines',
    accentColor: '#EF4444',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'freeform_mix', 'sun_moon', 'shape_quota', 'number_rect'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 11 }
    )
  },
  {
    id: 48,
    nameVi: 'Lâu Đài Gương Soi',
    nameEn: 'Citadel of Reflections',
    subtitleVi: 'Cân bằng định mức & khuôn chữ thập',
    subtitleEn: 'Balanced Quotas & Cross Molds',
    accentColor: '#8B5CF6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'one_shape', 'shape_palette', 'freeform_mix', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 49,
    nameVi: 'Đảo Đèn Biển Xanh',
    nameEn: 'Teal Beacon Isle',
    subtitleVi: 'Lưới 7×7–9×9 hòa quyện 8 thẻ luật',
    subtitleEn: '7×7–9×9 Grids Blending All 8 Rules',
    accentColor: '#14B8A6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_fixed', 'one_shape', 'shape_palette', 'shape_quota', 'freeform_mix', 'star', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 50,
    nameVi: 'Quần Đảo Bán Nguyệt',
    nameEn: 'Crescent Archipelago',
    subtitleVi: 'Cột mốc 50 Chương • Nhật Nguyệt giao thoa',
    subtitleEn: '50-Chapter Milestone • Solar & Lunar Balance',
    accentColor: '#FB7185',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'star', 'shape_palette', 'shape_quota', 'freeform_mix'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 51,
    nameVi: 'Mũi Đá Hoàng Hạc',
    nameEn: 'Crane Rock Point',
    subtitleVi: 'Đa giác tự do kết hợp manh mối lai',
    subtitleEn: 'Freeform Polygons with Hybrid Clues',
    accentColor: '#06B6D4',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'number_rect', 'shape_palette', 'shape_quota', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 52,
    nameVi: 'Hẻm Núi Thạch Bích',
    nameEn: 'Beryl Canyon',
    subtitleVi: 'Khuôn gương cố định qua khe vách hẹp',
    subtitleEn: 'Fixed Molds Through Narrow Wall Channels',
    accentColor: '#16A34A',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_fixed', 'shape_quota', 'one_shape', 'freeform_mix', 'shape_palette'],
      ['easy', 'medium']
    )
  },
  {
    id: 53,
    nameVi: 'Đầm Lầy Ánh Trăng',
    nameEn: 'Moonlit Fen',
    subtitleVi: 'Chòm sao & Nhật Nguyệt trong sương đêm',
    subtitleEn: 'Stars & Sun-Moon Pairs in Night Mist',
    accentColor: '#6366F1',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'sun_moon', 'freeform_mix', 'shape_quota', 'one_shape'],
      ['easy', 'medium']
    )
  },
  {
    id: 54,
    nameVi: 'Xưởng Gương Cổ Điển',
    nameEn: 'Heritage Mirror Hall',
    subtitleVi: 'Gương vuông số cổ điển nâng tầm 4★',
    subtitleEn: 'Classic Numbered Rectangles at 4★ Scale',
    accentColor: '#D97706',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'sun_moon', 'freeform_mix'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 55,
    nameVi: 'Vịnh Ngọc Trai Đen',
    nameEn: 'Obsidian Pearl Bay',
    subtitleVi: 'Khay gương đa hình xen kẽ Đồng Khuôn',
    subtitleEn: 'Multi-Shape Trays & Mystery Single Molds',
    accentColor: '#475569',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'one_shape', 'shape_quota', 'freeform_mix', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 56,
    nameVi: 'Đồi Hoa Hướng Dương',
    nameEn: 'Sunburst Terrace',
    subtitleVi: 'Mặt trời dẫn lối & định mức đa hình',
    subtitleEn: 'Sunlit Chambers & Multi-Shape Quotas',
    accentColor: '#FACC15',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'shape_quota', 'shape_palette', 'number_rect', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 57,
    nameVi: 'Cổng Trời Pha Lê',
    nameEn: 'Crystal Skygate',
    subtitleVi: 'Mảnh kính tự do lớn 8×8–9×9',
    subtitleEn: 'Expansive 8×8–9×9 Freeform Chambers',
    accentColor: '#22D3EE',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'star', 'shape_palette', 'shape_quota', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 58,
    nameVi: 'Thung Lũng Mây Tím',
    nameEn: 'Violet Cloud Vale',
    subtitleVi: 'Ngũ giác biến hóa & suy luận Đồng Khuôn',
    subtitleEn: 'Shifting Pentominoes & One-Shape Logic',
    accentColor: '#A78BFA',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_fixed', 'shape_quota', 'shape_palette', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 59,
    nameVi: 'Bãi Cát Hồng Hoa',
    nameEn: 'Roseglass Shoals',
    subtitleVi: 'Phối hợp 4 khuôn mẫu & manh mối sao',
    subtitleEn: 'Four-Template Trays & Starlight Clues',
    accentColor: '#F43F5E',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'star', 'shape_quota', 'freeform_mix', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 60,
    nameVi: 'Đài Quan Sát Thiên Văn',
    nameEn: 'Astral Observatory',
    subtitleVi: 'Cột mốc 60 Chương • Bản đồ Tinh Tú',
    subtitleEn: '60-Chapter Milestone • Celestial Atlas',
    accentColor: '#38BDF8',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'sun_moon', 'shape_palette', 'shape_quota', 'freeform_mix', 'one_shape', 'number_rect', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 61,
    nameVi: 'Dòng Sông Thủy Ngân',
    nameEn: 'Quicksilver River',
    subtitleVi: 'Mạch mảnh tự do uốn lượn liên hoàn',
    subtitleEn: 'Meandering Freeform Currents',
    accentColor: '#64748B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_palette', 'number_rect', 'shape_quota', 'sun_moon'],
      ['easy', 'medium']
    )
  },
  {
    id: 62,
    nameVi: 'Đỉnh Lục Bảo Rạng Đông',
    nameEn: 'Dawn Emerald Spire',
    subtitleVi: 'Định mức chuẩn xác trên lưới 7×7–9×9',
    subtitleEn: 'Exact Quotas Across 7×7–9×9 Grids',
    accentColor: '#2DD4BF',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'shape_fixed', 'shape_palette', 'star', 'freeform_mix'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 63,
    nameVi: 'Hang Động Bích Ngọc',
    nameEn: 'Tourmaline Grotto',
    subtitleVi: 'Vách đồng chia cắt & Đồng Khuôn bí ẩn',
    subtitleEn: 'Partitioned Caves & Mystery Single Molds',
    accentColor: '#0D9488',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'freeform_mix', 'shape_quota', 'star', 'shape_palette'],
      ['easy', 'medium']
    )
  },
  {
    id: 64,
    nameVi: 'Quảng Trường Hổ Phách',
    nameEn: 'Amber Rotunda',
    subtitleVi: 'Gương vuông số & Nhật Nguyệt đối đỉnh',
    subtitleEn: 'Numbered Rectangles & Opposing Sun-Moon',
    accentColor: '#F97316',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'sun_moon', 'shape_palette', 'shape_quota', 'freeform_mix'],
      ['easy', 'medium']
    )
  },
  {
    id: 65,
    nameVi: 'Cầu Vồng Phương Nam',
    nameEn: 'Southern Prism Arc',
    subtitleVi: 'Sắc màu đa hình & ngũ giác đan xen',
    subtitleEn: 'Prismatic Palettes & Interlocking Pentominoes',
    accentColor: '#C084FC',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'freeform_mix', 'shape_fixed', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 66,
    nameVi: 'Vịnh Hải Âu Bạc',
    nameEn: 'Silver Gull Cove',
    subtitleVi: 'Sao đơn & mảnh chữ nhật chia vách',
    subtitleEn: 'Lone Stars & Wall-Split Rectangles',
    accentColor: '#0284C7',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'number_rect', 'freeform_mix', 'shape_palette', 'shape_quota'],
      ['easy', 'medium']
    )
  },
  {
    id: 67,
    nameVi: 'Phố Đèn Kính Màu',
    nameEn: 'Stained Lantern Lane',
    subtitleVi: 'Nhật Nguyệt song hành cùng khay đa hình',
    subtitleEn: 'Twin Sun-Moon & Multi-Shape Trays',
    accentColor: '#E11D48',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'shape_palette', 'shape_quota', 'freeform_mix', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 68,
    nameVi: 'Mê Cung Lục Lăng',
    nameEn: 'Hexagon Prism Maze',
    subtitleVi: 'Khuôn gương cố định & vách ngăn dày',
    subtitleEn: 'Fixed Molds in Dense Brass Labyrinths',
    accentColor: '#9333EA',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_fixed', 'one_shape', 'shape_quota', 'freeform_mix', 'shape_palette'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 69,
    nameVi: 'Đỉnh Tuyết Sơn Ngọc',
    nameEn: 'Jade Snowcrest',
    subtitleVi: 'Manh mối hỗn hợp 3 tầng trên lưới lớn',
    subtitleEn: 'Three-Tier Hybrid Clues on Large Grids',
    accentColor: '#34D399',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'shape_quota', 'star', 'sun_moon', 'shape_palette'],
      ['easy', 'medium']
    )
  },
  {
    id: 70,
    nameVi: 'Cung Điện Ánh Sáng',
    nameEn: 'Palace of Radiance',
    subtitleVi: 'Cột mốc 70 Chương • Thử thách Hoàng Kim',
    subtitleEn: '70-Chapter Milestone • Golden Trials',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_palette', 'shape_quota', 'freeform_mix', 'one_shape', 'star', 'sun_moon', 'number_rect', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 71,
    nameVi: 'Bờ Biển Sao Mai',
    nameEn: 'Morningstar Coast',
    subtitleVi: 'Khởi động chặng cuối • Sao & Khay Hình',
    subtitleEn: 'Final Act Approach • Stars & Trays',
    accentColor: '#FBBF24',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['star', 'shape_palette', 'freeform_mix', 'shape_quota', 'number_rect'],
      ['easy', 'medium']
    )
  },
  {
    id: 72,
    nameVi: 'Tháp Gương Thiên Niên',
    nameEn: 'Millennial Mirror Spire',
    subtitleVi: 'Đồng Khuôn & Định Mức độ khó Đại Sư',
    subtitleEn: 'Master-Grade One-Shape & Quotas',
    accentColor: '#8B5CF6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_quota', 'shape_fixed', 'shape_palette', 'freeform_mix'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 73,
    nameVi: 'Đảo Thủy Triều Vàng',
    nameEn: 'Goldentide Isle',
    subtitleVi: 'Nhật Nguyệt & đa giác tự do giao hòa',
    subtitleEn: 'Suns, Moons & Organic Polygons',
    accentColor: '#FB923C',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'freeform_mix', 'shape_palette', 'shape_quota', 'star'],
      ['easy', 'medium']
    )
  },
  {
    id: 74,
    nameVi: 'Hồ Lăng Kính Lam',
    nameEn: 'Azure Prism Mere',
    subtitleVi: 'Lưới 8×8–9×9 với vách đồng chiến thuật',
    subtitleEn: '8×8–9×9 Grids & Tactical Brass Walls',
    accentColor: '#2563EB',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'one_shape', 'freeform_mix'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 75,
    nameVi: 'Vườn Ngọc Bích Cổ',
    nameEn: 'Ancient Jade Courtyard',
    subtitleVi: 'Khuôn ngũ giác & định mức đa tầng',
    subtitleEn: 'Pentomino Molds & Layered Quotas',
    accentColor: '#10B981',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['shape_quota', 'shape_fixed', 'shape_palette', 'freeform_mix', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 14, hardMaxArea: 12 }
    )
  },
  {
    id: 76,
    nameVi: 'Đỉnh Phong Ba Bạc',
    nameEn: 'Silverstorm Summit',
    subtitleVi: 'Sóng cao trào mọi thẻ luật phi chữ nhật',
    subtitleEn: 'High-Tide Non-Rectangular Waves',
    accentColor: '#0EA5E9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['freeform_mix', 'star', 'shape_palette', 'shape_quota', 'one_shape'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 77,
    nameVi: 'Thánh Tích Mặt Trời',
    nameEn: 'Solar Relic Vault',
    subtitleVi: 'Cân bằng Nhật Nguyệt & manh mối lai',
    subtitleEn: 'Solar-Lunar Harmony & Hybrid Clues',
    accentColor: '#DC2626',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['sun_moon', 'star', 'freeform_mix', 'shape_quota', 'shape_palette'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 78,
    nameVi: 'Hành Lang Vô Cực',
    nameEn: 'Infinity Corridor',
    subtitleVi: 'Đồng Khuôn 2–3 ứng viên & lưới 9×9',
    subtitleEn: 'Multi-Candidate One-Shape up to 9×9',
    accentColor: '#E879F9',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['one_shape', 'shape_palette', 'shape_quota', 'freeform_mix', 'number_rect'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 79,
    nameVi: 'Ngưỡng Cửa Bát Giác',
    nameEn: 'Octagonal Threshold',
    subtitleVi: 'Tiền sảnh Chương Cuối • Hội tụ 8 Luật',
    subtitleEn: 'Penultimate Gate • All 8 Rules Converge',
    accentColor: '#14B8A6',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_fixed', 'one_shape', 'shape_palette', 'shape_quota', 'freeform_mix', 'star', 'sun_moon'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  },
  {
    id: 80,
    nameVi: 'Đỉnh Gương Bát Giác',
    nameEn: 'Octagonal Prism Crown',
    subtitleVi: 'Đỉnh cao 80 Chương • 1.200 Màn Hoàn Mỹ',
    subtitleEn: '80-Chapter Pinnacle • 1,200 Masterwork Boards',
    accentColor: '#F59E0B',
    unlockRequired: 8,
    ruleForIndex: makeWaveRuleForIndex(
      ['number_rect', 'shape_palette', 'shape_quota', 'freeform_mix', 'one_shape', 'star', 'sun_moon', 'shape_fixed'],
      ['easy', 'medium'],
      { masterMaxArea: 15, hardMaxArea: 12 }
    )
  }
];

const shorePuzzleCache = new Map<number, PuzzleDef[]>();

function buildShorePuzzles(bp: ShoreBlueprint): PuzzleDef[] {
  const cached = shorePuzzleCache.get(bp.id);
  if (cached) return cached;

  const puzzles: PuzzleDef[] = [];
  for (let idx = 0; idx < PUZZLES_PER_SHORE; idx++) {
    const cfg = bp.ruleForIndex(idx);
    const seed = bp.id * 10000 + (idx + 1) * 7919;
    const p = generatePuzzle({
      id: `shore-${bp.id}-${idx + 1}`,
      titleVi: `${bp.nameVi} • Ô ${idx + 1}`,
      titleEn: `${bp.nameEn} • Pane ${idx + 1}`,
      ruleType: cfg.ruleType,
      difficulty: cfg.difficulty,
      rows: cfg.rows,
      cols: cfg.cols,
      allowWalls: cfg.allowWalls,
      rectOnly: cfg.rectOnly,
      pieceSize: cfg.pieceSize,
      maxArea: cfg.maxArea,
      seed
    });
    p.shoreId = bp.id;
    p.indexInShore = idx;
    puzzles.push(p);
  }
  shorePuzzleCache.set(bp.id, puzzles);
  return puzzles;
}

function buildCampaignShores(): ShoreDef[] {
  return SHORE_BLUEPRINTS.map((bp) => {
    const puzzleIds = Array.from(
      { length: PUZZLES_PER_SHORE },
      (_, idx) => `shore-${bp.id}-${idx + 1}`
    );
    return {
      id: bp.id,
      nameVi: bp.nameVi,
      nameEn: bp.nameEn,
      subtitleVi: bp.subtitleVi,
      subtitleEn: bp.subtitleEn,
      accentColor: bp.accentColor,
      unlockRequired: bp.unlockRequired,
      primaryRule: bp.ruleForIndex(0).ruleType,
      puzzleIds,
      get puzzles(): PuzzleDef[] {
        return buildShorePuzzles(bp);
      }
    };
  });
}

export const CAMPAIGN_SHORES: ShoreDef[] = buildCampaignShores();

export function getPuzzleById(id: string): PuzzleDef | undefined {
  const match = /^shore-(\d+)-(\d+)$/.exec(id);
  if (match) {
    const shoreIdx = Number(match[1]) - 1;
    const puzzleIdx = Number(match[2]) - 1;
    const shore = CAMPAIGN_SHORES[shoreIdx];
    if (shore && puzzleIdx >= 0 && puzzleIdx < PUZZLES_PER_SHORE) {
      return shore.puzzles[puzzleIdx];
    }
    return undefined;
  }

  for (const shore of CAMPAIGN_SHORES) {
    const found = shore.puzzles.find((p) => p.id === id);
    if (found) return found;
  }
  return undefined;
}
