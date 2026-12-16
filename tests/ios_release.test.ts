import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { soundEngine } from '../src/audio/soundEngine';
import { SaveStore } from '../src/storage/saveStore';
import { GlassIsleApp } from '../src/ui/app';

const ROOT = resolve(process.cwd());

function readPngHeader(absPath: string): { width: number; height: number; bitDepth: number; colorType: number } {
  const buf = readFileSync(absPath);
  expect(buf.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25]
  };
}

class MemoryStorage implements Storage {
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

class SimpleMockEl {
  tagName: string;
  children: SimpleMockEl[] = [];
  parent: SimpleMockEl | null = null;
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  classSet = new Set<string>();
  listeners = new Map<string, Array<(e: unknown) => void>>();
  style = {
    props: new Map<string, string>(),
    setProperty: (k: string, v: string) => this.style.props.set(k, v)
  };
  hidden = false;
  checked = false;
  value = '';
  textContent = '';
  private _innerHTML = '';

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase();
  }

  get attributes() {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  get classList() {
    return {
      add: (...tokens: string[]) => tokens.forEach((t) => this.classSet.add(t)),
      remove: (...tokens: string[]) => tokens.forEach((t) => this.classSet.delete(t)),
      toggle: (token: string, force?: boolean) => {
        const next = force ?? !this.classSet.has(token);
        if (next) this.classSet.add(token);
        else this.classSet.delete(token);
        return next;
      },
      contains: (token: string) => this.classSet.has(token)
    };
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
    if (k === 'class') {
      this.classSet = new Set(v.split(/\s+/).filter(Boolean));
    }
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      this.dataset[camel] = v;
    }
  }

  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }

  removeAttribute(k: string) {
    this.attrs.delete(k);
  }

  addEventListener(type: string, fn: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  removeEventListener(type: string, fn: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      arr.filter((x) => x !== fn)
    );
  }

  appendChild(child: SimpleMockEl) {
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

  focus() {}

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 };
  }

  click() {
    for (const fn of this.listeners.get('click') ?? []) {
      fn({ currentTarget: this, target: this, preventDefault: () => {} });
    }
  }

  closest(sel: string): SimpleMockEl | null {
    const targets = sel.split(',').map((s) => s.trim().replace(/^\./, ''));
    let cur: SimpleMockEl | null = this;
    while (cur) {
      for (const cls of targets) {
        if (cur.classSet.has(cls) || cur.tagName === cls) return cur;
      }
      cur = cur.parent;
    }
    return null;
  }

  set innerHTML(html: string) {
    this._innerHTML = html;
    this.children = [];
    const stack: SimpleMockEl[] = [this];
    const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(html)) !== null) {
      const closing = m[1] === '/';
      const tag = m[2].toLowerCase();
      const rawAttrs = m[3];
      if (closing) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const el = new SimpleMockEl(tag);
      const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(rawAttrs)) !== null) {
        el.setAttribute(am[1], am[2] ?? am[3] ?? am[4] ?? '');
      }
      stack[stack.length - 1].appendChild(el);
      if (!rawAttrs.trim().endsWith('/') && tag !== 'input' && tag !== 'path' && tag !== 'img') {
        stack.push(el);
      }
    }
  }

  get innerHTML() {
    return this._innerHTML;
  }

  querySelectorAll(sel: string): SimpleMockEl[] {
    const out: SimpleMockEl[] = [];
    const attrM = sel.match(/^\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]$/);
    const cls = sel.startsWith('.') ? sel.slice(1) : null;
    const walk = (n: SimpleMockEl) => {
      for (const c of n.children) {
        if (cls && c.classSet.has(cls)) out.push(c);
        else if (attrM && c.attrs.get(attrM[1]) !== undefined && (attrM[2] === undefined || c.attrs.get(attrM[1]) === attrM[2])) {
          out.push(c);
        }
        walk(c);
      }
    };
    walk(this);
    return out;
  }

  querySelector(sel: string): SimpleMockEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

