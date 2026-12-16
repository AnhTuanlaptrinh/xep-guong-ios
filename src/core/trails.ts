export type TrailEffectId = 'mirror' | 'stardust' | 'emerald' | 'prism';

export interface TrailEffectDef {
  id: TrailEffectId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  requiredStars: number;
  previewColors: string[];
}

export const TRAIL_EFFECTS: TrailEffectDef[] = [
  {
    id: 'mirror',
    nameVi: 'Ánh Gương',
    nameEn: 'Mirror Glint',
    descVi: 'Vệt sáng bạc lấp lánh mặc định theo từng nét chạm.',
    descEn: 'Default silver-white mirror glint along your stroke.',
    requiredStars: 0,
    previewColors: ['#E2E8F0', '#94A3B8', '#FFFFFF']
  },
  {
    id: 'stardust',
    nameVi: 'Bụi Sao',
    nameEn: 'Stardust',
    descVi: 'Hạt bụi ánh kim rực rỡ mở khóa khi đạt 15 Sao.',
    descEn: 'Warm golden stardust particles unlocked at 15 Stars.',
    requiredStars: 15,
    previewColors: ['#FDE68A', '#FBBF24', '#F59E0B']
  },
  {
    id: 'emerald',
    nameVi: 'Ngọc Lục Bảo',
    nameEn: 'Emerald Wake',
    descVi: 'Dải sáng ngọc lục bảo thanh mát mở khóa khi đạt 45 Sao.',
    descEn: 'Jade-emerald luminous wake unlocked at 45 Stars.',
    requiredStars: 45,
    previewColors: ['#A7F3D0', '#34D399', '#10B981']
  },
  {
    id: 'prism',
    nameVi: 'Lăng Kính',
    nameEn: 'Prism Spectrum',
    descVi: 'Dải sắc cầu vồng lăng kính huyền ảo mở khóa khi đạt 90 Sao.',
    descEn: 'Iridescent prism spectrum unlocked at 90 Stars.',
    requiredStars: 90,
    previewColors: ['#38BDF8', '#A78BFA', '#FB7185']
  }
];

export const VALID_TRAIL_IDS: ReadonlySet<TrailEffectId> = new Set(TRAIL_EFFECTS.map((t) => t.id));

export function evaluateUnlockedTrails(
  totalStars: number,
  alreadyUnlocked: readonly TrailEffectId[]
): TrailEffectId[] {
  const safeStars = Number.isFinite(totalStars) && totalStars > 0 ? totalStars : 0;
  const unlockedSet = new Set<TrailEffectId>(alreadyUnlocked);
  return TRAIL_EFFECTS.filter((t) => !unlockedSet.has(t.id) && safeStars >= t.requiredStars).map(
    (t) => t.id
  );
}
