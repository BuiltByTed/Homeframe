import { afterEach, describe, expect, it, vi } from 'vitest';
import { splashBootstrap } from '../../packages/vite/src/splash.js';
import type { HomeframeSplashConfig } from '../../packages/vite/src/types.js';

const restore: Array<() => void> = [];
const createMediaQuery = window.matchMedia.bind(window);
function property(object: object, name: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(object, name);
  restore.push(() => descriptor
    ? Object.defineProperty(object, name, descriptor)
    : Reflect.deleteProperty(object, name));
  Object.defineProperty(object, name, { configurable: true, value });
}

afterEach(() => {
  restore.splice(0).reverse().forEach((reset) => reset());
  delete document.documentElement.dataset.hfSplashEnabled;
  delete document.documentElement.dataset.hfSplashCanvas;
  document.documentElement.style.cssText = '';
});

function environment({ ua = 'Chrome Windows', mode = 'browser', ios = false, touch = 0, platform = 'Win32' } = {}) {
  property(navigator, 'userAgent', ua);
  property(navigator, 'standalone', ios);
  property(navigator, 'maxTouchPoints', touch);
  property(navigator, 'platform', platform);
  property(navigator, 'userAgentData', undefined);
  const changes: Array<() => void> = [];
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const list = createMediaQuery(query);
    Object.defineProperty(list, 'matches', { configurable: true, get: () => query === `(display-mode: ${mode})` });
    vi.spyOn(list, 'addEventListener').mockImplementation((_event, listener) => {
      changes.push(() => {
        const event = new Event('change');
        if (typeof listener === 'function') listener(event);
        else listener.handleEvent(event);
      });
    });
    return list;
  });
  let resize: EventListener | undefined;
  vi.spyOn(window, 'addEventListener').mockImplementation((event: string, listener: EventListenerOrEventListenerObject) => {
    if (event === 'resize' && typeof listener === 'function') resize = listener;
  });
  return {
    run(config?: HomeframeSplashConfig) {
      new Function('s', splashBootstrap(config))(document.documentElement.style);
      return document.documentElement.dataset.hfSplashEnabled;
    },
    mode(next: string) { mode = next; changes.forEach((listener) => listener()); },
    resize() { resize?.(new Event('resize')); },
  };
}

