import type { ThemeId } from '../storage/saveStore';

export interface GlassTheme {
  id: ThemeId;
  nameVi: string;
  nameEn: string;
  bgBase: string;
  bgGradient: string;
  causticPrimary: string;
  causticSecondary: string;
  surfaceCard: string;
  surfaceElevated: string;
  surfaceSolidCard: string;
  surfaceSolidElevated: string;
  borderSubtle: string;
  borderBrass: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  wallStroke: string;
  wallHighlight: string;
  paneColors: string[];
  rare?: boolean;
}

export const GLASS_THEMES: Record<ThemeId, GlassTheme> = {
  jade: {
    id: 'jade',
    nameVi: 'Ngọc Bích Biển',
    nameEn: 'Sea Jade',
    bgBase: '#071019',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #102a3b 0%, #091522 52%, #050b12 100%)',
    causticPrimary: 'rgba(45, 212, 191, 0.16)',
    causticSecondary: 'rgba(56, 189, 248, 0.12)',
    surfaceCard: 'rgba(13, 27, 42, 0.72)',
    surfaceElevated: 'rgba(19, 39, 58, 0.88)',
    surfaceSolidCard: '#0d1b2a',
    surfaceSolidElevated: '#13273a',
    borderSubtle: 'rgba(186, 230, 253, 0.14)',
    borderBrass: 'rgba(232, 194, 122, 0.45)',
    accent: '#2dd4bf',
    accentSoft: 'rgba(45, 212, 191, 0.18)',
    accentInk: '#04141a',
    wallStroke: '#e5b869',
    wallHighlight: '#fde68a',
    paneColors: ['#14b8a6', '#38bdf8', '#34d399', '#818cf8', '#f59e0b', '#fb7185']
  },
  amber: {
    id: 'amber',
    nameVi: 'Hổ Phách Hoàng Hôn',
    nameEn: 'Sunset Amber',
    bgBase: '#120a0d',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #2e1916 0%, #170e15 54%, #0b070c 100%)',
    causticPrimary: 'rgba(251, 191, 36, 0.16)',
    causticSecondary: 'rgba(251, 113, 133, 0.12)',
    surfaceCard: 'rgba(34, 20, 24, 0.74)',
    surfaceElevated: 'rgba(48, 28, 32, 0.88)',
    surfaceSolidCard: '#221418',
    surfaceSolidElevated: '#301c20',
    borderSubtle: 'rgba(253, 230, 138, 0.14)',
    borderBrass: 'rgba(251, 191, 36, 0.5)',
    accent: '#fbbf24',
    accentSoft: 'rgba(251, 191, 36, 0.18)',
    accentInk: '#1c1004',
    wallStroke: '#f59e0b',
    wallHighlight: '#fef08a',
    paneColors: ['#f59e0b', '#fb7185', '#fb923c', '#eab308', '#c084fc', '#2dd4bf']
  },
  sapphire: {
    id: 'sapphire',
    nameVi: 'Đêm Trăng Lam',
    nameEn: 'Moonlit Sapphire',
    bgBase: '#070b18',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #16244b 0%, #0b1228 54%, #050814 100%)',
    causticPrimary: 'rgba(96, 165, 250, 0.18)',
    causticSecondary: 'rgba(167, 139, 250, 0.14)',
    surfaceCard: 'rgba(15, 24, 48, 0.74)',
    surfaceElevated: 'rgba(22, 35, 68, 0.88)',
    surfaceSolidCard: '#0f1830',
    surfaceSolidElevated: '#162344',
    borderSubtle: 'rgba(191, 219, 254, 0.15)',
    borderBrass: 'rgba(226, 200, 140, 0.44)',
    accent: '#60a5fa',
    accentSoft: 'rgba(96, 165, 250, 0.18)',
    accentInk: '#061224',
    wallStroke: '#e5b869',
    wallHighlight: '#fef3c7',
    paneColors: ['#3b82f6', '#22d3ee', '#a78bfa', '#f472b6', '#34d399', '#6366f1']
  },
  prism: {
    id: 'prism',
    nameVi: 'Lăng Kính Thánh Đường',
    nameEn: 'Cathedral Prism',
    bgBase: '#090914',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #251a3d 0%, #101224 54%, #070811 100%)',
    causticPrimary: 'rgba(192, 132, 252, 0.17)',
    causticSecondary: 'rgba(45, 212, 191, 0.13)',
    surfaceCard: 'rgba(22, 19, 40, 0.74)',
    surfaceElevated: 'rgba(32, 28, 56, 0.88)',
    surfaceSolidCard: '#161328',
    surfaceSolidElevated: '#201c38',
    borderSubtle: 'rgba(233, 213, 255, 0.15)',
    borderBrass: 'rgba(232, 194, 122, 0.46)',
    accent: '#c084fc',
    accentSoft: 'rgba(192, 132, 252, 0.18)',
    accentInk: '#170726',
    wallStroke: '#e5b869',
    wallHighlight: '#fde68a',
    paneColors: ['#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#6366f1', '#d946ef']
  },
  ruby: {
    id: 'ruby',
    nameVi: 'Hồng Ngọc Hoàng Hôn',
    nameEn: 'Sunset Ruby',
    rare: true,
    bgBase: '#14080d',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #3b1020 0%, #1d0a13 54%, #0c0408 100%)',
    causticPrimary: 'rgba(251, 113, 133, 0.18)',
    causticSecondary: 'rgba(251, 191, 36, 0.14)',
    surfaceCard: 'rgba(38, 15, 25, 0.74)',
    surfaceElevated: 'rgba(54, 21, 35, 0.88)',
    surfaceSolidCard: '#260f19',
    surfaceSolidElevated: '#361523',
    borderSubtle: 'rgba(254, 205, 211, 0.16)',
    borderBrass: 'rgba(251, 191, 36, 0.52)',
    accent: '#fb7185',
    accentSoft: 'rgba(251, 113, 133, 0.18)',
    accentInk: '#1f060d',
    wallStroke: '#fbbf24',
    wallHighlight: '#fef08a',
    paneColors: ['#f43f5e', '#fb7185', '#fbbf24', '#f97316', '#e879f9', '#fda4af']
  },
  aurora: {
    id: 'aurora',
    nameVi: 'Cực Quang Đêm',
    nameEn: 'Midnight Aurora',
    rare: true,
    bgBase: '#060d14',
    bgGradient: 'radial-gradient(ellipse at 20% 8%, #0d3238 0%, #091726 54%, #04080e 100%)',
    causticPrimary: 'rgba(52, 211, 153, 0.18)',
    causticSecondary: 'rgba(139, 92, 246, 0.15)',
    surfaceCard: 'rgba(10, 25, 36, 0.74)',
    surfaceElevated: 'rgba(15, 37, 52, 0.88)',
    surfaceSolidCard: '#0a1924',
    surfaceSolidElevated: '#0f2534',
    borderSubtle: 'rgba(167, 243, 208, 0.15)',
    borderBrass: 'rgba(252, 211, 77, 0.46)',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.18)',
    accentInk: '#031712',
    wallStroke: '#fcd34d',
    wallHighlight: '#fef9c3',
    paneColors: ['#10b981', '#22d3ee', '#a78bfa', '#34d399', '#38bdf8', '#c084fc']
  }
};
