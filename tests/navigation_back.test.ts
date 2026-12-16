import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_SHORES } from '../src/data/campaign';
import { getStrings } from '../src/i18n/strings';
import { SaveStore } from '../src/storage/saveStore';
import { GlassIsleApp } from '../src/ui/app';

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
  videoWidth = 0;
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

  cloneNode(deep = false): HtmlMockEl {
    const copy = new HtmlMockEl(this.tagName);
    for (const [k, v] of this.attrs.entries()) {
      copy.attrs.set(k, v);
    }
    copy.classSet = new Set(this.classSet);
    copy.dataset = { ...this.dataset };
    copy.hidden = this.hidden;
    copy.disabled = this.disabled;
    copy.checked = this.checked;
    copy.value = this.value;
    copy.textContent = this.textContent;
    copy._innerHTML = this._innerHTML;
    if (deep) {
      for (const child of this.children) {
        const childCopy = child.cloneNode(true);
        childCopy.parent = copy;
        copy.children.push(childCopy);
      }
    }
    return copy;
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

  private matchesCompound(sel: string): boolean {
    const s = sel.trim();
    if (!s) return false;
    const attrMatches = [...s.matchAll(/\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]/g)];
    const base = s.replace(/\[[^\]]+\]/g, '');
    if (base.length > 0) {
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
    return true;
  }

  private matchesSelector(sel: string): boolean {
    const parts = sel.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return false;
    if (!this.matchesCompound(parts[parts.length - 1])) return false;
    let cur: HtmlMockEl | null = this.parent;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (cur && !cur.matchesCompound(parts[i])) {
        cur = cur.parent;
      }
      if (!cur) return false;
      cur = cur.parent;
    }
    return true;
  }

  querySelectorAll(sel: string): HtmlMockEl[] {
    const out: HtmlMockEl[] = [];
    const selectors = sel.split(',').map((s) => s.trim()).filter(Boolean);
    const walk = (node: HtmlMockEl) => {
      for (const c of node.children) {
        if (selectors.some((s) => c.matchesSelector(s))) out.push(c);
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

function collectSubtreeAttrViolations(root: HtmlMockEl): string[] {
  const violations: string[] = [];
  const visit = (node: HtmlMockEl) => {
    if (node.attrs.has('id')) {
      violations.push(`${node.tagName}#${node.attrs.get('id')}`);
    }
    for (const key of node.attrs.keys()) {
      if (key.startsWith('data-')) {
        violations.push(`${node.tagName}[${key}]`);
      }
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return violations;
}

function setupMockEnv(options: { withRaf?: boolean } = {}) {
  const storage = new MockStorage();
  const winListeners = new Map<string, Array<(e: unknown) => void>>();
  const docListeners = new Map<string, Array<(e: unknown) => void>>();

  const historyEntries: unknown[] = [null];
  let historyIdx = 0;

  const dispatchWindowEvent = (type: string, event: Record<string, unknown> = {}) => {
    let stopped = false;
    const evt = {
      type,
      preventDefault: () => {},
      stopPropagation: () => {
        stopped = true;
      },
      ...event
    };
    for (const fn of [...(winListeners.get(type) ?? [])]) {
      if (stopped) break;
      fn(evt);
    }
    return evt;
  };

  const dispatchDocumentEvent = (type: string, event: Record<string, unknown> = {}) => {
    let stopped = false;
    let defaultPrevented = false;
    const evt = {
      type,
      preventDefault: () => {
        defaultPrevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
      ...event
    };
    for (const fn of [...(docListeners.get(type) ?? [])]) {
      if (stopped) break;
      fn(evt);
    }
    return { evt, stopped, defaultPrevented };
  };

  const historyMock = {
    get length() {
      return historyEntries.length;
    },
    get state() {
      return historyEntries[historyIdx];
    },
    pushState: vi.fn((state: unknown) => {
      historyEntries.splice(historyIdx + 1);
      historyEntries.push(state);
      historyIdx = historyEntries.length - 1;
    }),
    replaceState: vi.fn((state: unknown) => {
      historyEntries[historyIdx] = state;
    }),
    back: vi.fn(() => {
      if (historyIdx > 0) {
        historyIdx -= 1;
        dispatchWindowEvent('popstate', { state: historyEntries[historyIdx] });
      }
    })
  };

  const mockDocument = {
    hidden: false,
    createElement: (tag: string) => new HtmlMockEl(tag),
    createElementNS: (_ns: string, tag: string) => new HtmlMockEl(tag),
    querySelector: () => null,
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = docListeners.get(type) ?? [];
      docListeners.set(
        type,
        list.filter((item) => item !== fn)
      );
    },
    dispatchEvent: dispatchDocumentEvent
  };

  const mockWindow: Record<string, unknown> = {
    history: historyMock,
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    }),
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = winListeners.get(type) ?? [];
      winListeners.set(
        type,
        list.filter((item) => item !== fn)
      );
    },
    dispatchEvent: dispatchWindowEvent,
    setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (cb: () => void, ms: number) => setInterval(cb, ms),
    clearInterval: (id: number) => clearInterval(id)
  };

  if (options.withRaf) {
    let rafSeq = 1;
    const rafTimers = new Map<number, ReturnType<typeof setTimeout>>();
    const rafFn = (cb: (ts: number) => void) => {
      const id = rafSeq++;
      const handle = setTimeout(() => {
        rafTimers.delete(id);
        cb(Date.now());
      }, 16);
      rafTimers.set(id, handle);
      return id;
    };
    const cancelRafFn = (id: number) => {
      const handle = rafTimers.get(id);
      if (handle !== undefined) {
        clearTimeout(handle);
        rafTimers.delete(id);
      }
    };
    mockWindow.requestAnimationFrame = rafFn;
    mockWindow.cancelAnimationFrame = cancelRafFn;
    (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = rafFn;
    (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = cancelRafFn;
  } else {
    delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
    delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame;
  }

  (globalThis as { localStorage?: unknown }).localStorage = storage;
  (globalThis as { document?: unknown }).document = mockDocument;
  (globalThis as { window?: unknown }).window = mockWindow;

  const simulateBrowserBackPopstate = () => {
    if (historyIdx > 0) {
      historyIdx -= 1;
    }
    dispatchWindowEvent('popstate', { state: historyEntries[historyIdx] });
  };

  return {
    storage,
    historyMock,
    getHistoryIndex: () => historyIdx,
    mockWindow: mockWindow as typeof mockWindow & {
      __glassIsleHandleBack?: () => boolean;
    },
    mockDocument,
    dispatchWindowEvent,
    dispatchDocumentEvent,
    simulateBrowserBackPopstate
  };
}

describe('Android System Back & Navigation Priority', () => {
  const origDocument = (globalThis as { document?: unknown }).document;
  const origWindow = (globalThis as { window?: unknown }).window;
  const origStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const origRaf = (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
  const origCancelRaf = (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = origStorage;
    if (origRaf === undefined) delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
    else (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = origRaf;
    if (origCancelRaf === undefined) delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame;
    else (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = origCancelRaf;
  });

  it('verifies MainActivity.java wires OnBackPressedCallback, getOnBackPressedDispatcher(), __glassIsleHandleBack(), and conditional finish()', () => {
    const javaPath = resolve(
      process.cwd(),
      'android/app/src/main/java/com/daokinhmau/puzzle/MainActivity.java'
    );
    const java = readFileSync(javaPath, 'utf8');

    expect(java).toContain('import androidx.activity.OnBackPressedCallback;');
    expect(java).toContain('getOnBackPressedDispatcher().addCallback');
    expect(java).toContain('new OnBackPressedCallback(true)');
    expect(java).toContain('window.__glassIsleHandleBack');
    expect(java).toContain('if (!"true".equals(value))');
    expect(java).toContain('finish()');

    // Verify finish() is NOT called unconditionally inside evaluateJavascript callback
    const evalIdx = java.indexOf('evaluateJavascript');
    const finishInCallback = java.slice(evalIdx, java.indexOf('} else {', evalIdx));
    expect(finishInCallback).toMatch(/if\s*\(\s*!"true"\.equals\(value\)\s*\)\s*\{[^}]*finish\(\)/);
  });

  it('handles TutorialOverlay, GestureGuideModal, Settings Reset Modal, Gallery Preview Modal, and Quick Play priority', () => {
    const env = setupMockEnv();
    const root = new HtmlMockEl('div');
    const store = new SaveStore(undefined, '2026-12-16');
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // 1. Fresh install opens TutorialOverlay -> __glassIsleHandleBack() closes it & marks tutorialSeen
    expect(root.querySelector('[data-tutorial-modal="1"]')).not.toBeNull();
    expect(store.getState().tutorialSeen).toBe(false);
    expect(env.mockWindow.__glassIsleHandleBack?.()).toBe(true);
    expect(root.querySelector('[data-tutorial-modal="1"]')).toBeNull();
    expect(store.getState().tutorialSeen).toBe(true);

    // 2. Open GestureGuideModal -> handleSystemBack() closes GuideModal without leaving Home
    root.querySelector('[data-open-help="1"]')!.click();
    expect(root.querySelector('[data-guide-modal="1"]')).not.toBeNull();
    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-guide-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-nav="settings"]')).not.toBeNull();

    // 3. Home -> Settings -> Reset Modal -> 1st back closes Reset modal (stays on Settings); 2nd back goes to Home
    root.querySelector('[data-nav="settings"]')!.click();
    expect(root.querySelector('[data-open-reset="1"]')).not.toBeNull();
    root.querySelector('[data-open-reset="1"]')!.click();
    expect(root.querySelector('[data-reset-modal="1"]')).not.toBeNull();

    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-reset-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-open-reset="1"]')).not.toBeNull();

    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-nav="quick_play"]')).not.toBeNull();
    expect(root.querySelector('[data-nav="workshop"]')).toBeNull();

    // 4. Home -> Quick Play -> Back returns directly to Home
    root.querySelector('[data-nav="quick_play"]')!.click();
    expect(root.querySelector('.screen-play')).not.toBeNull();
    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-nav="gallery"]')).not.toBeNull();

    // 5. Home -> Gallery -> Window Preview Modal -> 1st back closes Preview modal; 2nd back returns to Home
    root.querySelector('[data-nav="gallery"]')!.click();
    root.querySelector('[data-gallery-tab="windows"]')!.click();
    root.querySelector('[data-gallery-shore="1"]')!.click();
    expect(root.querySelector('[data-gallery-modal="1"]')).not.toBeNull();

    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-gallery-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-gallery-tab="windows"]')).not.toBeNull();

    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-nav="shores"]')).not.toBeNull();

    app.destroy();
  });

  it('clears active pane selection before navigating Play -> Shore Detail -> Shores -> Home', () => {
    vi.useFakeTimers();
    setupMockEnv();
    const root = new HtmlMockEl('div');
    const store = new SaveStore({ tutorialSeen: true }, '2026-12-16');
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // Home -> Shores -> Shore Detail (shore 1) -> Play (shore-1-1)
    root.querySelector('[data-nav="shores"]')!.click();
    root.querySelector('[data-shore-id="1"]')!.click();
    const paneEl = root.querySelector('.arch-pane[data-puzzle-id="shore-1-1"]');
    expect(paneEl).not.toBeNull();
    paneEl!.click();

    const bv = app.getBoardView()!;
    expect(bv).not.toBeNull();
    const puzzle = CAMPAIGN_SHORES[0].puzzles[0];
    const firstPaneCells = puzzle.solution[0];
    const minR = Math.min(...firstPaneCells.map((c) => c.r));
    const maxR = Math.max(...firstPaneCells.map((c) => c.r));
    const minC = Math.min(...firstPaneCells.map((c) => c.c));
    const maxC = Math.max(...firstPaneCells.map((c) => c.c));

    const gridEl = root.querySelector('.glass-grid')!;
    const cellW = 300 / puzzle.cols;
    const cellH = 300 / puzzle.rows;
    const pt = (r: number, c: number) => ({
      clientX: (c + 0.5) * cellW,
      clientY: (r + 0.5) * cellH,
      pointerId: 1
    });

    // Draw first solution pane, then tap it to select
    gridEl.dispatchEvent('pointerdown', pt(minR, minC));
    gridEl.dispatchEvent('pointermove', pt(maxR, maxC));
    gridEl.dispatchEvent('pointerup', pt(maxR, maxC));

    gridEl.dispatchEvent('pointerdown', pt(firstPaneCells[0].r, firstPaneCells[0].c));
    vi.advanceTimersByTime(60);
    gridEl.dispatchEvent('pointerup', pt(firstPaneCells[0].r, firstPaneCells[0].c));

    expect(bv.hasActiveSelection()).toBe(true);

    // 1st back ONLY clears pane selection (stays in Play)
    expect(app.handleSystemBack()).toBe(true);
    expect(bv.hasActiveSelection()).toBe(false);
    expect(root.querySelector('.screen-play')).not.toBeNull();

    // 2nd back -> Shore Detail
    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('.shore-window-svg')).not.toBeNull();

    // 3rd back -> Shores
    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('.shore-card')).not.toBeNull();

    // 4th back -> Home
    expect(app.handleSystemBack()).toBe(true);
    expect(root.querySelector('[data-nav="shores"]')).not.toBeNull();

    app.destroy();
  });

  it('requires double-back within 2000ms on Home to exit and shows localized exit toast on first press', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
    setupMockEnv();

    // Test Vietnamese toast ('Quay lại')
    const rootVi = new HtmlMockEl('div');
    const storeVi = new SaveStore({ tutorialSeen: true, settings: { lang: 'vi' } as never }, '2026-12-16');
    const appVi = new GlassIsleApp(rootVi as unknown as HTMLElement, storeVi);

    expect(appVi.handleSystemBack()).toBe(true);
    const toastVi = rootVi.querySelector('.app-toast')!;
    expect(toastVi.classList.contains('is-visible')).toBe(true);
    expect(toastVi.textContent).toContain('Quay lại');

    // Wait > 2500ms -> back still shows toast and returns true
    vi.advanceTimersByTime(2600);
    expect(appVi.handleSystemBack()).toBe(true);
    expect(toastVi.textContent).toBe(getStrings('vi').pressBackAgainToExit);

    // Immediate 2nd back within < 2000ms -> returns false (exit OS Activity)
    vi.advanceTimersByTime(600);
    expect(appVi.handleSystemBack()).toBe(false);
    appVi.destroy();

    // Test English toast ('Back')
    const rootEn = new HtmlMockEl('div');
    const storeEn = new SaveStore({ tutorialSeen: true, settings: { lang: 'en' } as never }, '2026-12-16');
    const appEn = new GlassIsleApp(rootEn as unknown as HTMLElement, storeEn);

    expect(appEn.handleSystemBack()).toBe(true);
    expect(rootEn.querySelector('.app-toast')!.textContent).toContain('Back');
    vi.advanceTimersByTime(400);
    expect(appEn.handleSystemBack()).toBe(false);
    appEn.destroy();
  });

  it('integrates popstate and Escape keydown events for modals and screen stack', () => {
    const env = setupMockEnv();
    const root = new HtmlMockEl('div');
    const store = new SaveStore({ tutorialSeen: true }, '2026-12-16');
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // Navigate Home -> Settings -> Reset Modal via popstate
    root.querySelector('[data-nav="settings"]')!.click();
    expect(env.historyMock.state).toEqual({ glassIsleIdx: 1 });
    root.querySelector('[data-open-reset="1"]')!.click();
    expect(root.querySelector('[data-reset-modal="1"]')).not.toBeNull();

    // 1st browser popstate closes Reset modal & re-syncs history state for Settings
    env.simulateBrowserBackPopstate();
    expect(root.querySelector('[data-reset-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-open-reset="1"]')).not.toBeNull();
    expect(env.historyMock.state).toEqual({ glassIsleIdx: 1 });

    // 2nd browser popstate returns to Home
    env.simulateBrowserBackPopstate();
    expect(root.querySelector('[data-nav="settings"]')).not.toBeNull();
    expect(env.historyMock.state).toEqual({ glassIsleIdx: 0 });

    // Escape keydown closes GuideModal, then navigates Shores -> Home
    root.querySelector('[data-nav="shores"]')!.click();
    root.querySelector('[data-open-help="1"]')!.click();
    expect(root.querySelector('[data-guide-modal="1"]')).not.toBeNull();

    // Document Escape handled by GestureGuideModal
    env.dispatchDocumentEvent('keydown', { key: 'Escape' });
    expect(root.querySelector('[data-guide-modal="1"]')).toBeNull();
    expect(root.querySelector('[data-back="home"]')).not.toBeNull();

    // Window Escape pops Shores -> Home
    env.dispatchWindowEvent('keydown', { key: 'Escape' });
    expect(root.querySelector('[data-nav="shores"]')).not.toBeNull();

    app.destroy();
  });

  it('spawns .screen-layer-ghost and .modal-backdrop-ghost without id/data-* attrs when requestAnimationFrame is mocked and removes them cleanly', () => {
    vi.useFakeTimers();
    const env = setupMockEnv({ withRaf: true });
    const root = new HtmlMockEl('div');
    const store = new SaveStore({ tutorialSeen: true }, '2026-12-16');
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // Navigate forward Home -> Settings -> spawns .screen-layer-ghost
    root.querySelector('[data-nav="settings"]')!.click();
    const forwardGhost = root.querySelector('.screen-layer-ghost');
    expect(forwardGhost).not.toBeNull();
    expect(forwardGhost!.classList.contains('screen-exit-forward')).toBe(true);
    expect(collectSubtreeAttrViolations(forwardGhost!)).toEqual([]);

    // Active screen queries continue to work without matching ghost elements
    expect(root.querySelector('.screen')).not.toBeNull();
    expect(root.querySelector('[data-back="home"]')).not.toBeNull();
    expect(root.querySelector('[data-open-reset="1"]')).not.toBeNull();

    vi.advanceTimersByTime(220);
    expect(root.querySelector('.screen-layer-ghost')).toBeNull();

    // Open & close Reset modal -> spawns .modal-backdrop-ghost cleanly
    root.querySelector('[data-open-reset="1"]')!.click();
    expect(root.querySelector('[data-reset-modal="1"]')).not.toBeNull();
    expect(app.handleSystemBack()).toBe(true);
    const resetGhost = root.querySelector('.modal-backdrop-ghost');
    expect(resetGhost).not.toBeNull();
    expect(resetGhost!.classList.contains('is-closing')).toBe(true);
    expect(collectSubtreeAttrViolations(resetGhost!)).toEqual([]);
    vi.advanceTimersByTime(170);
    expect(root.querySelector('.modal-backdrop-ghost')).toBeNull();

    // Open & close GestureGuideModal -> spawns .modal-backdrop-ghost cleanly
    root.querySelector('[data-open-help="1"]')!.click();
    expect(root.querySelector('[data-guide-modal="1"]')).not.toBeNull();
    expect(app.handleSystemBack()).toBe(true);
    const guideGhost = root.querySelector('.modal-backdrop-ghost');
    expect(guideGhost).not.toBeNull();
    expect(collectSubtreeAttrViolations(guideGhost!)).toEqual([]);
    vi.advanceTimersByTime(170);
    expect(root.querySelector('.modal-backdrop-ghost')).toBeNull();

    // Navigate back Settings -> Home -> spawns .screen-exit-back ghost and still resolves [data-nav=...]
    expect(app.handleSystemBack()).toBe(true);
    const backGhost = root.querySelector('.screen-layer-ghost');
    expect(backGhost).not.toBeNull();
    expect(backGhost!.classList.contains('screen-exit-back')).toBe(true);
    expect(collectSubtreeAttrViolations(backGhost!)).toEqual([]);
    expect(root.querySelector('[data-nav="settings"]')).not.toBeNull();
    expect(root.querySelector('.screen')).not.toBeNull();

    vi.advanceTimersByTime(220);
    expect(root.querySelector('.screen-layer-ghost')).toBeNull();
    expect(env.historyMock.state).toEqual({ glassIsleIdx: 0 });

    app.destroy();
  });

  it('captures --zoom-origin-x / --zoom-origin-y in screenStack without modal clobbering and propagates origins to forward, modal-close, and back-exit ghosts', () => {
    vi.useFakeTimers();
    setupMockEnv({ withRaf: true });
    const root = new HtmlMockEl('div');
    const store = new SaveStore({ tutorialSeen: true }, '2026-12-16');
    const app = new GlassIsleApp(root as unknown as HTMLElement, store);

    // Click Settings at (240, 60) inside 300x300 screen -> 80.0%, 20.0%
    const settingsBtn = root.querySelector('[data-nav="settings"]')!;
    settingsBtn.dispatchEvent('click', { clientX: 240, clientY: 60 });

    const settingsScreen = root.querySelector('.screen')!;
    expect(settingsScreen.classList.contains('screen-enter-forward')).toBe(true);
    expect(settingsScreen.style.props.get('--zoom-origin-x')).toBe('80.0%');
    expect(settingsScreen.style.props.get('--zoom-origin-y')).toBe('20.0%');

    vi.advanceTimersByTime(220);
    expect(root.querySelector('.screen-layer-ghost')).toBeNull();

    // Open & close GestureGuideModal from (30, 270) -> 10.0%, 90.0%
    const helpBtn = root.querySelector('[data-open-help="1"]')!;
    helpBtn.dispatchEvent('click', { clientX: 30, clientY: 270 });
    const guideBackdrop = root.querySelector('[data-guide-modal="1"]')!;
    expect(guideBackdrop.style.props.get('--zoom-origin-x')).toBe('10.0%');
    expect(guideBackdrop.style.props.get('--zoom-origin-y')).toBe('90.0%');

    expect(app.handleSystemBack()).toBe(true);
    const modalGhost = root.querySelector('.modal-backdrop-ghost')!;
    expect(modalGhost.classList.contains('is-closing')).toBe(true);
    expect(modalGhost.style.props.get('--zoom-origin-x')).toBe('10.0%');
    expect(modalGhost.style.props.get('--zoom-origin-y')).toBe('90.0%');
    expect(collectSubtreeAttrViolations(modalGhost)).toEqual([]);
    vi.advanceTimersByTime(170);

    // Navigate back Settings -> Home: screen back-exit ghost MUST retain Settings' (80.0%, 20.0%) origin, NOT Guide modal's (10.0%, 90.0%)
    expect(app.handleSystemBack()).toBe(true);
    const backGhost = root.querySelector('.screen-layer-ghost')!;
    expect(backGhost.classList.contains('screen-exit-back')).toBe(true);
    expect(backGhost.style.props.get('--zoom-origin-x')).toBe('80.0%');
    expect(backGhost.style.props.get('--zoom-origin-y')).toBe('20.0%');
    expect(collectSubtreeAttrViolations(backGhost)).toEqual([]);
    vi.advanceTimersByTime(220);

    // Quick Play -> Back to Home preserves zoom origin on exit ghost as well
    const qpBtn = root.querySelector('[data-nav="quick_play"]')!;
    qpBtn.dispatchEvent('click', { clientX: 75, clientY: 255 });
    const playScreen = root.querySelector('.screen-play')!;
    expect(playScreen.classList.contains('screen-enter-forward')).toBe(true);
    expect(playScreen.style.props.get('--zoom-origin-x')).toBe('25.0%');
    expect(playScreen.style.props.get('--zoom-origin-y')).toBe('85.0%');
    vi.advanceTimersByTime(220);

    expect(app.handleSystemBack()).toBe(true);
    const qpBackGhost = root.querySelector('.screen-layer-ghost')!;
    expect(qpBackGhost.classList.contains('screen-exit-back')).toBe(true);
    expect(qpBackGhost.style.props.get('--zoom-origin-x')).toBe('25.0%');
    expect(qpBackGhost.style.props.get('--zoom-origin-y')).toBe('85.0%');
    expect(root.querySelector('[data-nav="quick_play"]')).not.toBeNull();

    app.destroy();
  });
});
