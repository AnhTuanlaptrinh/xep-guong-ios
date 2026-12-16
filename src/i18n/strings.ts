import type { Language } from '../storage/saveStore';

export type DifficultyTier = 'easy' | 'medium' | 'hard' | 'master';

export interface I18nStrings {
  appName: string;
  appTagline: string;
  continuePlay: string;
  campaignTitle: string;
  campaignDesc: string;
  dailyTitle: string;
  dailyDesc: string;
  dailyDone: string;
  dailyPending: string;
  endlessTitle: string;
  endlessDesc: string;
  quickPlayTitle: string;
  quickPlayDesc: string;
  quickPlayAnother: string;
  settingsTitle: string;
  back: string;
  shoresTitle: string;
  shoreFilter1To20: string;
  shoreFilter21To40: string;
  shoreFilter41To60: string;
  shoreFilter61To80: string;
  shoreFilterOpenIncomplete: string;
  shoreStarsCount: (earned: number, total: number) => string;
  unlockedNeed: (done: number, req: number) => string;
  panesLit: (done: number, total: number) => string;
  shoreLockedHint: (prevName: string, req: number) => string;
  ruleLabel: string;
  ruleNumberRect: string;
  ruleShapeFixed: (name: string) => string;
  ruleOneShape: string;
  ruleStar: (size?: number, rectOnly?: boolean) => string;
  ruleSunMoon: (size?: number, rectOnly?: boolean) => string;
  ruleShapePalette: string;
  ruleShapeQuota: string;
  ruleFreeformMixArea: string;
  ruleFreeformMixHybrid: string;
  quotaProgressLabel: (placed: number, required: number) => string;
  suggestionTrayTitle: string;
  suggestionTrayCollapse: string;
  suggestionTrayExpand: string;
  suggestionChipAria: (label: string, placed: number, required: number | null) => string;
  ghostPreviewBadge: (current: number, total: number) => string;
  ghostNoCandidateToast: string;
  ghostClueNoCandidateToast: string;
  wallNotice: string;
  draftCellsCount: (n: number) => string;
  undo: string;
  redo: string;
  hint: string;
  clear: string;
  hintRemoved: string;
  hintRevealed: string;
  hintReasonPrefix: string;
  mosaicLitTitle: string;
  mosaicLitSubtitle: string;
  nextPuzzle: string;
  newEndlessBoard: string;
  backToShore: string;
  starsEarnedLabel: (stars: number) => string;
  starChestLabel: string;
  starChestProgress: (current: number, nextMilestone: number) => string;
  starChestClaimedToast: (milestone: number, hints: number) => string;
  starChestBadge: (hints: number) => string;
  starCollectorTitle: string;
  streakLabel: string;
  daysUnit: string;
  playToday: string;
  playedToday: string;
  calendarTitle: string;
  weekdayShort: string[];
  dailyCurveNote: string;
  dailyQuestsTitle: string;
  dailyQuestReward: (hints: number) => string;
  dailyQuestCompleted: string;
  dailyQuestClaimedToast: (title: string, hints: number) => string;
  dailyQuestsReadyCount: (done: number, total: number) => string;
  endlessSelectRule: string;
  endlessSelectDifficulty: string;
  endlessSelectSize: string;
  sizeAuto: string;
  endlessSelectWalls: string;
  wallOptAuto: string;
  wallOptOn: string;
  wallOptOff: string;
  difficultyEasy: string;
  difficultyEasyHint: string;
  difficultyMedium: string;
  difficultyMediumHint: string;
  difficultyHard: string;
  difficultyHardHint: string;
  difficultyMaster: string;
  difficultyMasterHint: string;
  difficultyLabel: (d?: DifficultyTier) => string;
  difficultyStarsAria: (stars: number) => string;
  startPuzzle: string;
  ruleOptNumber: string;
  ruleOptShape: string;
  ruleOptOneShape: string;
  ruleOptStar: string;
  ruleOptSunMoon: string;
  ruleOptShapePalette: string;
  ruleOptShapeQuota: string;
  ruleOptFreeformMix: string;
  endlessSolvedStat: (n: number) => string;
  langLabel: string;
  themeLabel: string;
  trailLabel: string;
  trailMirror: string;
  trailStardust: string;
  trailEmerald: string;
  trailPrism: string;
  trailLockedHint: (requiredStars: number) => string;
  trailEquippedToast: (name: string) => string;
  sfxLabel: string;
  musicLabel: string;
  hapticsLabel: string;
  instantErrorLabel: string;
  timerLabel: string;
  resetProgress: string;
  resetModalTitle: string;
  resetConfirm: string;
  confirmCancel: string;
  confirmAction: string;
  tutorialTitle: string;
  tutorialLines: string[];
  tutorialGotIt: string;
  howToPlay: string;
  paneAriaLabel: (idx: number, solved: boolean) => string;
  guideTitle: string;
  guideTabRect: string;
  guideTabFreeform: string;
  guideTabEditLock: string;
  guideTabRules: string;
  guideCaptionRect: string;
  guideCaptionFreeform: string;
  guideCaptionEditLock: string;
  guideCaptionRules: string;
  guideReplayTutorial: string;
  guideClose: string;
  tutorialSkip: string;
  tutorialStepLabel: (step: number, total: number) => string;
  tutorialStepTitles: string[];
  tutorialStepPrompts: string[];
  tutorialStepSuccess: string;
  tutorialFinish: string;
  tutorialAutoComplete: string;
  editLockBtn: string;
  editUnlockBtn: string;
  editDeleteBtn: string;
  editDoneBtn: string;
  paneLockedToast: string;
  paneUnlockedToast: string;
  paneLockedBlockedToast: string;
  trimBlockedSplitToast: string;
  hintRemovedLockedToast: string;
  paneLockedAria: string;
  hintEmptyToast: string;
  hintDailyGrantedToast: (amount: number) => string;
  hintSolveRewardToast: (amount: number) => string;
  hintCountAria: (n: number) => string;
  pressBackAgainToExit: string;
  noteToolBtn: string;
  noteToolActiveToast: string;
  clearNotesLabel: string;
  galleryTitle: string;
  galleryDesc: string;
  galleryBacklightToggle: string;
  galleryAchievementsTab: string;
  galleryWindowsTab: string;
  galleryRecordsTab: string;
  recordsTotalSolved: string;
  recordsTotalStars: string;
  recordsThreeStarCount: string;
  recordsBestStreak: string;
  recordsCurrentStreak: string;
  recordsFastestTime: string;
  recordsMasterSolves: string;
  recordsNoHintSolves: string;
  recordsExpeditionClears: string;
  recordsEndlessSolves: string;
  recordsQuickPlaySolves: string;
  recordsNoTimeYet: string;
  achievementsUnlocked: (done: number, total: number) => string;
  achievementUnlockedToast: (title: string, hints: number) => string;
  themeLockedHint: (reqDesc: string) => string;
  rareThemeBadge: string;
  expeditionTitle: string;
  expeditionDesc: string;
  expeditionTier3: string;
  expeditionTier5: string;
  expeditionStageProgress: (cur: number, total: number) => string;
  expeditionContinue: string;
  expeditionStartNew: string;
  expeditionNextStage: string;
  expeditionCompleteTitle: string;
  expeditionCompleteDesc: (reward: number) => string;
}