describe('launch policy before first paint', () => {
  it.each([
    { label: 'desktop tab', expected: 'false' },
    { label: 'desktop app', mode: 'standalone', expected: 'false' },
    { label: 'desktop overlay app', mode: 'window-controls-overlay', expected: 'false' },
    { label: 'touchscreen desktop app', mode: 'standalone', touch: 10, expected: 'false' },
    { label: 'iPhone tab', ua: 'iPhone', expected: 'false' },
    { label: 'Android tab', ua: 'Android', expected: 'false' },
    { label: 'iPhone app', ua: 'iPhone', ios: true, expected: 'true' },
    { label: 'Android app', ua: 'Android', mode: 'standalone', expected: 'true' },
    { label: 'Android fullscreen app', ua: 'Android', mode: 'fullscreen', expected: 'true' },
    { label: 'iPad desktop user agent', ua: 'Macintosh', platform: 'MacIntel', touch: 5, mode: 'standalone', expected: 'true' },
  ])('$label defaults to splash=$expected', ({ expected, ...options }) => {
    expect(environment(options).run()).toBe(expected);
  });

  it('does not treat a narrow desktop window as a mobile app', () => {
    property(window, 'innerWidth', 390);
    expect(environment({ mode: 'standalone' }).run()).toBe('false');
  });

  it('preserves explicit browser and desktop opt-ins and respects the master switch', () => {
    const browser = environment();
    expect(browser.run({ showInBrowserTabs: true })).toBe('true');
    expect(browser.run({ enabled: false, showInBrowserTabs: true })).toBe('false');
    const desktop = environment({ mode: 'standalone' });
    expect(desktop.run({ showInDesktopApps: true })).toBe('true');
    expect(desktop.run({ showInBrowserTabs: true })).toBe('false');
    expect(environment({ ua: 'iPhone', ios: true }).run({ enabled: false })).toBe('false');
  });

  it('updates the policy when a mobile page moves between browser and installed display modes', () => {
    const mobile = environment({ ua: 'Android' });
    expect(mobile.run()).toBe('false');
    mobile.mode('standalone');
    expect(document.documentElement.dataset.hfSplashEnabled).toBe('true');
    mobile.mode('browser');
    expect(document.documentElement.dataset.hfSplashEnabled).toBe('false');
  });

  it('anchors an opaque iOS splash to the physical screen and retains legacy geometry', () => {
    property(screen, 'width', 390);
    property(screen, 'height', 844);
    property(window, 'innerWidth', 390);
    property(window, 'innerHeight', 785);
    const mobile = environment({ ua: 'iPhone', ios: true });
    mobile.run();
    const root = document.documentElement;
    const style = root.style;
    expect(root.dataset.hfSplashCanvas).toBe('screen');
    expect(style.getPropertyValue('--hf-splash-canvas-height')).toBe('844px');
    expect(style.getPropertyValue('--hf-splash-logo-size')).toBe('85.8px');
    expect(style.getPropertyValue('--hf-shell-height')).toBe('');
    style.cssText = '';
    delete root.dataset.hfSplashCanvas;
    mobile.run({ appleStatusBarStyle: 'black-translucent' });
    expect(root.dataset.hfSplashCanvas).toBeUndefined();
    expect(style.getPropertyValue('--hf-splash-canvas-height')).toBe('');
  });

  it('does not depend on cold-launch viewport measurements on iPhone', () => {
    // WebKit can report an empty or stale layout viewport in the head script and
    // may never dispatch a resize while it settles. Only static screen geometry
    // is used, so the very first frame already matches the native image.
    property(screen, 'width', 402);
    property(screen, 'height', 874);
    property(window, 'innerWidth', 0);
    property(window, 'innerHeight', 0);
    environment({ ua: 'iPhone', ios: true }).run();
    const root = document.documentElement;
    expect(root.dataset.hfSplashCanvas).toBe('screen');
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('874px');
    expect(root.style.getPropertyValue('--hf-splash-logo-size')).toBe('88.44px');
  });

  it('uses the landscape screen edge after rotation', () => {
    property(screen, 'width', 402);
    property(screen, 'height', 874);
    property(window, 'orientation', 90);
    environment({ ua: 'iPhone', ios: true }).run();
    expect(document.documentElement.style.getPropertyValue('--hf-splash-canvas-height')).toBe('402px');
  });

  it.each([[466, 678], [669, 951], [951, 669]])(
    'uses a window-sized Duo canvas even on a cold launch with stale %d×%d screen geometry',
    (width, height) => {
      property(window, 'devicePixelRatio', 3);
      property(screen, 'width', width);
      property(screen, 'height', height);
      property(window, 'orientation', 270);
      property(window, 'innerWidth', 669);
      property(window, 'innerHeight', 869);
      const mobile = environment({ ua: 'iPhone', ios: true });
      mobile.run();
      const root = document.documentElement;
      expect(root.dataset.hfSplashCanvas).toBe('window');
      for (const [w, h] of [[951, 669], [469, 669], [466, 678], [669, 951]]) {
        property(window, 'innerWidth', w);
        property(window, 'innerHeight', h);
        mobile.resize();
        expect(root.dataset.hfSplashCanvas).toBe('window');
        expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('');
        expect(root.style.getPropertyValue('--hf-splash-logo-size')).toBe('');
      }
    },
  );

  it('keeps the fixed-screen fallback when the display scale is different', () => {
    property(window, 'devicePixelRatio', 2);
    property(screen, 'width', 466);
    property(screen, 'height', 678);
    property(window, 'innerWidth', 382);
    property(window, 'innerHeight', 678);
    const mobile = environment({ ua: 'iPhone', ios: true });
    mobile.run();
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('678px');
    property(window, 'innerHeight', 380);
    mobile.resize();
    expect(root.dataset.hfSplashCanvas).toBe('screen');

    property(window, 'innerWidth', 669);
    property(window, 'innerHeight', 902);
    mobile.resize();
    expect(root.dataset.hfSplashCanvas).toBeUndefined();
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('');
    expect(root.style.getPropertyValue('--hf-splash-logo-size')).toBe('');

    property(screen, 'width', 669);
    property(screen, 'height', 951);
    mobile.resize();
    expect(root.dataset.hfSplashCanvas).toBe('screen');
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('951px');
    expect(root.style.getPropertyValue('--hf-splash-logo-size')).toBe('147.18px');

    property(window, 'innerWidth', 382);
    property(window, 'innerHeight', 678);
    mobile.resize();
    expect(root.dataset.hfSplashCanvas).toBeUndefined();
    property(screen, 'width', 466);
    property(screen, 'height', 678);
    mobile.resize();
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('678px');
  });

  it('keeps a windowed iPad splash on its own canvas until the window fills the display', () => {
    property(screen, 'width', 820);
    property(screen, 'height', 1180);
    property(window, 'innerWidth', 410);
    property(window, 'innerHeight', 1156);
    const tablet = environment({ ua: 'Macintosh', platform: 'MacIntel', touch: 5, ios: true });
    tablet.run();
    const root = document.documentElement;
    expect(root.dataset.hfSplashCanvas).toBeUndefined();
    property(window, 'innerWidth', 820);
    tablet.resize();
    expect(root.dataset.hfSplashCanvas).toBe('screen');
    expect(root.style.getPropertyValue('--hf-splash-canvas-height')).toBe('1180px');
  });
});
