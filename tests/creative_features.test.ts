import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENTS,
  VALID_ACHIEVEMENT_IDS,
  evaluateNewlyUnlockedAchievements,
  getUnlockedRareThemes,
  type AchievementStats
} from '../src/core/achievements';
import { getDailyQuestsForDate } from '../src/core/dailyQuests';
import { PuzzleSession } from '../src/core/session';
import type { Pane, PuzzleDef } from '../src/core/types';
import { CAMPAIGN_SHORES } from '../src/data/campaign';
import { getStrings } from '../src/i18n/strings';
import { DEFAULT_SETTINGS, SaveStore, type ExpeditionProgress } from '../src/storage/saveStore';
import { BoardView } from '../src/ui/boardView';
import { GlassIsleApp } from '../src/ui/app';
import { renderDailyHtml } from '../src/ui/dailyView';
import { renderExpeditionHtml } from '../src/ui/expeditionView';
import { GalleryView } from '../src/ui/galleryView';
import { GLASS_THEMES } from '../src/ui/themes';

const EMOJI_PATTERN = /[▶⛵☀️♾️⚙️❓🔥✨🔒🧱💡↩↪]|\p{Emoji_Presentation}/u;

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
  value = '';
  textContent = '';
  private _innerHTML = '';

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  get attributes(): Array<{ name: string; value: string }> {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  get classList() {
    const self = this;
    const syncAttr = () => {
      const joined = [...self.classSet].join(' ');
      if (joined) self.attrs.set('class', joined);
      else self.attrs.delete('class');
    };
    return {
      add(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.add(t));
        syncAttr();
      },
      remove(...tokens: string[]) {
        tokens.forEach((t) => self.classSet.delete(t));
        syncAttr();
      },
      toggle(token: string, force?: boolean) {
        let next: boolean;
        if (force === undefined) {
          if (self.classSet.has(token)) {
            self.classSet.delete(token);
            next = false;
          } else {
            self.classSet.add(token);
            next = true;
          }
        } else {
          if (force) self.classSet.add(token);
          else self.classSet.delete(token);
          next = force;
        }
        syncAttr();
        return next;
      },
      contains(token: string) {
        return self.classSet.has(token);
      }
    };
  }

  set className(val: string) {
    this.classSet = new Set(val.split(/\s+/).filter(Boolean));
    if (val) this.attrs.set('class', val);
    else this.attrs.delete('class');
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
    if (k === 'class') this.classSet.clear();
    if (k === 'hidden') this.hidden = false;
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      delete this.dataset[camel];
    }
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
  dispatchEvent(type: string, e: unknown = {}) {
    const evt =
      e && typeof e === 'object'
        ? { target: this, currentTarget: this, preventDefault: () => {}, stopPropagation: () => {}, ...e }
        : e;
    for (const fn of this.listeners.get(type) ?? []) {
      fn(evt);
    }
  }
  focus() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 };
  }
  get offsetWidth() {
    return 400;
  }

  set innerHTML(html: string) {
    this._innerHTML = html;
    this.children = [];
    const voidTags = new Set([
      'input',
      'br',
      'hr',
      'img',
      'meta',
      'link',
      'source',
      'path',
      'circle',
      'rect',
      'line',
      'polygon',
      'stop'
    ]);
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

describe('Achievements, Star Milestones, Daily Quests, Pencil Marks & Creative UI Views', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;
  const origStorage = (globalThis as { localStorage?: unknown }).localStorage;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = origStorage;
  });

  describe('Achievements, Rare Themes, Star Collector, Star Chests & Expedition Persistence', () => {
    it('defines 12 distinct achievements (star_collector replacing glassblower), unlocks ruby/aurora & 25-star chests without double-rewarding, and enforces resetProgress safety', () => {
      expect(ACHIEVEMENTS).toHaveLength(12);
      expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(12);
      expect(VALID_ACHIEVEMENT_IDS.has('glassblower')).toBe(false);
      expect(VALID_ACHIEVEMENT_IDS.has('star_collector')).toBe(true);

      const storage = new MockStorage();
      (globalThis as { localStorage?: unknown }).localStorage = storage;
      const store = new SaveStore(undefined, '2026-12-16');
      expect(store.getHintBalance()).toBe(5);
      expect(store.getUnlockedThemes()).toEqual(['jade', 'amber', 'sapphire', 'prism']);
      expect(store.getUnlockedTrails()).toEqual(['mirror']);

      const stats150: AchievementStats = {
        totalSolved: 150,
        dailyStreak: 0,
        multiShapeSolved: 0,
        masterSolved: 0,
        threeStarCount: 0,
        expeditionsCleared: 0,
        noHintSolved: 0
      };
      const unlocked150 = evaluateNewlyUnlockedAchievements(stats150, store.getState().unlockedAchievements);
      expect(unlocked150.map((a) => a.id)).toEqual([
        'first_light',
        'shore_explorer',
        'archipelago_pilgrim',
        'lighthouse_master'
      ]);

      let expectedHints = 5;
      for (const ach of unlocked150) {
        expect(store.unlockAchievement(ach.id, ach.hintReward, ach.unlockTheme)).toBe(true);
        expectedHints += ach.hintReward;
        // Double-reward guard
        expect(store.unlockAchievement(ach.id, ach.hintReward, ach.unlockTheme)).toBe(false);
      }
      expect(store.getHintBalance()).toBe(expectedHints);
      expect(store.getUnlockedThemes()).toContain('ruby');
      expect(store.isThemeUnlocked('ruby')).toBe(true);
      expect(store.isThemeUnlocked('aurora')).toBe(false);

      // Reach 300 solved -> unlocks grand_vitrail & aurora
      const stats300: AchievementStats = { ...stats150, totalSolved: 300 };
      const unlocked300 = evaluateNewlyUnlockedAchievements(stats300, store.getState().unlockedAchievements);
      expect(unlocked300.map((a) => a.id)).toEqual(['grand_vitrail']);
      expect(store.unlockAchievement('grand_vitrail', unlocked300[0].hintReward, unlocked300[0].unlockTheme)).toBe(true);
      expectedHints += unlocked300[0].hintReward;
      expect(store.getHintBalance()).toBe(expectedHints);
      expect(store.isThemeUnlocked('aurora')).toBe(true);
      expect(getUnlockedRareThemes(store.getState().unlockedAchievements)).toEqual(['ruby', 'aurora']);

      // Equip rare theme 'aurora'
      store.updateSettings({ theme: 'aurora' });
      expect(store.getSettings().theme).toBe('aurora');

      // Record 30 x 3★ boards -> unlocks 25/50/75 star chests (+9 hints) + star_collector (+3 hints) + trails
      for (let i = 1; i <= 15; i++) {
        const res1 = store.recordPuzzleStars(`shore-1-${i}`, 3);
        expectedHints += res1.hintsGranted;
        const res2 = store.recordPuzzleStars(`shore-2-${i}`, 3);
        expectedHints += res2.hintsGranted;
      }
      expect(store.getTotalStars()).toBe(90);
      expect(store.getThreeStarCount()).toBe(30);
      expect(store.getHintBalance()).toBe(expectedHints);
      expect(store.syncUnlockedTrails()).toEqual(['stardust', 'emerald', 'prism']);

      const unlockedStarAch = evaluateNewlyUnlockedAchievements(
        { ...stats300, threeStarCount: store.getThreeStarCount() },
        store.getState().unlockedAchievements
      );
      expect(unlockedStarAch.map((a) => a.id)).toEqual(['star_collector']);
      expect(store.unlockAchievement('star_collector', 3)).toBe(true);
      expectedHints += 3;
      expect(store.getHintBalance()).toBe(expectedHints);

      // Expedition set / get / complete round-trip
      const exp: ExpeditionProgress = {
        tier: 5,
        currentIndex: 2,
        seeds: [101, 202, 303, 404, 505],
        startedAt: '2026-12-16T10:00:00.000Z'
      };
      store.setExpeditionState(exp);
      expect(store.getExpeditionState()).toEqual(exp);
      const balanceBeforeExp = store.getHintBalance();
      expect(store.completeExpedition(4)).toBe(1);
      expect(store.getExpeditionState()).toBeNull();
      expect(store.getState().expeditionClears).toBe(1);
      expect(store.getHintBalance()).toBe(balanceBeforeExp + 4);

      // resetProgress restores base 4 themes & mirror trail safely
      store.updateSettings({ trailEffect: 'prism' });
      store.resetProgress('2026-12-16');
      expect(store.getUnlockedThemes()).toEqual(['jade', 'amber', 'sapphire', 'prism']);
      expect(store.getSettings().theme).toBe('jade');
      expect(store.getUnlockedTrails()).toEqual(['mirror']);
      expect(store.getSettings().trailEffect).toBe('mirror');
      expect(store.getTotalStars()).toBe(0);
      expect(store.getExpeditionState()).toBeNull();
      expect(store.getState().expeditionClears).toBe(0);
    });
  });

  describe('Pencil Marks (×) in PuzzleSession & BoardView', () => {
    it('supports toggleCellMark, setCellMark, clearCellMarks, blocks occupied cells, and auto-clears on place/expand', () => {
      const puzzle: PuzzleDef = {
        id: 'pencil-session',
        titleVi: 'Pencil',
        titleEn: 'Pencil',
        rows: 3,
        cols: 3,
        walls: [],
        clues: [{ r: 0, c: 0, kind: 'star' }],
        rule: { type: 'star' },
        solution: []
      };
      const session = new PuzzleSession(puzzle);

      expect(session.toggleCellMark({ r: 0, c: 0 })).toBe(true);
      expect(session.hasCellMark({ r: 0, c: 0 })).toBe(true);
      expect(session.setCellMark({ r: 1, c: 2 }, true)).toBe(true);
      expect(session.setCellMark({ r: 1, c: 2 }, true)).toBe(false);
      expect(session.getCellMarks()).toEqual([
        { r: 0, c: 0 },
        { r: 1, c: 2 }
      ]);

      // Toggle off
      expect(session.toggleCellMark({ r: 0, c: 0 })).toBe(false);
      expect(session.hasCellMark({ r: 0, c: 0 })).toBe(false);

      // Clear all marks
      expect(session.clearCellMarks()).toBe(true);
      expect(session.clearCellMarks()).toBe(false);
      expect(session.getCellMarks()).toEqual([]);

      // Mark (0,0) and (0,1), then place pane over (0,0)-(0,1) -> marks auto-cleared
      expect(session.setCellMark({ r: 0, c: 0 }, true)).toBe(true);
      expect(session.setCellMark({ r: 0, c: 1 }, true)).toBe(true);
      session.startStroke({ r: 0, c: 0 });
      session.extendStroke({ r: 0, c: 1 });
      const endRes = session.endStroke();
      expect(endRes.action).toBe('place');
      expect(session.hasCellMark({ r: 0, c: 0 })).toBe(false);
      expect(session.hasCellMark({ r: 0, c: 1 })).toBe(false);

      // Blocked on occupied cells
      expect(session.toggleCellMark({ r: 0, c: 0 })).toBe(false);
      expect(session.setCellMark({ r: 0, c: 1 }, true)).toBe(false);

      // Mark (1,1), select placed pane and expand over (1,1) -> mark auto-cleared
      expect(session.setCellMark({ r: 1, c: 1 }, true)).toBe(true);
      const paneId = session.getPanes()[0].id;
      expect(session.selectPane(paneId)).toBe(true);
      expect(session.startReshapeStroke({ r: 0, c: 1 })).toBe(true);
      session.extendReshapeStroke({ r: 1, c: 1 });
      const reshapeRes = session.endReshapeStroke();
      expect(reshapeRes.action).toBe('updated');
      expect(session.hasCellMark({ r: 1, c: 1 })).toBe(false);
    });

    it('toggles .is-active on [data-act="note"] and .has-note on tapped cells without placing panes in BoardView', () => {
      (globalThis as { document?: unknown }).document = {
        hidden: false,
        createElement: (tag: string) => new HtmlMockEl(tag),
        createElementNS: (_ns: string, tag: string) => new HtmlMockEl(tag)
      };
      (globalThis as { window?: unknown }).window = {
        addEventListener: () => {},
        removeEventListener: () => {},
        setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
        clearTimeout: (id: number) => clearTimeout(id)
      };

      const puzzle: PuzzleDef = {
        id: 'pencil-bv',
        titleVi: 'Pencil BV',
        titleEn: 'Pencil BV',
        rows: 4,
        cols: 4,
        walls: [],
        clues: [{ r: 0, c: 0, kind: 'number', value: 4 }],
        rule: { type: 'number_rect' },
        solution: []
      };

      const container = new HtmlMockEl('div');
      const session = new PuzzleSession(puzzle);
      const bv = new BoardView(
        container as unknown as HTMLElement,
        session,
        { ...DEFAULT_SETTINGS },
        GLASS_THEMES.jade,
        getStrings('vi'),
        { onChange: () => {}, onSolved: () => {} }
      );

      const noteBtn = container.querySelector('[data-act="note"]')!;
      expect(noteBtn).not.toBeNull();
      expect(noteBtn.classList.contains('is-active')).toBe(false);
      expect(noteBtn.getAttribute('aria-pressed')).toBe('false');

      // Activate note mode
      noteBtn.click();
      expect(bv.isNoteMode()).toBe(true);
      expect(noteBtn.classList.contains('is-active')).toBe(true);
      expect(noteBtn.getAttribute('aria-pressed')).toBe('true');

      const gridEl = container.querySelector('.glass-grid')!;
      const cells = container.querySelectorAll('.glass-cell');
      expect(cells).toHaveLength(16);

      // Tap cell (1,2) in 4x4 400x400 grid -> center (250, 150)
      const pt = (r: number, c: number) => ({
        clientX: c * 100 + 50,
        clientY: r * 100 + 50,
        pointerId: 1
      });
      gridEl.dispatchEvent('pointerdown', pt(1, 2));
      gridEl.dispatchEvent('pointerup', pt(1, 2));

      const cell12 = cells[1 * 4 + 2];
      expect(session.hasCellMark({ r: 1, c: 2 })).toBe(true);
      expect(cell12.classList.contains('has-note')).toBe(true);
      expect(session.getPanes()).toHaveLength(0);

      // Tap again -> removes .has-note without placing pane
      gridEl.dispatchEvent('pointerdown', pt(1, 2));
      gridEl.dispatchEvent('pointerup', pt(1, 2));
      expect(session.hasCellMark({ r: 1, c: 2 })).toBe(false);
      expect(cell12.classList.contains('has-note')).toBe(false);
      expect(session.getPanes()).toHaveLength(0);

      // Toggle note mode off
      noteBtn.click();
      expect(bv.isNoteMode()).toBe(false);
      expect(noteBtn.classList.contains('is-active')).toBe(false);

      bv.destroy();
    });
  });

  describe('Creative UI Views: GalleryView (Records & Trails), DailyQuests, QuickPlay & ExpeditionView', () => {
    it('renders GalleryView (Achievements, Windows & Records + Trail Effects), DailyQuests, ExpeditionView & Quick Play without raw emojis', () => {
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
        clearTimeout: (id: number) => clearTimeout(id)
      };

      const viStrings = getStrings('vi');
      const enStrings = getStrings('en');

      // 1. GalleryView (Achievements, 80 Windows, and Personal Records + Trail Effects tabs)
      const selectedTrails: string[] = [];
      const notifications: string[] = [];
      const galleryEl = new HtmlMockEl('div');
      const gallery = new GalleryView(galleryEl as unknown as HTMLElement, {
        strings: viStrings,
        lang: 'vi',
        theme: GLASS_THEMES.jade,
        shores: CAMPAIGN_SHORES,
        solvedIds: new Set(['shore-1-1']),
        unlockedAchievements: new Set(['first_light']),
        stats: {
          totalSolved: 1,
          dailyStreak: 1,
          multiShapeSolved: 0,
          masterSolved: 0,
          threeStarCount: 1,
          expeditionsCleared: 0,
          noHintSolved: 1
        },
        unlockedThemes: new Set(['jade', 'amber', 'sapphire', 'prism']),
        activeTheme: 'jade',
        unlockedTrails: new Set(['mirror', 'stardust']),
        activeTrail: 'mirror',
        records: {
          totalSolved: 12,
          totalStars: 21,
          threeStarCount: 5,
          bestStreak: 4,
          currentStreak: 2,
          fastestTimeSec: 18,
          masterSolved: 1,
          noHintSolved: 7,
          expeditionClears: 1,
          endlessSolved: 3,
          quickPlaySolved: 2,
          nextChestMilestone: 25,
          nextChestRemaining: 4
        },
        onSelectTheme: () => {},
        onSelectTrail: (tid) => selectedTrails.push(tid),
        onOpenShore: () => {},
        onNotify: (msg) => notifications.push(msg)
      });
      expect(galleryEl.innerHTML).not.toMatch(EMOJI_PATTERN);
      expect(galleryEl.querySelectorAll('.gallery-ach-card')).toHaveLength(12);
      expect(galleryEl.querySelectorAll('.gallery-theme-card')).toHaveLength(2);

      galleryEl.querySelector('[data-gallery-tab="windows"]')!.click();
      expect(galleryEl.innerHTML).not.toMatch(EMOJI_PATTERN);
      expect(galleryEl.querySelectorAll('.gallery-window-card')).toHaveLength(80);

      galleryEl.querySelector('[data-gallery-tab="records"]')!.click();
      expect(galleryEl.innerHTML).not.toMatch(EMOJI_PATTERN);
      expect(galleryEl.querySelector('.records-chest-card')).not.toBeNull();
      expect(galleryEl.querySelectorAll('.record-stat-card')).toHaveLength(11);
      expect(galleryEl.querySelectorAll('.gallery-trail-card')).toHaveLength(4);
      galleryEl.querySelector('[data-gallery-equip-trail="stardust"]')!.click();
      expect(selectedTrails).toEqual(['stardust']);
      gallery.destroy();

      // 2. DailyView 3 Daily Quests + SaveStore progression
      const today = '2026-12-16';
      const dailyQuests = getDailyQuestsForDate(today);
      const dailyStore = new SaveStore(undefined, today);
      const qRes = dailyStore.recordDailyQuestProgress(
        { usedHintCount: 0, noHint: true, stars: 3, difficulty: 'hard' },
        today
      );
      const dailyHtml = renderDailyHtml({
        strings: viStrings,
        theme: GLASS_THEMES.jade,
        today,
        streak: 1,
        completedDates: [today],
        lang: 'vi',
        quests: dailyQuests,
        questState: qRes.state
      });
      expect(dailyHtml.match(/data-daily-quest="/g)?.length).toBe(3);
      expect(dailyHtml).not.toMatch(EMOJI_PATTERN);

      // 3. ExpeditionView (idle & active expedition in vi and en)
      const idleHtml = renderExpeditionHtml({
        strings: viStrings,
        lang: 'vi',
        activeExpedition: null,
        clearsCount: 3
      });
      expect(idleHtml).toContain('data-expedition-start="3"');
      expect(idleHtml).toContain('data-expedition-start="5"');
      expect(idleHtml).not.toMatch(EMOJI_PATTERN);

      const activeHtml = renderExpeditionHtml({
        strings: enStrings,
        lang: 'en',
        activeExpedition: {
          tier: 5,
          currentIndex: 2,
          seeds: [1, 2, 3, 4, 5],
          startedAt: '2026-12-16T00:00:00.000Z'
        },
        clearsCount: 1,
        currentStagePuzzle: CAMPAIGN_SHORES[0].puzzles[0]
      });
      expect(activeHtml).toContain('data-expedition-continue="1"');
      expect(activeHtml).toContain('data-expedition-abandon="1"');
      expect(activeHtml).toContain('expedition-stage-dot is-done');
      expect(activeHtml).toContain('expedition-stage-dot is-current');
      expect(activeHtml).not.toMatch(EMOJI_PATTERN);

      // 4. GlassIsleApp Expedition start & Quick Play flow
      const storage = new MockStorage();
      (globalThis as { localStorage?: unknown }).localStorage = storage;
      const appRoot = new HtmlMockEl('div');
      const store = new SaveStore({ tutorialSeen: true }, '2026-12-16');
      const app = new GlassIsleApp(appRoot as unknown as HTMLElement, store);

      // Quick Play opens a playable board and marks quickPlaySolvedCount on solve without recording puzzleStars
      appRoot.querySelector('[data-nav="quick_play"]')!.click();
      expect(appRoot.querySelector('.screen-play')).not.toBeNull();
      const qpBv = app.getBoardView()!;
      expect(qpBv).not.toBeNull();
      const qpOnSolved = (qpBv as unknown as { callbacks: { onSolved: (panes: Pane[]) => void } }).callbacks.onSolved;
      qpOnSolved([]);
      expect(store.getState().quickPlaySolvedCount).toBe(1);
      expect(store.getTotalStars()).toBe(0);
      expect(appRoot.querySelector('.win-overlay')!.innerHTML).toContain(
        viStrings.quickPlayAnother
      );
      expect(app.handleSystemBack()).toBe(true); // closes win overlay & navigates back to Home

      appRoot.querySelector('[data-nav="expedition"]')!.click();
      expect(appRoot.querySelector('[data-expedition-start="3"]')).not.toBeNull();
      expect(appRoot.querySelector('[data-expedition-start="5"]')).not.toBeNull();
      appRoot.querySelector('[data-expedition-start="5"]')!.click();

      const storedExp = store.getExpeditionState();
      expect(storedExp).not.toBeNull();
      expect(storedExp!.tier).toBe(5);
      expect(storedExp!.currentIndex).toBe(0);
      expect(storedExp!.seeds).toHaveLength(5);
      expect(appRoot.querySelector('.screen-play')).not.toBeNull();

      app.destroy();
    });
  });
});
