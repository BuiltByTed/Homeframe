import type { HomeframeSplashConfig } from './types.js';

interface SplashPolicy {
  enabled: boolean;
  browserTabs: boolean;
  desktopApps: boolean;
  translucent: boolean;
}

/** Runs in the generated head bootstrap, before either splash can paint. */
function initializeSplash(policy: SplashPolicy, style: CSSStyleDeclaration): void {
  const root = document.documentElement;
  const nav = navigator as Navigator & { standalone?: boolean; userAgentData?: { mobile?: boolean } };
  const mobile = nav.standalone === true
    || /Android|iPhone|iPad|iPod/i.test(nav.userAgent)
    || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
    || nav.userAgentData?.mobile === true;
  const modes = ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay']
    .map((mode) => window.matchMedia?.(`(display-mode: ${mode})`));
  function updatePolicy(): void {
    const installed = nav.standalone === true || modes.some((mode) => mode?.matches);
    root.dataset.hfSplashEnabled = String(policy.enabled
      && (installed ? mobile || policy.desktopApps : policy.browserTabs));
  }
  const iPhone = /iPhone|iPod/i.test(nav.userAgent);
  const launchWidth = window.innerWidth;
  const launchDisplayWidth = screen.width;
  function updateGeometry(): void {
    if (nav.standalone !== true || policy.translucent) return;
    // iOS exposes physical orientation independently of a keyboard-reduced
    // viewport, which must not be mistaken for rotating the device.
    const angle = (window as Window & { orientation?: number }).orientation;
    const landscape = typeof angle === 'number'
      ? Math.abs(angle) % 180 === 90
      : window.matchMedia?.('(orientation: landscape)').matches;
    const shortEdge = Math.min(screen.width, screen.height);
    const longEdge = Math.max(screen.width, screen.height);
    const width = landscape ? longEdge : shortEdge;
    const height = landscape ? shortEdge : longEdge;
    // The native startup image is centered on the physical screen. An opaque
    // iOS status bar moves only the top edge of the WebView down; its bottom
    // edge stays on the physical screen bottom. Anchoring a screen-sized canvas
    // to the bottom of the layout viewport therefore centers the logo on the
    // physical screen with pure CSS, with no innerHeight snapshot, viewport
    // units, or resize event. Those can all be stale during a cold launch,
    // which is why measuring innerHeight here left the logo low on device.
    //
    // After an iPhone Duo display switch, screen can keep the previous
    // display's dimensions. Center in the current window until the display
    // and layout widths agree again. A height-only change (e.g. the keyboard)
    // or a stale initial viewport must leave the launch canvas alone.
    const matchesWidth = Math.abs(window.innerWidth - width) <= 1;
    const atLaunchWidth = window.innerWidth === launchWidth && screen.width === launchDisplayWidth;
    const fullScreen = width > 0 && height > 0 && (iPhone
      ? atLaunchWidth || matchesWidth
      : matchesWidth && window.innerHeight >= height * 0.75);
    if (fullScreen) {
      root.dataset.hfSplashCanvas = 'screen';
      style.setProperty('--hf-splash-canvas-height', `${height}px`);
      style.setProperty('--hf-splash-logo-size', `${shortEdge * 0.22}px`);
    } else {
      delete root.dataset.hfSplashCanvas;
      style.removeProperty('--hf-splash-canvas-height');
      style.removeProperty('--hf-splash-logo-size');
    }
  }
  updatePolicy();
  updateGeometry();
  for (const mode of modes) mode?.addEventListener?.('change', updatePolicy);
  window.addEventListener('resize', updateGeometry, { passive: true });
}

export function splashBootstrap(config: HomeframeSplashConfig | undefined): string {
  const policy: SplashPolicy = {
    enabled: config?.enabled !== false,
    browserTabs: config?.showInBrowserTabs === true,
    desktopApps: config?.showInDesktopApps === true,
    translucent: config?.appleStatusBarStyle === 'black-translucent',
  };
  return `(${initializeSplash.toString()})(${JSON.stringify(policy)},s);`;
}

export interface BootSplashMarkupOptions {
  inlineLogo: string;
  title: string | undefined;
  appName: string;
}

export function bootSplashMarkup({
  inlineLogo,
  title,
  appName,
}: BootSplashMarkupOptions): string {
  const resolvedTitle = title ?? appName;
  const label = resolvedTitle === '' ? '' : `<span>${escapeHtml(resolvedTitle)}</span>`;
  return `<div id="homeframe-boot-splash" aria-hidden="true"><img src="${escapeHtml(inlineLogo)}" alt="">${label}</div>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
