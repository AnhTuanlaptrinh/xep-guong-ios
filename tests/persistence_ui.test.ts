import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS } from '../src/core/achievements';
import { getDailyQuestsForDate } from '../src/core/dailyQuests';
import { PuzzleSession } from '../src/core/session';
import { CAMPAIGN_SHORES, TOTAL_CAMPAIGN_BOARDS } from '../src/data/campaign';
import { getStrings } from '../src/i18n/strings';
import { DEFAULT_SETTINGS, SaveStore } from '../src/storage/saveStore';
import { GlassIsleApp } from '../src/ui/app';
import { BoardView } from '../src/ui/boardView';
import { renderDailyHtml } from '../src/ui/dailyView';
import { renderEndlessHtml } from '../src/ui/endlessView';
import { getGuideTabForPuzzle } from '../src/ui/guideModal';
import { renderHomeHtml } from '../src/ui/homeView';
import { renderLivingCrestSvg } from '../src/ui/icons';
import { renderSettingsHtml } from '../src/ui/settingsView';
import { renderShoreWindowSvg, renderShoresGridHtml } from '../src/ui/shoreView';
import { GLASS_THEMES } from '../src/ui/themes';

const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;

function collectLeafCssRules(css: string): { selector: string; body: string }[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: { selector: string; body: string }[] = [];

  function scan(input: string, start: number, end: number): void {
    let i = start;
    while (i < end) {
      const openIdx = input.indexOf('{', i);
      if (openIdx === -1 || openIdx >= end) break;
      const header = input.slice(i, openIdx).trim();

      let depth = 1;
      let j = openIdx + 1;
      while (j < end && depth > 0) {
        if (input[j] === '{') depth++;
        else if (input[j] === '}') depth--;
        j++;
      }
      const closeIdx = j - 1;
      if (header.startsWith('@media') || header.startsWith('@supports')) {
        scan(input, openIdx + 1, closeIdx);
      } else if (!header.startsWith('@keyframes')) {
        rules.push({ selector: header, body: input.slice(openIdx + 1, closeIdx) });
      }
      i = closeIdx + 1;
    }
  }

  scan(stripped, 0, stripped.length);
  return rules;
}

