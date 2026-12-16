export type RareThemeId = 'ruby' | 'aurora';

export interface AchievementStats {
  totalSolved: number;
  dailyStreak: number;
  multiShapeSolved: number;
  masterSolved: number;
  threeStarCount: number;
  expeditionsCleared: number;
  noHintSolved: number;
}

export interface AchievementDef {
  id: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  hintReward: number;
  unlockTheme?: RareThemeId;
  target: number;
  progress: (stats: AchievementStats) => number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_light',
    titleVi: 'Tia Sáng Đầu Tiên',
    titleEn: 'First Light',
    descVi: 'Hoàn thành 1 bảng kính bất kỳ.',
    descEn: 'Solve 1 glass board.',
    hintReward: 1,
    target: 1,
    progress: (s) => s.totalSolved
  },
  {
    id: 'shore_explorer',
    titleVi: 'Người Khám Phá Bờ Biển',
    titleEn: 'Shore Explorer',
    descVi: 'Hoàn thành 15 bảng kính (tương đương 1 Vùng Biển).',
    descEn: 'Solve 15 glass boards (1 full Shore equivalent).',
    hintReward: 2,
    target: 15,
    progress: (s) => s.totalSolved
  },
  {
    id: 'archipelago_pilgrim',
    titleVi: 'Hành Hương Quần Đảo',
    titleEn: 'Archipelago Pilgrim',
    descVi: 'Hoàn thành 75 bảng kính trên quần đảo.',
    descEn: 'Solve 75 glass boards across the archipelago.',
    hintReward: 3,
    target: 75,
    progress: (s) => s.totalSolved
  },
  {
    id: 'lighthouse_master',
    titleVi: 'Bậc Thầy Hải Đăng',
    titleEn: 'Lighthouse Master',
    descVi: 'Hoàn thành 150 bảng kính. Mở khóa chủ đề hiếm Hồng Ngọc Hoàng Hôn.',
    descEn: 'Solve 150 glass boards. Unlocks the rare Sunset Ruby theme.',
    hintReward: 5,
    unlockTheme: 'ruby',
    target: 150,
    progress: (s) => s.totalSolved
  },
  {
    id: 'grand_vitrail',
    titleVi: 'Đại Nghệ Nhân Vitrail',
    titleEn: 'Grand Vitrail',
    descVi: 'Hoàn thành 300 bảng kính. Mở khóa chủ đề hiếm Cực Quang Đêm.',
    descEn: 'Solve 300 glass boards. Unlocks the rare Midnight Aurora theme.',
    hintReward: 8,
    unlockTheme: 'aurora',
    target: 300,
    progress: (s) => s.totalSolved
  },
  {
    id: 'streak_spark',
    titleVi: 'Tia Lửa Chuỗi Ngày',
    titleEn: 'Streak Spark',
    descVi: 'Đạt chuỗi 3 ngày liên tiếp giải Kính Ngày.',
    descEn: 'Reach a 3-day Daily Glass streak.',
    hintReward: 2,
    target: 3,
    progress: (s) => s.dailyStreak
  },
  {
    id: 'solar_week',
    titleVi: 'Tuần Lễ Mặt Trời',
    titleEn: 'Solar Week',
    descVi: 'Đạt chuỗi 7 ngày liên tiếp giải Kính Ngày.',
    descEn: 'Reach a 7-day Daily Glass streak.',
    hintReward: 5,
    target: 7,
    progress: (s) => s.dailyStreak
  },
  {
    id: 'multi_shape_artisan',
    titleVi: 'Nghệ Nhân Đa Hình',
    titleEn: 'Multi-Shape Artisan',
    descVi: 'Giải 5 bảng thuộc nhóm Bộ Hình, Chỉ Tiêu Hình hoặc Tự Do Hỗn Hợp.',
    descEn: 'Solve 5 Shape Palette, Shape Quota, or Freeform Mix boards.',
    hintReward: 2,
    target: 5,
    progress: (s) => s.multiShapeSolved
  },
  {
    id: 'master_mind',
    titleVi: 'Trí Tuệ Đại Sư',
    titleEn: 'Master Mind',
    descVi: 'Hoàn thành 5 bảng độ khó Đại Sư (4 sao).',
    descEn: 'Solve 5 Master (4-star) boards.',
    hintReward: 3,
    target: 5,
    progress: (s) => s.masterSolved
  },
  {
    id: 'star_collector',
    titleVi: 'Người Sưu Tập Sao',
    titleEn: 'Star Collector',
    descVi: 'Đạt 30 Sao Hoàn Mỹ (3★) trên các màn chơi.',
    descEn: 'Earn 30 Perfect (3★) stars across boards.',
    hintReward: 3,
    target: 30,
    progress: (s) => s.threeStarCount
  },
  {
    id: 'expedition_voyager',
    titleVi: 'Nhà Du Hành Thám Hiểm',
    titleEn: 'Expedition Voyager',
    descVi: 'Hoàn tất 1 chuyến Hải Trình Thám Hiểm.',
    descEn: 'Clear 1 Expedition voyage.',
    hintReward: 3,
    target: 1,
    progress: (s) => s.expeditionsCleared
  },
  {
    id: 'pure_deduction',
    titleVi: 'Suy Luận Thuần Khiết',
    titleEn: 'Pure Deduction',
    descVi: 'Hoàn thành 5 bảng kính mà không dùng Gợi Ý.',
    descEn: 'Solve 5 boards without using any Hints.',
    hintReward: 3,
    target: 5,
    progress: (s) => s.noHintSolved
  }
];

export const VALID_ACHIEVEMENT_IDS: ReadonlySet<string> = new Set(ACHIEVEMENTS.map((a) => a.id));

export function evaluateNewlyUnlockedAchievements(
  stats: AchievementStats,
  alreadyUnlocked: readonly string[]
): AchievementDef[] {
  const unlockedSet = new Set(alreadyUnlocked);
  return ACHIEVEMENTS.filter((ach) => !unlockedSet.has(ach.id) && ach.progress(stats) >= ach.target);
}

export function getUnlockedRareThemes(unlockedAchievementIds: readonly string[]): RareThemeId[] {
  const unlockedSet = new Set(unlockedAchievementIds);
  const themes: RareThemeId[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (ach.unlockTheme && unlockedSet.has(ach.id)) {
      themes.push(ach.unlockTheme);
    }
  }
  return themes;
}