describe('iOS Capacitor IPA release configuration & runtime', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('configures capacitor.config.json and package.json for Xep Guong iOS', () => {
    const capCfg = JSON.parse(readFileSync(resolve(ROOT, 'capacitor.config.json'), 'utf8'));
    expect(capCfg.appId).toBe('com.daokinhmau.puzzle');
    expect(capCfg.appName).toBe('Xếp Gương');
    expect(capCfg.ios).toEqual({
      contentInset: 'never',
      backgroundColor: '#0B131E',
      preferredContentMode: 'mobile'
    });

    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
    expect(pkg.dependencies['@capacitor/ios']).toBeDefined();
    expect(pkg.scripts['icons:ios']).toBe('node scripts/generate_ios_icons.mjs');
    expect(pkg.scripts['cap:sync:ios']).toBe('npm run build && npx cap copy ios');
  });

  it('generates opaque Apple-compliant RGB PNG icons and dark LaunchScreen assets', () => {
    const appleTouch = readPngHeader(resolve(ROOT, 'public/apple-touch-icon.png'));
    expect(appleTouch).toEqual({ width: 180, height: 180, bitDepth: 8, colorType: 2 });

    const appIcon = readPngHeader(resolve(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
    expect(appIcon).toEqual({ width: 1024, height: 1024, bitDepth: 8, colorType: 2 });

    const iconContents = JSON.parse(
      readFileSync(resolve(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json'), 'utf8')
    );
    expect(iconContents.images[0].filename).toBe('AppIcon-512@2x.png');
    expect(iconContents.images[0].size).toBe('1024x1024');

    for (const splashName of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      const hdr = readPngHeader(resolve(ROOT, 'ios/App/App/Assets.xcassets/Splash.imageset', splashName));
      expect(hdr).toEqual({ width: 2732, height: 2732, bitDepth: 8, colorType: 2 });
    }
  });

  it('configures Xcode project, Podfile, portrait-locked Info.plist, and dark LaunchScreen', () => {
    expect(existsSync(resolve(ROOT, 'ios/App/App.xcodeproj/project.pbxproj'))).toBe(true);
    const pbxproj = readFileSync(resolve(ROOT, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
    expect(pbxproj).toContain('MARKETING_VERSION = 1.0.0;');
    expect(pbxproj).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.daokinhmau.puzzle;');

    const podfile = readFileSync(resolve(ROOT, 'ios/App/Podfile'), 'utf8');
    expect(podfile).toContain("pod 'Capacitor', :path => '../../node_modules/@capacitor/ios'");
    expect(podfile).toContain("pod 'CapacitorHaptics'");
    expect(podfile).toContain("pod 'CapacitorStatusBar'");

    const infoPlist = readFileSync(resolve(ROOT, 'ios/App/App/Info.plist'), 'utf8');
    expect(infoPlist).toContain('<string>Xếp Gương</string>');
    expect(infoPlist).toContain('<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>');
    expect(infoPlist).toContain('<string>UIInterfaceOrientationPortrait</string>');
    expect(infoPlist).not.toContain('UIInterfaceOrientationLandscapeLeft');
    expect(infoPlist).not.toContain('UIInterfaceOrientationLandscapeRight');

    const storyboard = readFileSync(resolve(ROOT, 'ios/App/App/Base.lproj/LaunchScreen.storyboard'), 'utf8');
    expect(storyboard).not.toContain('systemBackgroundColor');
    expect(storyboard).toContain('red="0.0431372549');
  });

  it('includes macOS GitHub Actions IPA pipeline, .gitignore safety rules, and Vietnamese docs', () => {
    const workflow = readFileSync(resolve(ROOT, '.github/workflows/build-ios-ipa.yml'), 'utf8');
    expect(workflow).toContain('runs-on: macos-latest');
    expect(workflow).toContain('npx vitest run');
    expect(workflow).toContain('xcodebuild');
    expect(workflow).toContain('codesign --force --sign -');
    expect(workflow).toContain('Mach-O.*arm64');
    expect(workflow).toContain('Xep-Guong-v1.0.ipa');

    const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('*.keystore');
    expect(gitignore).toContain('release/*.apk');
    expect(gitignore).toContain('ios/App/Pods/');

    expect(existsSync(resolve(ROOT, 'scripts/push-github-build-ipa.ps1'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/HUONG-DAN-CAI-IPA-IOS.md'))).toBe(true);
  });

  it('resumes interrupted iOS WebKit AudioContext on unlockAndSync()', () => {
    const resumeSpy = vi.fn().mockResolvedValue(undefined);
    const FakeAudioContext = vi.fn(() => ({
      state: 'interrupted',
      resume: resumeSpy,
      currentTime: 0,
      destination: {}
    }));
    vi.stubGlobal('window', { webkitAudioContext: FakeAudioContext });

    soundEngine.setConfig(true, false);
    soundEngine.unlockAndSync();

    expect(FakeAudioContext).toHaveBeenCalledTimes(1);
    expect(resumeSpy).toHaveBeenCalledTimes(1);
  });

  it('supports iOS left-edge swipe back without interfering with home screen or board grid', () => {
    const winListeners = new Map<string, Array<(e: unknown) => void>>();
    const docListeners = new Map<string, Array<(e: unknown) => void>>();
    const dispatchWin = (type: string, ev: Record<string, unknown>) => {
      for (const fn of [...(winListeners.get(type) ?? [])]) {
        fn({ type, preventDefault: () => {}, ...ev });
      }
    };

    const storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
      addEventListener: (t: string, fn: (e: unknown) => void) => {
        const arr = winListeners.get(t) ?? [];
        arr.push(fn);
        winListeners.set(t, arr);
      },
      removeEventListener: (t: string, fn: (e: unknown) => void) => {
        winListeners.set(
          t,
          (winListeners.get(t) ?? []).filter((x) => x !== fn)
        );
      }
    });
    vi.stubGlobal('document', {
      hidden: false,
      createElement: (tag: string) => new SimpleMockEl(tag),
      createElementNS: (_ns: string, tag: string) => new SimpleMockEl(tag),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (t: string, fn: (e: unknown) => void) => {
        const arr = docListeners.get(t) ?? [];
        arr.push(fn);
        docListeners.set(t, arr);
      },
      removeEventListener: () => {}
    });

    const store = new SaveStore({ tutorialSeen: true });
    const root = new SimpleMockEl('div') as unknown as HTMLElement;
    const app = new GlassIsleApp(root, store);

    // Navigate into Settings screen
    const settingsBtn = (root as unknown as SimpleMockEl).querySelector('[data-nav="settings"]');
    expect(settingsBtn).not.toBeNull();
    settingsBtn!.click();
    expect((root as unknown as SimpleMockEl).querySelector('[data-open-reset="1"]')).not.toBeNull();

    // Swiping from inside the screen (clientX = 80) must NOT navigate back
    const insideTarget = new SimpleMockEl('div');
    dispatchWin('pointerdown', { pointerId: 1, clientX: 80, clientY: 200, target: insideTarget });
    dispatchWin('pointermove', { pointerId: 1, clientX: 180, clientY: 200 });
    dispatchWin('pointerup', { pointerId: 1, clientX: 180, clientY: 200 });
    expect((root as unknown as SimpleMockEl).querySelector('[data-open-reset="1"]')).not.toBeNull();

    // Swiping from inside .glass-grid-wrap must NOT navigate back even near left edge
    const gridWrap = new SimpleMockEl('div');
    gridWrap.classSet.add('glass-grid-wrap');
    const gridCell = new SimpleMockEl('div');
    gridWrap.appendChild(gridCell);
    dispatchWin('pointerdown', { pointerId: 2, clientX: 12, clientY: 300, target: gridCell });
    dispatchWin('pointermove', { pointerId: 2, clientX: 120, clientY: 300 });
    dispatchWin('pointerup', { pointerId: 2, clientX: 120, clientY: 300 });
    expect((root as unknown as SimpleMockEl).querySelector('[data-open-reset="1"]')).not.toBeNull();

    // Swiping from left edge (clientX = 12 -> 100) cleanly navigates back to Home!
    dispatchWin('pointerdown', { pointerId: 3, clientX: 12, clientY: 300, target: insideTarget });
    dispatchWin('pointermove', { pointerId: 3, clientX: 100, clientY: 310 });
    dispatchWin('pointerup', { pointerId: 3, clientX: 100, clientY: 310 });
    expect((root as unknown as SimpleMockEl).querySelector('[data-nav="settings"]')).not.toBeNull();

    app.destroy();
  });
});