const VI: I18nStrings = {
  appName: 'Xếp Gương',
  appTagline: 'Xếp mảnh gương sáng, ghép tranh lăng kính',
  continuePlay: 'Tiếp tục hành trình',
  campaignTitle: 'Hành Trình',
  campaignDesc: '80 Chương • 1.200 màn',
  dailyTitle: 'Mỗi Ngày',
  dailyDesc: 'Thử thách ngoại tuyến',
  dailyDone: 'Đã thắp sáng hôm nay',
  dailyPending: 'Sẵn sàng hôm nay',
  endlessTitle: 'Chơi Tự Do',
  endlessDesc: 'Tạo bàn chơi vô tận theo luật & độ khó',
  quickPlayTitle: 'Ván Nhanh',
  quickPlayDesc: '1 chạm vào bàn vừa sức',
  quickPlayAnother: 'Ván Nhanh Khác',
  settingsTitle: 'Cài đặt',
  back: 'Quay lại',
  shoresTitle: 'Chọn Chương Gương',
  shoreFilter1To20: '1–20',
  shoreFilter21To40: '21–40',
  shoreFilter41To60: '41–60',
  shoreFilter61To80: '61–80',
  shoreFilterOpenIncomplete: 'Đang mở / Chưa xong',
  shoreStarsCount: (earned, total) => `${earned}/${total} Sao`,
  unlockedNeed: (done, req) => `Giải ${done}/${req} màn chương trước để mở`,
  panesLit: (done, total) => `${done}/${total} ô gương sáng`,
  shoreLockedHint: (prevName, req) => `Hoàn thành ít nhất ${req} màn tại "${prevName}" để mở khóa chương này.`,
  ruleLabel: 'Thẻ Luật',
  ruleNumberRect: 'Mỗi mảnh là hình chữ nhật có diện tích đúng bằng con số bên trong.',
  ruleShapeFixed: (name) => `Mọi mảnh phải có đúng hình "${name}" (được xoay hoặc lật).`,
  ruleOneShape: 'Tìm ĐÚNG 1 hình bên dưới để lát kín toàn bộ Bảng (được xoay & lật).',
  ruleStar: (size, rectOnly) =>
    `Mỗi mảnh chứa đúng 1 Ngôi sao${size ? `, gồm đúng ${size} ô` : ''}${rectOnly ? ' (chỉ hình chữ nhật)' : ''}.`,
  ruleSunMoon: (size, rectOnly) =>
    `Mỗi mảnh chứa đúng 1 Mặt trời và 1 Mặt trăng${size ? ` (${size} ô)` : ''}${rectOnly ? ' (hình chữ nhật)' : ''}.`,
  ruleShapePalette: 'Mỗi mảnh phải khớp một trong các hình mẫu bên dưới (được xoay & lật).',
  ruleShapeQuota: 'Lát kín bảng bằng đúng số lượng từng hình mẫu quy định (được xoay & lật).',
  ruleFreeformMixArea: 'Cắt thành các mảnh tự do (kể cả đa giác gấp khúc) có diện tích đúng bằng con số bên trong.',
  ruleFreeformMixHybrid: 'Lát kín bằng các hình mẫu cho phép; nếu có chữ số, mảnh đó phải có diện tích đúng bằng số.',
  quotaProgressLabel: (placed, required) => `${placed}/${required}`,
  suggestionTrayTitle: 'Mẫu gợi ý (chạm để xem thử)',
  suggestionTrayCollapse: 'Thu gọn',
  suggestionTrayExpand: 'Mở khay',
  suggestionChipAria: (label, placed, required) =>
    required !== null ? `Xem thử mẫu ${label} (${placed}/${required})` : `Xem thử mẫu ${label}`,
  ghostPreviewBadge: (current, total) => `${current}/${total}`,
  ghostNoCandidateToast: 'Không còn vị trí hợp lệ cho mẫu hình này.',
  ghostClueNoCandidateToast: 'Chưa tìm thấy mảnh hợp lệ cho ô gợi ý này.',
  wallNotice: 'Không được cắt xuyên hoặc bọc vòng qua vách ngăn vàng.',
  draftCellsCount: (n) => `${n} ô`,
  undo: 'Hoàn tác',
  redo: 'Làm lại',
  hint: 'Gợi ý',
  clear: 'Xóa hết',
  hintRemoved: 'Đã gỡ một mảnh chưa khớp để bạn đi lại.',
  hintRevealed: 'Đã thắp sáng một mảnh gương chuẩn.',
  hintReasonPrefix: 'Lý do gợi ý',
  mosaicLitTitle: 'Bức Gương Đã Bừng Sáng!',
  mosaicLitSubtitle: 'Toàn bộ tấm gương lăng kính đã khớp hoàn hảo.',
  nextPuzzle: 'Màn tiếp theo',
  newEndlessBoard: 'Sinh bàn mới',
  backToShore: 'Về Chương Gương',
  starsEarnedLabel: (stars) => `${stars} Sao Hoàn Mỹ`,
  starChestLabel: 'Rương Mốc Sao',
  starChestProgress: (current, nextMilestone) => `${current}/${nextMilestone} Sao tới rương tiếp (+3 Gợi ý)`,
  starChestClaimedToast: (milestone, hints) => `Mở Rương ${milestone} Sao! Nhận +${hints} Gợi ý`,
  starChestBadge: (hints) => `Rương Sao +${hints} Gợi ý`,
  starCollectorTitle: 'Người Sưu Tập Sao',
  streakLabel: 'Chuỗi ngày liên tiếp',
  daysUnit: 'ngày',
  playToday: 'Chơi Màn Hôm Nay',
  playedToday: 'Chơi Lại Màn Hôm Nay',
  calendarTitle: 'Lịch Tháng Thử Thách',
  weekdayShort: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
  dailyCurveNote: 'Độ khó tăng dần từ đầu tuần tới cuối tuần',
  dailyQuestsTitle: '3 Nhiệm Vụ Ngày',
  dailyQuestReward: (hints) => `+${hints} Gợi ý`,
  dailyQuestCompleted: 'Đã nhận',
  dailyQuestClaimedToast: (title, hints) => `Hoàn thành "${title}" (+${hints} Gợi ý)`,
  dailyQuestsReadyCount: (done, total) => `${done}/${total} nhiệm vụ`,
  endlessSelectRule: 'Chọn thẻ luật',
  endlessSelectDifficulty: 'Chọn độ khó',
  endlessSelectSize: 'Kích thước Bảng',
  sizeAuto: 'Theo độ khó',
  endlessSelectWalls: 'Vách ngăn cố định',
  wallOptAuto: 'Tự động',
  wallOptOn: 'Có vách',
  wallOptOff: 'Không vách',
  difficultyEasy: 'Nhẹ nhàng',
  difficultyEasyHint: '4×4 – 4×5',
  difficultyMedium: 'Cân bằng',
  difficultyMediumHint: '5×5 – 5×6',
  difficultyHard: 'Thử thách',
  difficultyHardHint: '6×6 – 7×7',
  difficultyMaster: 'Đại sư',
  difficultyMasterHint: '8×8 – 9×9',
  difficultyLabel: (d) => {
    switch (d) {
      case 'easy':
        return 'Nhẹ nhàng';
      case 'hard':
        return 'Thử thách';
      case 'master':
        return 'Đại sư';
      default:
        return 'Cân bằng';
    }
  },
  difficultyStarsAria: (stars) => `Độ khó ${stars} sao`,
  startPuzzle: 'Bắt đầu xếp gương',
  ruleOptNumber: 'Gương Vuông Số',
  ruleOptShape: 'Khuôn Gương Cố Định',
  ruleOptOneShape: 'Đồng Khuôn Bí Ẩn',
  ruleOptStar: 'Gương Sao Độc Đạo',
  ruleOptSunMoon: 'Gương Nhật Nguyệt',
  ruleOptShapePalette: 'Khay Gương Đa Hình',
  ruleOptShapeQuota: 'Định Mức Mảnh Gương',
  ruleOptFreeformMix: 'Gương Đa Giác Tự Do',
  endlessSolvedStat: (n) => `${n} bàn tự do đã hoàn thành`,
  langLabel: 'Ngôn ngữ',
  themeLabel: 'Bảng màu gương',
  trailLabel: 'Vệt sáng ngón tay',
  trailMirror: 'Ánh Gương',
  trailStardust: 'Bụi Sao',
  trailEmerald: 'Ngọc Lục Bảo',
  trailPrism: 'Lăng Kính',
  trailLockedHint: (requiredStars) => `Cần ${requiredStars} Sao để mở khóa hiệu ứng này.`,
  trailEquippedToast: (name) => `Đã trang bị vệt sáng "${name}".`,
  sfxLabel: 'Âm thanh chuông gương',
  musicLabel: 'Nhạc nền thư giãn',
  hapticsLabel: 'Rung phản hồi',
  instantErrorLabel: 'Báo dấu ✕ tức thì khi mảnh sai',
  timerLabel: 'Hiện đồng hồ đếm giờ',
  resetProgress: 'Xóa toàn bộ tiến độ',
  resetModalTitle: 'Xác nhận đặt lại?',
  resetConfirm: 'Toàn bộ màn đã giải, số sao, chuỗi ngày, lượt gợi ý thưởng và bản nháp đang chơi sẽ bị xóa.',
  confirmCancel: 'Giữ lại',
  confirmAction: 'Xóa tiến độ',
  tutorialTitle: 'Cách xếp gương',
  tutorialLines: [
    'Màn hình chữ nhật (Gương Vuông Số hoặc có chú thích hình chữ nhật): kéo từ góc tới góc qua nhiều dòng/cột, kéo ngược về ô đầu để thu nhỏ, trượt mượt dọc theo vách ngăn vàng.',
    'Màn đa giác tự do: quét cọ qua các ô liền kề để tô và rẽ nhánh thoải mái qua nhiều dòng mà không mất ô đã vẽ; lướt xiên hoặc nhanh sẽ tự nối mượt qua cạnh mở.',
    'Chạm nhanh 1 lần vào mảnh đã đặt để chọn sửa tự do (nối thêm hoặc gọt ô rìa); nhấn giữ (~320ms) hoặc bấm Khóa để chốt đồng bảo vệ mảnh.',
    'Không thể vẽ băng qua hoặc bọc vòng qua vách ngăn vàng.'
  ],
  tutorialGotIt: 'Đã hiểu, bắt đầu thôi!',
  howToPlay: 'Hướng dẫn',
  paneAriaLabel: (idx, solved) => `Ô gương số ${idx}, ${solved ? 'đã giải' : 'chưa giải'}`,
  guideTitle: 'Thư viện Cử chỉ & Luật',
  guideTabRect: 'Kéo Chữ Nhật',
  guideTabFreeform: 'Cọ Tự Do',
  guideTabEditLock: 'Sửa & Khóa',
  guideTabRules: 'Thẻ Luật & Vách',
  guideCaptionRect: 'Kéo từ góc tới góc qua nhiều dòng/cột, kéo ngược lại để thu nhỏ và trượt mượt dọc theo vách vàng.',
  guideCaptionFreeform: 'Quét cọ tự do để tô và rẽ nhánh đa hướng; lướt xiên tự nối mượt qua các cạnh mở.',
  guideCaptionEditLock: 'Chạm chọn mảnh để kéo nối thêm ô hoặc chạm ô rìa để gọt bớt; nhấn giữ hoặc bấm Khóa để chốt đồng bảo vệ.',
  guideCaptionRules: 'Quan sát Thẻ Luật ở đầu bàn chơi và tuyệt đối không cắt xuyên qua vách ngăn vàng.',
  guideReplayTutorial: 'Thực hành Tân thủ (3 bước)',
  guideClose: 'Đóng',
  tutorialSkip: 'Bỏ qua',
  tutorialStepLabel: (step, total) => `Bước ${step}/${total}`,
  tutorialStepTitles: [
    'Bước 1: Kéo cắt khối chữ nhật',
    'Bước 2: Sửa mảnh & Khóa đồng',
    'Bước 3: Thắp sáng & Nhận Gợi ý'
  ],
  tutorialStepPrompts: [
    'Kéo từ ô số 4 qua nhiều dòng để cắt thành hình chữ nhật 2×2.',
    'Chạm vào mảnh đã đặt để mở thanh sửa, thử nối/gọt ô rồi bấm Khóa (hoặc nhấn giữ) để chốt đồng.',
    'Bấm nút Gợi ý phát sáng để thắp sáng mảnh gương cuối cùng và nhận thưởng +1 Gợi ý cho mỗi màn mới!'
  ],
  tutorialStepSuccess: 'Tuyệt vời!',
  tutorialFinish: 'Hoàn tất',
  tutorialAutoComplete: 'Làm mẫu bước này',
  editLockBtn: 'Khóa',
  editUnlockBtn: 'Mở khóa',
  editDeleteBtn: 'Xóa mảnh',
  editDoneBtn: 'Xong',
  paneLockedToast: 'Đã khóa mảnh gương bằng chốt đồng.',
  paneUnlockedToast: 'Đã mở khóa mảnh gương.',
  paneLockedBlockedToast: 'Mảnh đang khóa. Nhấn giữ để mở khóa.',
  trimBlockedSplitToast: 'Không thể gọt ô này vì sẽ làm đứt đôi mảnh gương.',
  hintRemovedLockedToast: 'Đã gỡ một mảnh khóa đang chắn lời giải.',
  paneLockedAria: 'Đã khóa',
  hintEmptyToast: 'Hết lượt gợi ý! Giải màn mới (+1) hoặc quay lại vào ngày mới (+5).',
  hintDailyGrantedToast: (amount) => `Chào ngày mới! Đã cộng +${amount} lượt Gợi ý tích lũy.`,
  hintSolveRewardToast: (amount) => `+${amount} Gợi ý (Thưởng màn mới)`,
  hintCountAria: (n) => `Còn ${n} lượt gợi ý`,
  pressBackAgainToExit: 'Vuốt hoặc nhấn Quay lại lần nữa để thoát.',
  noteToolBtn: 'Nháp ×',
  noteToolActiveToast: 'Chế độ Nháp ×: chạm các ô để đánh dấu ranh giới tạm.',
  clearNotesLabel: 'Xóa dấu nháp',
  galleryTitle: 'Bộ Sưu Tập & Thành Tựu',
  galleryDesc: 'Kỷ lục cá nhân, cửa sổ & thành tựu',
  galleryBacklightToggle: 'Đèn nền',
  galleryAchievementsTab: 'Thành tựu',
  galleryWindowsTab: 'Cửa sổ Chương',
  galleryRecordsTab: 'Hồ Sơ Kỷ Lục',
  recordsTotalSolved: 'Tổng màn đã giải',
  recordsTotalStars: 'Tổng số Sao',
  recordsThreeStarCount: 'Màn đạt 3 Sao Hoàn Mỹ',
  recordsBestStreak: 'Chuỗi ngày dài nhất',
  recordsCurrentStreak: 'Chuỗi ngày hiện tại',
  recordsFastestTime: 'Kỷ lục nhanh nhất',
  recordsMasterSolves: 'Màn Đại sư đã giải',
  recordsNoHintSolves: 'Giải không dùng Gợi ý',
  recordsExpeditionClears: 'Vượt Ải Liên Hoàn đạt được',
  recordsEndlessSolves: 'Màn Chơi Tự Do đã giải',
  recordsQuickPlaySolves: 'Màn Ván Nhanh đã giải',
  recordsNoTimeYet: 'Chưa có',
  achievementsUnlocked: (done, total) => `${done}/${total} danh hiệu đã mở`,
  achievementUnlockedToast: (title, hints) => `Mở khóa "${title}" (+${hints} Gợi ý)`,
  themeLockedHint: (reqDesc) => `Mở khóa khi: ${reqDesc}`,
  rareThemeBadge: 'Hiếm',
  expeditionTitle: 'Vượt Ải Liên Hoàn',
  expeditionDesc: 'Chuỗi thử thách liên hoàn nhận thưởng lớn',
  expeditionTier3: 'Chuỗi Ngắn (3 màn)',
  expeditionTier5: 'Chuỗi Lớn (5 màn)',
  expeditionStageProgress: (cur, total) => `Ải ${cur}/${total}`,
  expeditionContinue: 'Tiếp tục vượt ải',
  expeditionStartNew: 'Bắt đầu chuỗi mới',
  expeditionNextStage: 'Qua ải tiếp theo',
  expeditionCompleteTitle: 'Vượt Ải Hoàn Hảo!',
  expeditionCompleteDesc: (reward) => `Hoàn thành toàn bộ chuỗi thử thách và nhận +${reward} Gợi ý.`
};