describe('Persistence, Bilingual Strings, Design Tokens & UI Views', () => {
  it('tracks solved puzzles, drafts, daily dates, and endless stats in SaveStore with legacy compatibility', () => {
    const store = new SaveStore();
    expect(store.getSettings().lang).toBe('vi');

    store.markSolved('shore-1-1', 42);
    expect(store.isSolved('shore-1-1')).toBe(true);
    expect(store.getState().bestTimesSec['shore-1-1']).toBe(42);

    store.markDailyCompleted('2026-12-16');
    expect(store.getState().dailyCompletedDates).toContain('2026-12-16');

    expect(store.incrementEndlessSolved()).toBe(1);
    store.updateSettings({ lang: 'en', theme: 'amber' });
    expect(store.getSettings().lang).toBe('en');
    expect(store.getSettings().theme).toBe('amber');

    // Backward compatibility: legacy shore-1-1..shore-6-15 progress + drafts + Shores 7..12
    const legacySolvedIds: string[] = [];
    const legacyBestTimes: Record<string, number> = {};
    for (let s = 1; s <= 6; s++) {
      for (let p = 1; p <= 15; p++) {
        const id = `shore-${s}-${p}`;
        legacySolvedIds.push(id);
        legacyBestTimes[id] = 30 + s + p;
      }
    }
    const legacyStore = new SaveStore({
      solvedIds: legacySolvedIds,
      bestTimesSec: legacyBestTimes,
      inProgress: {
        'shore-6-15': [{ id: 'draft-1', colorIndex: 0, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }] }]
      }
    });
    expect(legacyStore.isSolved('shore-1-1')).toBe(true);
    expect(legacyStore.isSolved('shore-6-15')).toBe(true);
    expect(legacyStore.getState().bestTimesSec['shore-6-15']).toBe(51);
    expect(legacyStore.getDraft('shore-6-15')).toHaveLength(1);

    legacyStore.markSolved('shore-7-1', 55);
    legacyStore.markSolved('shore-12-15', 120);
    legacyStore.markSolved('shore-40-15', 180);
    expect(legacyStore.isSolved('shore-7-1')).toBe(true);
    expect(legacyStore.isSolved('shore-12-15')).toBe(true);
    expect(legacyStore.isSolved('shore-40-15')).toBe(true);
    expect(legacyStore.getState().bestTimesSec['shore-12-15']).toBe(120);
    expect(legacyStore.getState().bestTimesSec['shore-40-15']).toBe(180);
  });

  it('exposes complete semantic design tokens across all 6 glass themes (jade, amber, sapphire, prism, ruby, aurora)', () => {
    const expectedThemeIds = ['jade', 'amber', 'sapphire', 'prism', 'ruby', 'aurora'] as const;
    expect(Object.keys(GLASS_THEMES)).toEqual(expectedThemeIds);

    for (const id of expectedThemeIds) {
      const theme = GLASS_THEMES[id];
      expect(theme.id).toBe(id);
      expect(theme.bgBase).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.surfaceSolidCard).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.surfaceSolidElevated).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.accentInk).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.borderBrass).toBeTruthy();
      expect(theme.wallStroke).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.wallHighlight).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(theme.paneColors).toHaveLength(6);
      for (const hex of theme.paneColors) {
        expect(hex).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
  });

  it('renders 15 accessible stained-glass panes with difficulty stars in Shore window SVG and enforces 80-Shore cluster filters & unlock progress', () => {
    const vi = getStrings('vi');
    const en = getStrings('en');
    expect(vi.appName).toBe('Xếp Gương');
    expect(en.appName).toBe('Mirror Mosaic');
    expect(vi.campaignTitle).toBe('Hành Trình');
    expect(en.campaignTitle).toBe('Journey');
    expect(vi.campaignDesc).toContain('80');
    expect(vi.campaignDesc).toContain('1.200');
    expect(en.campaignDesc).toContain('80');
    expect(en.campaignDesc).toContain('1,200');
    expect(vi.ruleOptNumber).toBe('Gương Vuông Số');
    expect(vi.ruleOptShape).toBe('Khuôn Gương Cố Định');
    expect(vi.ruleOptOneShape).toBe('Đồng Khuôn Bí Ẩn');
    expect(vi.ruleOptShapePalette).toBe('Khay Gương Đa Hình');
    expect(vi.ruleOptShapeQuota).toBe('Định Mức Mảnh Gương');
    expect(vi.ruleOptFreeformMix).toBe('Gương Đa Giác Tự Do');
    expect(vi.ruleOptStar).toBe('Gương Sao Độc Đạo');
    expect(vi.ruleOptSunMoon).toBe('Gương Nhật Nguyệt');

    const shore1 = CAMPAIGN_SHORES[0];
    const svg = renderShoreWindowSvg(shore1, new Set(['shore-1-1']), GLASS_THEMES.jade, vi);
    expect(svg.match(/data-puzzle-id="/g)?.length).toBe(15);
    expect(svg.match(/data-stars="/g)?.length).toBe(15);
    expect(svg).toContain('class="arch-pane is-solved " data-puzzle-id="shore-1-1"');
    expect(svg).toContain('class="arch-pane  is-next" data-puzzle-id="shore-1-2"');
    expect(svg).toContain('role="button" tabindex="0"');
    expect(svg).not.toContain('is-shore-complete');

    // 15/15 solved marks .shore-window-svg with is-shore-complete
    const allShore1Solved = new Set(shore1.puzzles.map((p) => p.id));
    const completeSvg = renderShoreWindowSvg(shore1, allShore1Solved, GLASS_THEMES.jade, vi);
    expect(completeSvg).toContain('is-shore-complete');

    const lockedHtml = renderShoresGridHtml(
      CAMPAIGN_SHORES,
      ['shore-1-1'],
      'vi',
      vi,
      GLASS_THEMES.jade,
      '1-20',
      { 'shore-1-1': 3 }
    );
    expect(lockedHtml).toContain('shore-card is-locked" data-shore-id="2"');
    expect(lockedHtml).toContain('3/45 Sao');
    for (const f of ['1-20', '21-40', '41-60', '61-80', 'open_incomplete']) {
      expect(lockedHtml).toContain(`data-shore-filter="${f}"`);
    }

    const cluster4 = renderShoresGridHtml(CAMPAIGN_SHORES, [], 'vi', vi, GLASS_THEMES.jade, '61-80');
    expect(cluster4).toContain('data-shore-id="61"');
    expect(cluster4).toContain('data-shore-id="80"');
    expect(cluster4).not.toContain('data-shore-id="1"');

    const eightSolved = shore1.puzzles.slice(0, 8).map((p) => p.id);
    const unlockedHtml = renderShoresGridHtml(CAMPAIGN_SHORES, eightSolved, 'vi', vi, GLASS_THEMES.jade);
    expect(unlockedHtml).toContain('shore-card " data-shore-id="2"');

    const openIncompleteHtml = renderShoresGridHtml(
      CAMPAIGN_SHORES,
      eightSolved,
      'vi',
      vi,
      GLASS_THEMES.jade,
      'open_incomplete'
    );
    expect(openIncompleteHtml).toContain('data-shore-id="1"');
    expect(openIncompleteHtml).toContain('data-shore-id="2"');
    expect(openIncompleteHtml).not.toContain('data-shore-id="3"');

    // Legacy 6-shore completion unlocks Shore 7 while keeping Shore 8 locked
    const shores1To6Solved = CAMPAIGN_SHORES.slice(0, 6).flatMap((s) => s.puzzles.map((p) => p.id));
    const shore7Html = renderShoresGridHtml(CAMPAIGN_SHORES, shores1To6Solved, 'en', en, GLASS_THEMES.jade);
    expect(shore7Html).toContain('shore-card " data-shore-id="7"');
    expect(shore7Html).toContain('shore-card is-locked" data-shore-id="8"');
  });

  it('renders decomposed Home (80 Shores / Quick Play), Daily (3 Quests), Endless (Master & 9x9), and Settings (4 Trails & rare themes) with zero raw emojis', () => {
    const vi = getStrings('vi');
    const en = getStrings('en');
    const shore1 = CAMPAIGN_SHORES[0];
    const store = new SaveStore();

    const homeHtml = renderHomeHtml({
      strings: vi,
      theme: GLASS_THEMES.jade,
      lang: 'vi',
      totalSolved: 3,
      totalBoards: TOTAL_CAMPAIGN_BOARDS,
      shores: CAMPAIGN_SHORES,
      solvedIds: new Set(['shore-1-1']),
      resumeShore: shore1,
      resumePuzzle: shore1.puzzles[1],
      streak: 4,
      dailyDone: false,
      hintBalance: 7,
      quickPlaySolvedCount: 2
    });
    expect(homeHtml).toContain('living-crest-svg');
    expect(homeHtml).toContain('data-crest="octagonal-prism"');
    expect(homeHtml).toContain('hero-action-card');
    expect(homeHtml).toContain('home-hint-pill');
    expect(homeHtml).toContain('data-open-help="1"');
    expect(homeHtml).toContain('data-nav="expedition"');
    expect(homeHtml).toContain('data-nav="quick_play"');
    expect(homeHtml).not.toContain('data-nav="workshop"');
    expect(homeHtml).toContain('data-nav="gallery"');
    expect(homeHtml.match(/class="seg-track"/g)?.length).toBe(80);
    expect(homeHtml).not.toMatch(EMOJI_PATTERN);

    const today = '2026-12-16';
    const dailyQuests = getDailyQuestsForDate(today);
    const dailyHtml = renderDailyHtml({
      strings: vi,
      theme: GLASS_THEMES.jade,
      today,
      streak: 4,
      completedDates: ['2026-12-15', '2026-12-16'],
      lang: 'vi',
      quests: dailyQuests,
      questState: { date: today, progress: { [dailyQuests[0].id]: 1 }, claimedIds: [] }
    });
    expect(dailyHtml).toContain('aria-current="date"');
    expect(dailyHtml.match(/data-daily-quest="/g)?.length).toBe(3);
    expect(dailyHtml).not.toMatch(EMOJI_PATTERN);

    const endlessHtml = renderEndlessHtml({
      strings: vi,
      solvedCount: 2,
      selectedRule: 'one_shape',
      selectedDiff: 'master',
      selectedSize: '9x9',
      selectedWalls: 'on'
    });
    expect(endlessHtml).toContain('aria-pressed="true"');
    expect(endlessHtml).toContain('data-diff="master"');
    for (const sz of ['auto', '4x4', '5x5', '6x6', '7x7', '8x8', '9x9']) {
      expect(endlessHtml).toContain(`data-size="${sz}"`);
    }
    for (const wallOpt of ['auto', 'on', 'off']) {
      expect(endlessHtml).toContain(`data-walls="${wallOpt}"`);
    }
    expect(endlessHtml).toMatch(/<button[^>]*data-diff="master"[^>]*aria-pressed="true"/);
    expect(endlessHtml).toMatch(/<button[^>]*data-size="9x9"[^>]*aria-pressed="true"/);
    expect(endlessHtml).toMatch(/<button[^>]*data-walls="on"[^>]*aria-pressed="true"/);
    expect(endlessHtml).not.toMatch(EMOJI_PATTERN);

    const settingsHtml = renderSettingsHtml(
      store.getSettings(),
      vi,
      true,
      new Set(['jade', 'amber', 'sapphire', 'prism']),
      new Set(['mirror'])
    );
    expect(settingsHtml).toContain('role="switch"');
    expect(settingsHtml).toContain('role="dialog"');
    expect(settingsHtml).toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="ruby"[^>]*data-locked-theme="1"/);
    expect(settingsHtml).toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="aurora"[^>]*data-locked-theme="1"/);
    expect(settingsHtml).not.toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="jade"/);
    expect(settingsHtml).not.toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="amber"/);
    expect(settingsHtml).not.toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="sapphire"/);
    expect(settingsHtml).not.toMatch(/class="theme-chip[^"]*is-locked"[^>]*data-theme="prism"/);
    expect(settingsHtml).toContain('data-trail="mirror"');
    expect(settingsHtml).toMatch(/class="trail-chip[^"]*is-locked"[^>]*data-trail="stardust"/);
    expect(settingsHtml).toMatch(/class="trail-chip[^"]*is-locked"[^>]*data-trail="emerald"/);
    expect(settingsHtml).toMatch(/class="trail-chip[^"]*is-locked"[^>]*data-trail="prism"/);
    expect(settingsHtml).not.toMatch(EMOJI_PATTERN);

    // Verify zero raw emojis in every bilingual string (static values & representative function calls)
    for (const dict of [vi, en]) {
      for (const val of Object.values(dict)) {
        if (typeof val === 'string') {
          expect(val).not.toMatch(EMOJI_PATTERN);
        } else if (Array.isArray(val)) {
          for (const item of val) {
            expect(item).not.toMatch(EMOJI_PATTERN);
          }
        }
      }
      expect(dict.unlockedNeed(4, 8)).not.toMatch(EMOJI_PATTERN);
      expect(dict.panesLit(10, 180)).not.toMatch(EMOJI_PATTERN);
      expect(dict.shoreLockedHint('Dawn', 8)).not.toMatch(EMOJI_PATTERN);
      expect(dict.ruleShapeFixed('L4')).not.toMatch(EMOJI_PATTERN);
      expect(dict.ruleStar(4, true)).not.toMatch(EMOJI_PATTERN);
      expect(dict.ruleSunMoon(4, false)).not.toMatch(EMOJI_PATTERN);
      expect(dict.draftCellsCount(5)).not.toMatch(EMOJI_PATTERN);
      expect(dict.endlessSolvedStat(7)).not.toMatch(EMOJI_PATTERN);
      expect(dict.paneAriaLabel(1, true)).not.toMatch(EMOJI_PATTERN);
      expect(dict.shoreStarsCount(12, 45)).not.toMatch(EMOJI_PATTERN);
      expect(dict.starsEarnedLabel(3)).not.toMatch(EMOJI_PATTERN);
      expect(dict.starChestProgress(10, 25)).not.toMatch(EMOJI_PATTERN);
      expect(dict.starChestClaimedToast(25, 3)).not.toMatch(EMOJI_PATTERN);
      expect(dict.dailyQuestReward(2)).not.toMatch(EMOJI_PATTERN);
      expect(dict.dailyQuestClaimedToast('Test', 2)).not.toMatch(EMOJI_PATTERN);
      expect(dict.trailLockedHint(15)).not.toMatch(EMOJI_PATTERN);
      expect(dict.trailEquippedToast('Stardust')).not.toMatch(EMOJI_PATTERN);
    }
  });

  it('enforces concentric CSS radius tokens, reduced-motion/transparency media rules, and backdrop-filter budget in src/styles.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

    const requiredConcentricTokens = [
      '--radius-shell',
      '--radius-grid-outer',
      '--radius-hero',
      '--radius-strip',
      '--radius-streak',
      '--radius-cal-card',
      '--radius-block',
      '--radius-shore-card',
      '--radius-setting-row',
      '--radius-rule-card',
      '--radius-segmented',
      '--radius-modal'
    ];
    for (const token of requiredConcentricTokens) {
      expect(css, `Concentric token ${token}`).toMatch(new RegExp(`${token}\\s*:\\s*calc\\(`));
    }

    const rules = collectLeafCssRules(css);

    // .win-primary-btn radius override inside win/modal cards
    expect(
      rules.some(
        (r) =>
          r.selector.includes('.win-primary-btn') &&
          /border-radius\s*:\s*var\(--radius-modal-btn\)/.test(r.body)
      )
    ).toBe(true);

    // Accessibility media queries
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
    expect(css).toMatch(/@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)/);

    // backdrop-filter budget: ONLY allowed on .top-bar, .win-overlay, .modal-backdrop (never on cards or .dock-btn)
    const activeBackdropRules = rules.filter((r) => {
      const matches = [...r.body.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;]+)/gi)];
      return matches.some((m) => m[1].trim().toLowerCase() !== 'none');
    });

    expect(activeBackdropRules.length).toBeGreaterThan(0);
    const allowedSelectors = ['.top-bar', '.win-overlay', '.modal-backdrop'];
    const forbiddenSelectors = ['.win-card', '.modal-card', '.shore-card', '.dock-btn', '.edit-toolbar', '.guide-card'];

    for (const rule of activeBackdropRules) {
      const parts = rule.selector.split(',').map((s) => s.trim());
      for (const sel of parts) {
        expect(
          allowedSelectors.some((allowed) => sel === allowed || sel.endsWith(` ${allowed}`)),
          `Unexpected backdrop-filter on selector "${sel}"`
        ).toBe(true);
        for (const forbidden of forbiddenSelectors) {
          expect(sel).not.toContain(forbidden);
        }
      }
    }

    // 44x44px minimum touch target checks & transform/opacity-only keyframes
    for (const sel of ['.icon-circle-btn', '.edit-tool-btn', '.tut-skip-btn', '.guide-tab-btn']) {
      const matched = rules.filter((r) => r.selector.split(',').some((p) => p.trim() === sel));
      expect(matched.length, `Missing CSS rule for ${sel}`).toBeGreaterThan(0);
      const combined = matched.map((m) => m.body).join('\n');
      expect(combined).toMatch(/min-height\s*:\s*(4[4-9]|[5-9]\d)px/);
    }

    const keyframeBlocks = [...css.matchAll(/@keyframes\s+[a-zA-Z0-9_-]+\s*\{([\s\S]*?\})\s*\}/g)];
    expect(keyframeBlocks.length).toBeGreaterThan(0);
    for (const m of keyframeBlocks) {
      expect(m[1]).not.toMatch(/\b(width|height|top|left|right|bottom|filter)\s*:/i);
    }

    // R1 CSS anti-overflow & WCAG 2.2 AA
    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('<title>Xếp Gương — Mirror Mosaic</title>');
    expect(indexHtml).toContain('./favicon.svg');
    expect(indexHtml).not.toContain('maximum-scale=1.0');
    expect(indexHtml).not.toContain('user-scalable=no');

    // .setting-row separated from .setting-block
    expect(css).not.toMatch(/\.setting-row\s*,\s*\.setting-block\s*\{[^}]*min-height\s*:\s*52px/);
    const settingRowRule = rules.find((r) => r.selector === '.setting-row');
    expect(settingRowRule?.body).toMatch(/min-height\s*:\s*54px/);
    const settingBlockRule = rules.find((r) => r.selector === '.setting-block');
    expect(settingBlockRule?.body).toMatch(/height\s*:\s*auto/);
    expect(settingBlockRule?.body).toMatch(/min-height\s*:\s*unset/);
    expect(settingBlockRule?.body).toMatch(/overflow\s*:\s*visible/);

    // Scroll anti-collapse & Home safe scroll
    const scrollAreaRule = rules.find((r) => r.selector === '.scroll-area');
    expect(scrollAreaRule?.body).toMatch(/min-height\s*:\s*0/);
    expect(scrollAreaRule?.body).toMatch(/overflow-x\s*:\s*hidden/);
    const scrollChildRule = rules.find((r) => r.selector === '.scroll-area > *');
    expect(scrollChildRule?.body).toMatch(/flex-shrink\s*:\s*0/);

    const screenHomeRule = rules.find((r) => r.selector === '.screen-home');
    expect(screenHomeRule?.body).toMatch(/justify-content\s*:\s*flex-start/);
    expect(screenHomeRule?.body).toMatch(/overflow-y\s*:\s*auto/);
    expect(screenHomeRule?.body).toMatch(/overflow-x\s*:\s*hidden/);
    const homeChildRule = rules.find((r) => r.selector === '.screen-home > *');
    expect(homeChildRule?.body).toMatch(/flex-shrink\s*:\s*0/);

    for (const wrapSel of [
      '.setting-label',
      '.strip-body',
      '.shore-card-body',
      '.hero-action-meta',
      '.home-topbar-pills'
    ]) {
      const wrapRule = rules.find((r) => r.selector === wrapSel);
      expect(wrapRule?.body, `min-width: 0 on ${wrapSel}`).toMatch(/min-width\s*:\s*0/);
    }

    // Small-viewport compact media query for 360x640 / 360x740 up to 430px+
    expect(css).toMatch(/@media\s*\(\s*max-width\s*:\s*380px\s*\)\s*,\s*\(\s*max-height\s*:\s*700px\s*\)/);

    // touch-action: none ONLY on .glass-grid-wrap
    const touchNoneRules = rules.filter((r) => /touch-action\s*:\s*none\b/i.test(r.body));
    expect(touchNoneRules).toHaveLength(1);
    expect(touchNoneRules[0].selector.trim()).toBe('.glass-grid-wrap');

    // R2: Complete removal of Workshop (files, CSS rules, strings)
    expect(existsSync(resolve(process.cwd(), 'src/ui/workshopView.ts'))).toBe(false);
    expect(existsSync(resolve(process.cwd(), 'src/core/shareCode.ts'))).toBe(false);
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/workshop/i);
    const stringsSrc = readFileSync(resolve(process.cwd(), 'src/i18n/strings.ts'), 'utf8');
    expect(stringsSrc).not.toMatch(/workshop/i);
    expect(stringsSrc).not.toMatch(EMOJI_PATTERN);

    // R3: Upgrade continuity IDs, rebrand metadata, Octagonal Prism logo & 26 Android PNGs
    const saveStoreSrc = readFileSync(resolve(process.cwd(), 'src/storage/saveStore.ts'), 'utf8');
    expect(saveStoreSrc).toContain("STORAGE_KEY = 'dao_kinh_mau_save_v1'");
    const pkgJson = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
      name: string;
    };
    expect(pkgJson.name).toBe('xep-guong');
    const capJson = JSON.parse(readFileSync(resolve(process.cwd(), 'capacitor.config.json'), 'utf8')) as {
      appId: string;
      appName: string;
    };
    expect(capJson.appId).toBe('com.daokinhmau.puzzle');
    expect(capJson.appName).toBe('Xếp Gương');
    const gradleSrc = readFileSync(resolve(process.cwd(), 'android/app/build.gradle'), 'utf8');
    expect(gradleSrc).toContain('applicationId "com.daokinhmau.puzzle"');
    expect(gradleSrc).toContain('versionCode 2');
    const androidStrings = readFileSync(
      resolve(process.cwd(), 'android/app/src/main/res/values/strings.xml'),
      'utf8'
    );
    expect(androidStrings).toContain('<string name="app_name">Xếp Gương</string>');
    expect(androidStrings).toContain('<string name="package_name">com.daokinhmau.puzzle</string>');

    const faviconSvg = readFileSync(resolve(process.cwd(), 'public/favicon.svg'), 'utf8');
    expect(faviconSvg).toContain('<svg');
    expect(faviconSvg).toContain('<polygon');
    const crestSvg = renderLivingCrestSvg(0, 1200, GLASS_THEMES.jade);
    expect(crestSvg).toContain('data-crest="octagonal-prism"');
    expect(crestSvg.match(/class="crest-facet"/g)?.length).toBe(8);

    for (const xmlRel of [
      'android/app/src/main/res/drawable/ic_launcher_background.xml',
      'android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml',
      'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
      'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'
    ]) {
      expect(existsSync(resolve(process.cwd(), xmlRel)), `Missing ${xmlRel}`).toBe(true);
    }

    const expectedAndroidPngs: Array<[string, number, number]> = [
      ['mipmap-mdpi/ic_launcher.png', 48, 48],
      ['mipmap-mdpi/ic_launcher_round.png', 48, 48],
      ['mipmap-mdpi/ic_launcher_foreground.png', 108, 108],
      ['mipmap-hdpi/ic_launcher.png', 72, 72],
      ['mipmap-hdpi/ic_launcher_round.png', 72, 72],
      ['mipmap-hdpi/ic_launcher_foreground.png', 162, 162],
      ['mipmap-xhdpi/ic_launcher.png', 96, 96],
      ['mipmap-xhdpi/ic_launcher_round.png', 96, 96],
      ['mipmap-xhdpi/ic_launcher_foreground.png', 216, 216],
      ['mipmap-xxhdpi/ic_launcher.png', 144, 144],
      ['mipmap-xxhdpi/ic_launcher_round.png', 144, 144],
      ['mipmap-xxhdpi/ic_launcher_foreground.png', 324, 324],
      ['mipmap-xxxhdpi/ic_launcher.png', 192, 192],
      ['mipmap-xxxhdpi/ic_launcher_round.png', 192, 192],
      ['mipmap-xxxhdpi/ic_launcher_foreground.png', 432, 432],
      ['drawable/splash.png', 480, 320],
      ['drawable-port-mdpi/splash.png', 320, 480],
      ['drawable-port-hdpi/splash.png', 480, 800],
      ['drawable-port-xhdpi/splash.png', 720, 1280],
      ['drawable-port-xxhdpi/splash.png', 960, 1600],
      ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
      ['drawable-land-mdpi/splash.png', 480, 320],
      ['drawable-land-hdpi/splash.png', 800, 480],
      ['drawable-land-xhdpi/splash.png', 1280, 720],
      ['drawable-land-xxhdpi/splash.png', 1600, 960],
      ['drawable-land-xxxhdpi/splash.png', 1920, 1280]
    ];
    for (const [rel, w, h] of expectedAndroidPngs) {
      const buf = readFileSync(resolve(process.cwd(), 'android/app/src/main/res', rel));
      expect([...buf.subarray(0, 8)], `PNG header for ${rel}`).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(buf.readUInt32BE(16), `PNG width for ${rel}`).toBe(w);
      expect(buf.readUInt32BE(20), `PNG height for ${rel}`).toBe(h);
    }

    // Zero raw emoji across src/core/* and src/ui/*
    const sourceDirs = [
      'src/core/achievements.ts',
      'src/core/dailyQuests.ts',
      'src/core/hintReason.ts',
      'src/core/quickPlay.ts',
      'src/core/stars.ts',
      'src/core/trails.ts',
      'src/ui/app.ts',
      'src/ui/boardView.ts',
      'src/ui/dailyView.ts',
      'src/ui/endlessView.ts',
      'src/ui/expeditionView.ts',
      'src/ui/galleryView.ts',
      'src/ui/guideModal.ts',
      'src/ui/homeView.ts',
      'src/ui/icons.ts',
      'src/ui/settingsView.ts',
      'src/ui/shoreView.ts',
      'src/ui/themes.ts',
      'src/ui/tutorialOverlay.ts'
    ];
    for (const rel of sourceDirs) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src, `Raw emoji in ${rel}`).not.toMatch(EMOJI_PATTERN);
    }
  });
});

class MockStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

class HtmlMockEl {
  tagName: string;
  children: HtmlMockEl[] = [];
  parent: HtmlMockEl | null = null;
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  classSet = new Set<string>();
  listeners = new Map<string, Array<(e: unknown) => void>>();
  style = {
    props: new Map<string, string>(),
    setProperty: (k: string, v: string) => this.style.props.set(k, v)
  };
  hidden = false;
  disabled = false;
  checked = false;
  textContent = '';
  videoWidth = 0;
  private _innerHTML = '';

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  get classList() {
    const self = this;
    return {
      add(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.add(t));
      },
      remove(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.delete(t));
      },
      toggle(token: string, force?: boolean) {
        if (force === undefined) {
          if (self.classSet.has(token)) {
            self.classSet.delete(token);
            return false;
          }
          self.classSet.add(token);
          return true;
        }
        if (force) self.classSet.add(token);
        else self.classSet.delete(token);
        return force;
      },
      contains(token: string) {
        return self.classSet.has(token);
      }
    };
  }

  set className(val: string) {
    this.classSet = new Set(val.split(/\s+/).filter(Boolean));
    this.attrs.set('class', val);
  }
  get className() {
    return [...this.classSet].join(' ');
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
    if (k === 'hidden') this.hidden = true;
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = String(v);
    }
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
    if (k === 'hidden') this.hidden = false;
  }
  appendChild(child: HtmlMockEl) {
    child.parent = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }
  click() {
    for (const fn of this.listeners.get('click') ?? []) {
      fn({ target: this, currentTarget: this, preventDefault: () => {}, stopPropagation: () => {} });
    }
  }
  dispatchEvent(type: string, e: unknown) {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(e);
    }
  }
  focus() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 300, height: 300, right: 300, bottom: 300 };
  }
  get offsetWidth() {
    return 300;
  }
  load() {}
  play() {
    return Promise.resolve();
  }
  pause() {}

  set innerHTML(html: string) {
    this._innerHTML = html;
    this.children = [];
    const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'source', 'path', 'circle', 'rect', 'line', 'polygon', 'stop']);
    const stack: HtmlMockEl[] = [this];
    const re = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const full = m[0];
      const tag = m[1].toLowerCase();
      const rawAttrs = m[2] ?? '';
      if (full.startsWith('</')) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const el = new HtmlMockEl(tag);
      const attrRe = /([a-zA-Z0-9:-]+)(?:\s*=\s*"([^"]*)")?/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(rawAttrs)) !== null) {
        const key = am[1];
        if (key === '/') continue;
        el.setAttribute(key, am[2] ?? '');
      }
      stack[stack.length - 1].appendChild(el);
      const selfClosing = rawAttrs.trimEnd().endsWith('/') || voidTags.has(tag);
      if (!selfClosing) {
        stack.push(el);
      }
    }
  }
  get innerHTML() {
    return this._innerHTML;
  }

  private matchesSelector(sel: string): boolean {
    const s = sel.trim();
    const attrMatches = [...s.matchAll(/\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]/g)];
    const base = s.replace(/\[[^\]]+\]/g, '');
    if (base.length > 0 && !base.includes(' ')) {
      const [tagPart, ...clsParts] = base.split('.');
      if (tagPart && this.tagName !== tagPart.toLowerCase()) return false;
      for (const cls of clsParts) {
        if (cls && !this.classSet.has(cls)) return false;
      }
    }
    for (const am of attrMatches) {
      const key = am[1];
      const val = am[2];
      if (!this.attrs.has(key)) return false;
      if (val !== undefined && this.attrs.get(key) !== val) return false;
    }
    return s.length > 0;
  }

  querySelectorAll(sel: string): HtmlMockEl[] {
    const out: HtmlMockEl[] = [];
    const walk = (node: HtmlMockEl) => {
      for (const c of node.children) {
        if (c.matchesSelector(sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel: string): HtmlMockEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

describe('R1, R3 & R4: Hint Economy, Corruption Recovery, 4 WebM Assets & 7-Screen App Help/Tutorial', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;
  const origStorage = (globalThis as { localStorage?: unknown }).localStorage;

  afterEach(() => {
    vi.useRealTimers();
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = origStorage;
  });

  it('verifies Hint Economy (+5 stackable daily, +1 first-solve only, 0-guard), getValidDraft cleanup, and corrupted localStorage recovery', () => {
    const storage = new MockStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;

    // 1. Fresh install starts with hintBalance = 5
    const store = new SaveStore(undefined, '2026-12-16');
    expect(store.getHintBalance()).toBe(5);
    expect(store.getState().lastDailyHintDate).toBe('2026-12-16');

    // Same day or earlier date does NOT grant extra hints
    expect(store.checkAndGrantDailyHints('2026-12-16')).toBe(0);
    expect(store.checkAndGrantDailyHints('2026-12-15')).toBe(0);
    expect(store.getHintBalance()).toBe(5);

    // New day grants +5 stackable hints
    expect(store.checkAndGrantDailyHints('2026-12-17')).toBe(5);
    expect(store.getHintBalance()).toBe(10);
    expect(store.checkAndGrantDailyHints('2026-12-18')).toBe(5);
    expect(store.getHintBalance()).toBe(15);

    // First-solve rewards +1 for campaign, daily, endless; replays do NOT double-count
    expect(store.markSolved('shore-1-1', 12)).toBe(true);
    expect(store.getHintBalance()).toBe(16);
    expect(store.markSolved('shore-1-1', 10)).toBe(false);
    expect(store.getHintBalance()).toBe(16);

    expect(store.markDailyCompleted('2026-12-18')).toBe(true);
    expect(store.getHintBalance()).toBe(17);
    expect(store.markDailyCompleted('2026-12-18')).toBe(false);
    expect(store.getHintBalance()).toBe(17);

    expect(store.markEndlessSolved('endless-seed-1').hintGranted).toBe(true);
    expect(store.getHintBalance()).toBe(18);
    expect(store.markEndlessSolved('endless-seed-1').hintGranted).toBe(false);
    expect(store.getHintBalance()).toBe(18);

    // Legacy 16-Shore IDs & consumeHint 0-guard
    store.markSolved('shore-16-15', 99);
    expect(store.isSolved('shore-16-15')).toBe(true);
    expect(store.getHintBalance()).toBe(19);
    for (let i = 0; i < 19; i++) {
      expect(store.consumeHint()).toBe(true);
    }
    expect(store.getHintBalance()).toBe(0);
    expect(store.consumeHint()).toBe(false);
    expect(store.getHintBalance()).toBe(0);

    // 2. getValidDraft drops out-of-bounds or overlapping drafts
    store.saveDraft('shore-1-2', [
      { id: 'p1', colorIndex: 0, locked: true, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }] }
    ]);
    expect(store.getValidDraft({ id: 'shore-1-2', rows: 4, cols: 4 })).toHaveLength(1);
    expect(store.getValidDraft({ id: 'shore-1-2', rows: 4, cols: 4 })[0].locked).toBe(true);
    // Resize smaller -> auto-cleans invalid out-of-bounds draft
    expect(store.getValidDraft({ id: 'shore-1-2', rows: 4, cols: 1 })).toEqual([]);
    expect(store.getDraft('shore-1-2')).toEqual([]);

    // 3. Corrupted localStorage payloads recover cleanly
    storage.setItem('dao_kinh_mau_save_v1', '{not valid json');
    const recoveredInvalidJson = new SaveStore(undefined, '2026-12-16');
    expect(recoveredInvalidJson.getHintBalance()).toBe(5);
    expect(recoveredInvalidJson.getSettings().lang).toBe('vi');

    storage.setItem(
      'dao_kinh_mau_save_v1',
      JSON.stringify({
        solvedIds: ['shore-1-1', 123, ''],
        bestTimesSec: { 'shore-1-1': -5, 'shore-1-2': 25 },
        hintBalance: -99,
        lastDailyHintDate: 'bad-date',
        settings: { lang: 'fr', theme: 'neon', sfx: 'yes' }
      })
    );
    const recoveredBadFields = new SaveStore(undefined, '2026-12-16');
    expect(recoveredBadFields.getState().solvedIds).toEqual(['shore-1-1']);
    expect(recoveredBadFields.getState().bestTimesSec).toEqual({ 'shore-1-2': 25 });
    expect(recoveredBadFields.getHintBalance()).toBe(5);
    expect(recoveredBadFields.getState().lastDailyHintDate).toBe('2026-12-16');
    expect(recoveredBadFields.getSettings().lang).toBe('vi');
    expect(recoveredBadFields.getSettings().theme).toBe('jade');
    expect(recoveredBadFields.getSettings().sfx).toBe(true);
  });

  it('verifies all 4 real 60fps .webm videos exist in public/videos/ with valid EBML header', () => {
    const expectedFiles = [
      'gesture-rect.webm',
      'gesture-freeform.webm',
      'gesture-edit-lock.webm',
      'gesture-rules.webm'
    ];
    for (const file of expectedFiles) {
      const fullPath = resolve(process.cwd(), 'public/videos', file);
      const stat = statSync(fullPath);
      expect(stat.size, `${file} must be non-empty`).toBeGreaterThan(10000);
      const buf = readFileSync(fullPath);
      expect([...buf.subarray(0, 4)], `${file} EBML header`).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    }
  });

  it('auto-opens 3-step Tutorial on fresh install with sandbox isolation, renders ? on all 7 screens, and opens rule-matched GestureGuideModal', () => {
    const storage = new MockStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;
    (globalThis as { document?: unknown }).document = {
      hidden: false,
      createElement: (tag: string) => new HtmlMockEl(tag),
      createElementNS: (_ns: string, tag: string) => new HtmlMockEl(tag),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      setInterval: (cb: () => void, ms: number) => setInterval(cb, ms),
      clearInterval: (id: number) => clearInterval(id)
    };

    const root = new HtmlMockEl('div');
    const store = new SaveStore();
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // 1. Fresh install auto-opens InteractiveTutorialOverlay with Skip button
    const tutModal = root.querySelector('[data-tutorial-modal="1"]');
    expect(tutModal).not.toBeNull();
    expect(tutModal!.querySelector('[data-skip-tutorial="1"]')).not.toBeNull();

    // Complete/Skip tutorial -> marks tutorialSeen without modifying hintBalance (remains 5)
    tutModal!.querySelector('[data-skip-tutorial="1"]')!.click();
    expect(store.getState().tutorialSeen).toBe(true);
    expect(store.getHintBalance()).toBe(5);
    expect(root.querySelector('[data-tutorial-modal="1"]')).toBeNull();

    const assertHelpBtnPresent = (label: string) => {
      const btn = root.querySelector('[data-open-help="1"]');
      expect(btn, `Missing ? button on ${label}`).not.toBeNull();
      expect(btn!.getAttribute('aria-label')).toBeTruthy();
      return btn!;
    };

    // Screen 1: Home
    assertHelpBtnPresent('Home').click();
    const guideModal = root.querySelector('[data-guide-modal="1"]');
    expect(guideModal).not.toBeNull();
    const videoEl = guideModal!.querySelector('video.guide-video');
    expect(videoEl).not.toBeNull();
    expect(videoEl!.getAttribute('src')).toBe('./videos/gesture-rect.webm');
    expect(videoEl!.getAttribute('autoplay')).not.toBeNull();
    expect(videoEl!.getAttribute('loop')).not.toBeNull();
    expect(videoEl!.getAttribute('muted')).not.toBeNull();
    expect(videoEl!.getAttribute('playsinline')).not.toBeNull();
    expect(guideModal!.querySelector('canvas.guide-fallback-canvas')).not.toBeNull();

    // Switching tab updates video src; launching tutorial destroys guideModal first (single backdrop)
    guideModal!.querySelector('[data-guide-tab="edit-lock"]')!.click();
    expect(videoEl!.getAttribute('src')).toBe('./videos/gesture-edit-lock.webm');
    guideModal!.querySelector('[data-open-interactive-tutorial="1"]')!.click();
    expect(root.querySelectorAll('.modal-backdrop')).toHaveLength(1);
    expect(root.querySelector('[data-guide-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-tutorial-modal="1"]')).not.toBeNull();
    root.querySelector('[data-skip-tutorial="1"]')!.click();

    // Screen 2: Shores
    root.querySelector('[data-nav="shores"]')!.click();
    assertHelpBtnPresent('Shores');

    // Screen 3: Shore Detail
    root.querySelector('[data-shore-id="1"]')!.click();
    assertHelpBtnPresent('Shore Detail');

    // Screen 7 (via Shore Detail): Play — verify ? opens rule-matched tab
    const firstArchPane = root.querySelector('.arch-pane')!;
    const expectedTab = getGuideTabForPuzzle(CAMPAIGN_SHORES[0].puzzles[0]);
    firstArchPane.click();
    assertHelpBtnPresent('Play').click();
    const playGuide = root.querySelector('[data-guide-modal="1"]')!;
    expect(playGuide.querySelector('video.guide-video')!.getAttribute('src')).toBe(
      `./videos/gesture-${expectedTab}.webm`
    );
    playGuide.querySelector('[data-guide-close="1"]')!.click();

    // Navigate back to Home -> Daily -> Home -> Endless -> Home -> Settings
    root.querySelector('[data-back-play="1"]')!.click();
    root.querySelector('[data-back="shores"]')!.click();
    root.querySelector('[data-back="home"]')!.click();

    // Screen 4: Daily
    root.querySelector('[data-nav="daily"]')!.click();
    assertHelpBtnPresent('Daily');
    root.querySelector('[data-back="home"]')!.click();

    // Screen 5: Endless
    root.querySelector('[data-nav="endless"]')!.click();
    assertHelpBtnPresent('Endless');
    expect(root.querySelector('[data-diff="master"]')).not.toBeNull();
    expect(root.querySelector('[data-size="9x9"]')).not.toBeNull();
    root.querySelector('[data-back="home"]')!.click();

    // Screen 6: Settings (4 Trail Effects)
    root.querySelector('[data-nav="settings"]')!.click();
    assertHelpBtnPresent('Settings');
    expect(root.querySelectorAll('[data-trail]')).toHaveLength(4);
    root.querySelector('[data-back="home"]')!.click();

    // Screen 7: Gallery (Achievements, Windows & Personal Records tab)
    root.querySelector('[data-nav="gallery"]')!.click();
    expect(root.querySelector('[data-gallery-tab="records"]')).not.toBeNull();
    root.querySelector('[data-gallery-tab="records"]')!.click();
    expect(root.querySelectorAll('[data-gallery-equip-trail]')).toHaveLength(1); // mirror unlocked
    root.querySelector('[data-back="home"]')!.click();

    // Screen 8: Quick Play (unbounded gen-quick-* does NOT record persistent puzzleStars)
    root.querySelector('[data-nav="quick_play"]')!.click();
    expect(root.querySelector('.screen-play')).not.toBeNull();

    app.destroy();
  });

  it('migrates legacy customPuzzles & glassblower cleanly, enforces bounded puzzleStars/25-star chests & star_collector in SaveStore', () => {
    const storage = new MockStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;

    storage.setItem(
      'dao_kinh_mau_save_v1',
      JSON.stringify({
        solvedIds: ['shore-1-1'],
        unlockedAchievements: ['first_light', 'glassblower'],
        customPuzzles: [{ id: 'old-ws', rows: 4, cols: 4 }],
        hintBalance: 6
      })
    );

    const store = new SaveStore(undefined, '2026-12-16');
    expect('customPuzzles' in store.getState()).toBe(false);
    expect(store.getState().unlockedAchievements).toEqual(['first_light']);
    expect(ACHIEVEMENTS.some((a) => a.id === 'star_collector')).toBe(true);

    // Bounded campaign/daily stars & 25-star chest (+3 hints); endless/quick_play rejected
    expect(store.recordPuzzleStars('endless-1', 3).updated).toBe(false);
    expect(store.recordPuzzleStars('gen-quick-1', 3).updated).toBe(false);
    for (let i = 1; i <= 8; i++) {
      expect(store.recordPuzzleStars(`shore-1-${i}`, 3).hintsGranted).toBe(0);
    }
    const chestRes = store.recordPuzzleStars('shore-1-9', 3);
    expect(chestRes.totalStars).toBe(27);
    expect(chestRes.newlyClaimedChests).toEqual([25]);
    expect(chestRes.hintsGranted).toBe(3);
    expect(store.getHintBalance()).toBe(9);
  });

  it('Gate 2 regression: caps gen-*/endless-* hintRewardedIds at 1,000 while keeping campaign/daily IDs, localizes vi difficultyStarsAria, and guards Tutorial Step 2 against soft-lock', () => {
    const storage = new MockStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;

    // 1. Cap gen-* & endless-* hintRewardedIds at 1,000 while preserving campaign/daily
    const capStore = new SaveStore(undefined, '2026-12-16');
    expect(capStore.markSolved('shore-1-1', 15)).toBe(true);
    expect(capStore.markDailyCompleted('2026-12-16')).toBe(true);
    for (let i = 1; i <= 1050; i++) {
      expect(capStore.rewardHintForFirstSolve(`gen-num-${i}`)).toBe(true);
    }
    expect(capStore.getHintBalance()).toBe(5 + 2 + 1050);
    const rewarded = capStore.getState().hintRewardedIds;
    expect(rewarded).toContain('shore-1-1');
    expect(rewarded).toContain('daily-2026-12-16');
    const endlessKeys = rewarded.filter((id) => id.startsWith('endless-') || id.startsWith('gen-'));
    expect(endlessKeys).toHaveLength(1000);
    expect(endlessKeys[0]).toBe('gen-num-51');
    expect(endlessKeys[endlessKeys.length - 1]).toBe('gen-num-1050');

    // 2. Localized vi difficultyStarsAria across Shore Detail, Endless, and BoardView
    const viStrings = getStrings('vi');
    const shoreSvg = renderShoreWindowSvg(CAMPAIGN_SHORES[0], new Set(), GLASS_THEMES.jade, viStrings);
    expect(shoreSvg).toContain('Độ khó');
    expect(shoreSvg).toContain('sao');
    expect(shoreSvg).not.toContain('star difficulty');

    const endlessVi = renderEndlessHtml({
      strings: viStrings,
      solvedCount: 0,
      selectedRule: 'number_rect',
      selectedDiff: 'master'
    });
    expect(endlessVi).toContain('Độ khó 4 sao');
    expect(endlessVi).not.toContain('star difficulty');

    (globalThis as { document?: unknown }).document = {
      hidden: false,
      createElement: (tag: string) => new HtmlMockEl(tag),
      createElementNS: (_ns: string, tag: string) => new HtmlMockEl(tag),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      setInterval: (cb: () => void, ms: number) => setInterval(cb, ms),
      clearInterval: (id: number) => clearInterval(id)
    };

    const bvMount = new HtmlMockEl('div');
    const bv = new BoardView(
      bvMount as unknown as HTMLElement,
      new PuzzleSession(CAMPAIGN_SHORES[0].puzzles[0]),
      { ...DEFAULT_SETTINGS, lang: 'vi' },
      GLASS_THEMES.jade,
      viStrings,
      { onChange: () => {}, onSolved: () => {} }
    );
    const bvStars = bvMount.querySelector('.diff-stars');
    expect(bvStars?.getAttribute('aria-label')).toContain('Độ khó');
    expect(bvStars?.getAttribute('aria-label')).toContain('sao');
    expect(bvStars?.getAttribute('aria-label')).not.toContain('star difficulty');
    bv.destroy();

    // 3. Interactive Tutorial Step 2 soft-lock protection
    vi.useFakeTimers();
    const tutRoot = new HtmlMockEl('div');
    const tutStore = new SaveStore(undefined, '2026-12-16');
    const app = new GlassIsleApp(tutRoot as unknown as HTMLElement, tutStore);

    const tutModal = tutRoot.querySelector('[data-tutorial-modal="1"]')!;
    expect(tutModal).not.toBeNull();
    // Complete Step 1 via auto button -> advances to Step 2 after 650ms
    tutModal.querySelector('[data-tut-auto="1"]')!.click();
    vi.advanceTimersByTime(650);
    expect(tutModal.querySelector('.tut-step-pill')!.textContent).toBe(viStrings.tutorialStepLabel(2, 3));

    const tutGrid = tutModal.querySelector('.tut-grid')!;
    // Tap (0,0) to select tut-pane-1 [(0,0),(0,1)]
    tutGrid.dispatchEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 1 });
    tutGrid.dispatchEvent('pointerup', { clientX: 50, clientY: 50, pointerId: 1 });
    // Trim (0,1) -> leaves 1 cell [(0,0)]
    tutGrid.dispatchEvent('pointerdown', { clientX: 150, clientY: 50, pointerId: 1 });
    tutGrid.dispatchEvent('pointerup', { clientX: 150, clientY: 50, pointerId: 1 });
    // Attempt to trim last cell (0,0) -> must NOT delete tut-pane-1
    tutGrid.dispatchEvent('pointerdown', { clientX: 50, clientY: 50, pointerId: 1 });
    tutGrid.dispatchEvent('pointerup', { clientX: 50, clientY: 50, pointerId: 1 });
    expect(tutGrid.querySelectorAll('.pane-shape')).toHaveLength(1);

    // Clicking Lock advances cleanly to Step 3
    tutModal.querySelector('[data-tut-lock="1"]')!.click();
    vi.advanceTimersByTime(650);
    expect(tutModal.querySelector('.tut-step-pill')!.textContent).toBe(viStrings.tutorialStepLabel(3, 3));

    app.destroy();
  });
});