const EN: I18nStrings = {
  appName: 'Mirror Mosaic',
  appTagline: 'Fit mirror shards, illuminate the prism',
  continuePlay: 'Continue Journey',
  campaignTitle: 'Journey',
  campaignDesc: '80 Chapters • 1,200 boards',
  dailyTitle: 'Daily',
  dailyDesc: 'Offline daily boards',
  dailyDone: 'Lit today',
  dailyPending: 'Ready today',
  endlessTitle: 'Free Play',
  endlessDesc: 'Generate infinite solvable boards',
  quickPlayTitle: 'Quick Play',
  quickPlayDesc: '1-tap matched board',
  quickPlayAnother: 'Another Quick Board',
  settingsTitle: 'Settings',
  back: 'Back',
  shoresTitle: 'Select Chapter',
  shoreFilter1To20: '1–20',
  shoreFilter21To40: '21–40',
  shoreFilter41To60: '41–60',
  shoreFilter61To80: '61–80',
  shoreFilterOpenIncomplete: 'Open / In Progress',
  shoreStarsCount: (earned, total) => `${earned}/${total} Stars`,
  unlockedNeed: (done, req) => `Solve ${done}/${req} in previous chapter to unlock`,
  panesLit: (done, total) => `${done}/${total} panes lit`,
  shoreLockedHint: (prevName, req) => `Complete at least ${req} boards in "${prevName}" to unlock this chapter.`,
  ruleLabel: 'Rule Card',
  ruleNumberRect: 'Each pane must be a rectangle matching the area number inside it.',
  ruleShapeFixed: (name) => `Every pane must match "${name}" (rotations & flips allowed).`,
  ruleOneShape: 'Find the ONE shape below that tiles the whole Board (rotate & flip allowed).',
  ruleStar: (size, rectOnly) =>
    `Each pane must contain exactly 1 Star${size ? ` and ${size} cells` : ''}${rectOnly ? ' (rectangles only)' : ''}.`,
  ruleSunMoon: (size, rectOnly) =>
    `Each pane must contain 1 Sun and 1 Moon${size ? ` (${size} cells)` : ''}${rectOnly ? ' (rectangles only)' : ''}.`,
  ruleShapePalette: 'Each pane must match one of the allowed shapes below (rotations & flips allowed).',
  ruleShapeQuota: 'Tile the Board using the exact required count for each shape below (rotate & flip allowed).',
  ruleFreeformMixArea: 'Cut freeform panes (including bent polyominoes) matching the area number inside each pane.',
  ruleFreeformMixHybrid: 'Tile with the allowed shapes; any pane holding a number must also match that exact cell count.',
  quotaProgressLabel: (placed, required) => `${placed}/${required}`,
  suggestionTrayTitle: 'Shape Guide (tap to preview)',
  suggestionTrayCollapse: 'Hide',
  suggestionTrayExpand: 'Show',
  suggestionChipAria: (label, placed, required) =>
    required !== null ? `Preview shape ${label} (${placed}/${required})` : `Preview shape ${label}`,
  ghostPreviewBadge: (current, total) => `${current}/${total}`,
  ghostNoCandidateToast: 'No valid placement remaining for this shape.',
  ghostClueNoCandidateToast: 'No valid placement found for this clue cell.',
  wallNotice: 'Panes cannot cross or straddle thick golden walls.',
  draftCellsCount: (n) => `${n} cells`,
  undo: 'Undo',
  redo: 'Redo',
  hint: 'Hint',
  clear: 'Clear',
  hintRemoved: 'Cleared a misplaced pane.',
  hintRevealed: 'Revealed a matching mirror pane.',
  hintReasonPrefix: 'Hint insight',
  mosaicLitTitle: 'Mosaic Illuminated!',
  mosaicLitSubtitle: 'Every mirror facet fits in harmony.',
  nextPuzzle: 'Next Board',
  newEndlessBoard: 'New Board',
  backToShore: 'Back to Chapter',
  starsEarnedLabel: (stars) => `${stars}-Star Rating`,
  starChestLabel: 'Star Milestone Chest',
  starChestProgress: (current, nextMilestone) => `${current}/${nextMilestone} Stars to next chest (+3 Hints)`,
  starChestClaimedToast: (milestone, hints) => `Star Chest ${milestone} opened! +${hints} Hints`,
  starChestBadge: (hints) => `Star Chest +${hints} Hints`,
  starCollectorTitle: 'Star Collector',
  streakLabel: 'Current Streak',
  daysUnit: 'days',
  playToday: "Play Today's Board",
  playedToday: "Replay Today's Board",
  calendarTitle: 'Daily Calendar',
  weekdayShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  dailyCurveNote: 'Difficulty rises gently from Monday to Sunday',
  dailyQuestsTitle: 'Daily Quests',
  dailyQuestReward: (hints) => `+${hints} Hints`,
  dailyQuestCompleted: 'Claimed',
  dailyQuestClaimedToast: (title, hints) => `Quest complete: "${title}" (+${hints} Hints)`,
  dailyQuestsReadyCount: (done, total) => `${done}/${total} quests`,
  endlessSelectRule: 'Rule Card',
  endlessSelectDifficulty: 'Difficulty',
  endlessSelectSize: 'Board Size',
  sizeAuto: 'Auto',
  endlessSelectWalls: 'Fixed Wall',
  wallOptAuto: 'Auto',
  wallOptOn: 'Included',
  wallOptOff: 'None',
  difficultyEasy: 'Gentle',
  difficultyEasyHint: '4×4 – 4×5',
  difficultyMedium: 'Balanced',
  difficultyMediumHint: '5×5 – 5×6',
  difficultyHard: 'Challenging',
  difficultyHardHint: '6×6 – 7×7',
  difficultyMaster: 'Master',
  difficultyMasterHint: '8×8 – 9×9',
  difficultyLabel: (d) => {
    switch (d) {
      case 'easy':
        return 'Gentle';
      case 'hard':
        return 'Challenging';
      case 'master':
        return 'Master';
      default:
        return 'Balanced';
    }
  },
  difficultyStarsAria: (stars) => `${stars}-star difficulty`,
  startPuzzle: 'Generate Board',
  ruleOptNumber: 'Numbered Rectangles',
  ruleOptShape: 'Fixed Mold',
  ruleOptOneShape: 'Mystery Single Mold',
  ruleOptStar: 'Lone Star Mirror',
  ruleOptSunMoon: 'Sun & Moon Mirror',
  ruleOptShapePalette: 'Multi-Shape Tray',
  ruleOptShapeQuota: 'Shape Quota',
  ruleOptFreeformMix: 'Freeform Mosaic',
  endlessSolvedStat: (n) => `${n} free-play boards solved`,
  langLabel: 'Language',
  themeLabel: 'Mirror Palette',
  trailLabel: 'Finger Trail Effect',
  trailMirror: 'Mirror Glint',
  trailStardust: 'Stardust',
  trailEmerald: 'Emerald Wake',
  trailPrism: 'Prism Spectrum',
  trailLockedHint: (requiredStars) => `Reach ${requiredStars} Stars to unlock this trail.`,
  trailEquippedToast: (name) => `Equipped "${name}" trail.`,
  sfxLabel: 'Mirror Chime SFX',
  musicLabel: 'Ambient Pad Music',
  hapticsLabel: 'Touch Haptics',
  instantErrorLabel: 'Show instant ✕ on invalid pane',
  timerLabel: 'Show board timer',
  resetProgress: 'Reset All Progress',
  resetModalTitle: 'Reset all progress?',
  resetConfirm: 'All solved boards, stars, streaks, hint rewards, and saved drafts will be permanently cleared.',
  confirmCancel: 'Cancel',
  confirmAction: 'Reset All',
  tutorialTitle: 'How to Fit Mirrors',
  tutorialLines: [
    'Rectangle boards (Numbered Rectangles or rectangle-only rules): drag corner-to-corner across rows and columns, pull back toward your start cell to shrink, and slide smoothly along golden walls.',
    'Freeform boards: sweep across adjacent cells to paint and branch across rows without losing drawn cells; diagonal or fast sweeps bridge smoothly through open edges.',
    'Tap a placed pane once to select it for free-edit reshape (drag to extend or tap an outer cell to trim); long-press (~320ms) or tap Lock to protect it with a brass seal.',
    'Panes cannot cross or straddle thick golden walls.'
  ],
  tutorialGotIt: 'Got it, let’s play!',
  howToPlay: 'Guide',
  paneAriaLabel: (idx, solved) => `Mirror pane ${idx}, ${solved ? 'solved' : 'unsolved'}`,
  guideTitle: 'Gesture & Rule Guide',
  guideTabRect: 'Rectangle Drag',
  guideTabFreeform: 'Freeform Brush',
  guideTabEditLock: 'Edit & Lock',
  guideTabRules: 'Rules & Walls',
  guideCaptionRect: 'Drag corner-to-corner across rows and columns, pull back to shrink, and clamp smoothly along golden walls.',
  guideCaptionFreeform: 'Sweep freely across adjacent cells to branch; diagonal drags bridge cleanly through open edges.',
  guideCaptionEditLock: 'Tap a pane to reshape (extend or trim outer cells); long-press or tap Lock to latch the brass border.',
  guideCaptionRules: 'Follow the Rule Card above the board and never cross thick golden Fixed Walls.',
  guideReplayTutorial: 'Interactive Tutorial (3 Steps)',
  guideClose: 'Close',
  tutorialSkip: 'Skip',
  tutorialStepLabel: (step, total) => `Step ${step}/${total}`,
  tutorialStepTitles: [
    'Step 1: Multi-Row Rectangle Drag',
    'Step 2: Free-Edit Reshape & Brass Lock',
    'Step 3: Illuminate & Hint Economy'
  ],
  tutorialStepPrompts: [
    'Drag across rows from clue 4 to cut a 2×2 rectangle.',
    'Tap the placed pane to open its edit bar, reshape or trim an edge cell, then tap Lock (or long-press) to seal it.',
    'Tap the glowing Hint button to illuminate the final pane and earn +1 Hint for every new board!'
  ],
  tutorialStepSuccess: 'Great job!',
  tutorialFinish: 'Finish',
  tutorialAutoComplete: 'Demonstrate step',
  editLockBtn: 'Lock',
  editUnlockBtn: 'Unlock',
  editDeleteBtn: 'Delete',
  editDoneBtn: 'Done',
  paneLockedToast: 'Pane locked with brass seal.',
  paneUnlockedToast: 'Pane unlocked.',
  paneLockedBlockedToast: 'Pane is locked. Long-press to unlock.',
  trimBlockedSplitToast: 'Cannot trim this cell without splitting the pane.',
  hintRemovedLockedToast: 'Cleared a locked pane blocking the solution.',
  paneLockedAria: 'Locked',
  hintEmptyToast: 'Out of hints! Solve a new board (+1) or return on a new day (+5).',
  hintDailyGrantedToast: (amount) => `New day! +${amount} Daily Hints added to your balance.`,
  hintSolveRewardToast: (amount) => `+${amount} Hint (New Board)`,
  hintCountAria: (n) => `Available hints: ${n}`,
  pressBackAgainToExit: 'Press Back again to exit.',
  noteToolBtn: 'Mark ×',
  noteToolActiveToast: 'Pencil Mark × active: tap cells to toggle temporary boundary notes.',
  clearNotesLabel: 'Clear marks',
  galleryTitle: 'Collection & Milestones',
  galleryDesc: 'Personal records, windows & artisan milestones',
  galleryBacklightToggle: 'Backlight',
  galleryAchievementsTab: 'Achievements',
  galleryWindowsTab: 'Chapter Windows',
  galleryRecordsTab: 'Personal Records',
  recordsTotalSolved: 'Total Boards Solved',
  recordsTotalStars: 'Total Stars',
  recordsThreeStarCount: 'Perfect 3-Star Boards',
  recordsBestStreak: 'Best Daily Streak',
  recordsCurrentStreak: 'Current Daily Streak',
  recordsFastestTime: 'Fastest Solve Time',
  recordsMasterSolves: 'Master Boards Solved',
  recordsNoHintSolves: 'No-Hint Solves',
  recordsExpeditionClears: 'Gauntlet Runs Cleared',
  recordsEndlessSolves: 'Free Play Boards',
  recordsQuickPlaySolves: 'Quick Play Boards',
  recordsNoTimeYet: 'None yet',
  achievementsUnlocked: (done, total) => `${done}/${total} milestones unlocked`,
  achievementUnlockedToast: (title, hints) => `Unlocked "${title}" (+${hints} Hints)`,
  themeLockedHint: (reqDesc) => `Unlock requirement: ${reqDesc}`,
  rareThemeBadge: 'Rare',
  expeditionTitle: 'Gauntlet Run',
  expeditionDesc: 'Multi-stage runs for big hint rewards',
  expeditionTier3: 'Short Run (3 stages)',
  expeditionTier5: 'Grand Run (5 stages)',
  expeditionStageProgress: (cur, total) => `Stage ${cur}/${total}`,
  expeditionContinue: 'Continue Run',
  expeditionStartNew: 'Start New Run',
  expeditionNextStage: 'Next Stage',
  expeditionCompleteTitle: 'Gauntlet Cleared!',
  expeditionCompleteDesc: (reward) => `Run complete! Earned +${reward} Hints.`
};

export function getStrings(lang: Language): I18nStrings {
  return lang === 'vi' ? VI : EN;
}
