import { emitRuntimeEvent } from './events.js';
import { getHomeframeRootStyle } from './style-store.js';

export type KeyboardPhase = 'closed' | 'opening' | 'open' | 'closing';
export type DisplayMode =
  | 'standalone'
  | 'fullscreen'
  | 'minimal-ui'
  | 'browser'
  | 'unknown';

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface HomeframeViewportSnapshot {
  width: number;
  height: number;
  x: number;
  y: number;
  /** Layout-viewport pan that iOS may apply independently of offsetTop. */
  pageTop: number;
  stableWidth: number;
  stableHeight: number;
  scale: number;
  orientation: 'portrait' | 'landscape';
  safeArea: SafeAreaInsets;
  keyboard: {
    phase: KeyboardPhase;
    height: number;
    source: 'virtual-keyboard' | 'visual-viewport' | 'none';
  };
  displayMode: DisplayMode;
  revision: number;
}

export interface ViewportRuntimeOptions {
  keyboardThresholdPx?: number;
  keyboardThresholdRatio?: number;
  inputZoomMinimumPx?: number;
  strictInputZoom?: boolean;
  settleDelaysMs?: number[];
  /** Hold the document and internal scroller steady after viewport activity. */
  keyboardStabilizationMs?: number;
  /** Whether Homeframe paints an app-colored layer beneath the software keyboard. */
  keyboardOcclusion?: 'opaque' | 'transparent';
  /** Scroll the active AppScrollView to top when app-owned header chrome is tapped. */
  topTapToTop?: boolean;
}

interface VirtualKeyboardLike extends EventTarget {
  boundingRect?: DOMRectReadOnly;
  overlaysContent?: boolean;
}

interface NavigatorWithVirtualKeyboard extends Navigator {
  virtualKeyboard?: VirtualKeyboardLike;
  standalone?: boolean;
}

interface EditableScrollDrag {
  identifier: number;
  startX: number;
  startY: number;
  startScrollTop: number;
  scroller: HTMLElement | null;
  editable: HTMLElement;
  dragging: boolean;
}

interface EditablePointerTap {
  pointerId: number;
  startX: number;
  startY: number;
  editable: HTMLElement;
  cancelled: boolean;
}

type KeyboardTarget = 'none' | 'content' | 'dock';
type KeyboardMotion = 'idle' | 'tracking' | 'fallback';

const DOCK_KEYBOARD_TARGET_SELECTOR = [
  '[data-hf-dock]',
  '[data-hf-viewport-attachment][data-hf-attachment-anchor="dock"]',
].join(', ');
const KEYBOARD_SURFACE_SELECTOR = '[data-hf-keyboard-surface]';
const KEYBOARD_SCROLL_SELECTOR = '[data-hf-keyboard-scroll]';
/** Longest residual keyboard geometry accepted after editable focus is gone. */
const UNFOCUSED_KEYBOARD_LIMIT_MS = 1_000;
/** Allow a few WebKit frames for a matching visual and layout width after a fold. */
const WIDTH_SETTLE_MS = 50;

const defaultViewport: HomeframeViewportSnapshot = {
  width: 0,
  height: 0,
  x: 0,
  y: 0,
  pageTop: 0,
  stableWidth: 0,
  stableHeight: 0,
  scale: 1,
  orientation: 'portrait',
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: { phase: 'closed', height: 0, source: 'none' },
  displayMode: 'unknown',
  revision: 0,
};

const editableSelector =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

export function isEditableElement(value: EventTarget | null): value is HTMLElement {
  return value instanceof HTMLElement && value.matches(editableSelector);
}

function needsKeyboardFocusGuard(value: EventTarget | null): value is HTMLElement {
  if (!isEditableElement(value) || value instanceof HTMLSelectElement) return false;
  return !(value instanceof HTMLInputElement)
    || !['date', 'datetime-local', 'month', 'time', 'week', 'color', 'file', 'range'].includes(value.type);
}

export function detectDisplayMode(): DisplayMode {
  if (typeof window === 'undefined') return 'unknown';
  for (const mode of ['fullscreen', 'standalone', 'minimal-ui'] as const) {
    if (window.matchMedia(`(display-mode: ${mode})`).matches) return mode;
  }
  if ((navigator as NavigatorWithVirtualKeyboard).standalone === true) return 'standalone';
  return 'browser';
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function bounded(value: number, fallback: number, maximum: number): number {
  return Number.isFinite(value) && value >= 0 && value <= maximum ? value : fallback;
}

function closeEnough(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.5;
}

export class ViewportController {
  private options: Required<ViewportRuntimeOptions>;
  private snapshot: HomeframeViewportSnapshot = defaultViewport;
  private listeners = new Set<() => void>();
  private abortController: AbortController | null = null;
  private safeAreaProbe: HTMLDivElement | null = null;
  private frameRequest = 0;
  private settleTimers = new Set<number>();
  private stableSamples = 0;
  private lastLayoutWidth = 0;
  private widthMismatchSince: number | null = null;
  private lastCandidate: Omit<HomeframeViewportSnapshot, 'revision'> | null = null;
  private focusedEditable: HTMLElement | null = null;
  private editableScrollDrag: EditableScrollDrag | null = null;
  private editablePointerTap: EditablePointerTap | null = null;
  private keyboardAnchor: { scroller: HTMLElement; scrollTop: number } | null = null;
  private keyboardTarget: KeyboardTarget = 'none';
  private keyboardMotion: KeyboardMotion = 'idle';
  private keyboardCorrectionFrame = 0;
  private keyboardCorrectionTimer = 0;
  private keyboardSettling = false;
  private userOwnsKeyboardScroll = false;
  private correctingKeyboardScroll = false;
  /** When an unfocused page first reported residual keyboard geometry. */
  private unfocusedKeyboardSince = 0;
  private unfocusedKeyboardTimer = 0;
  /** Native points exposed by an edge-to-edge standalone scene but omitted
   * from WebKit's closed visual/layout viewport. */
  private installedFrameInset = 0;

  constructor(options: ViewportRuntimeOptions = {}) {
    this.options = {
      keyboardThresholdPx: options.keyboardThresholdPx ?? 120,
      keyboardThresholdRatio: options.keyboardThresholdRatio ?? 0.18,
      inputZoomMinimumPx: options.inputZoomMinimumPx ?? 16,
      strictInputZoom: options.strictInputZoom ?? false,
      settleDelaysMs: options.settleDelaysMs ?? [50, 150, 320],
      keyboardStabilizationMs: options.keyboardStabilizationMs ?? 220,
      keyboardOcclusion: options.keyboardOcclusion ?? 'opaque',
      topTapToTop: options.topTapToTop ?? true,
    };
  }

  getSnapshot = (): HomeframeViewportSnapshot => this.snapshot;

  getServerSnapshot = (): HomeframeViewportSnapshot => defaultViewport;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start(): () => void {
    if (typeof window === 'undefined') return () => undefined;
    if (this.abortController) return () => this.stop();

    this.abortController = new AbortController();
    const { signal } = this.abortController;
    const root = document.documentElement;
    // The inline bootstrap owns viewport variables only until the full
    // controller starts. This lifetime claim is intentionally not released on
    // stop: bootstrap listeners remain installed for the document lifetime and
    // must never race a restarted React/runtime tree (including StrictMode,
    // hot updates, and service-worker bundle replacement).
    root.dataset.hfViewportOwner = 'runtime';
    root.dataset.hfKeyboardOcclusion = this.options.keyboardOcclusion;
    this.createSafeAreaProbe();

    const schedule = () => this.scheduleMeasure();
    // A Split View side swap can leave both viewports unchanged while the
    // status indicators move into or out of this pane. The fixed probe's
    // content box tracks the insets even if WebKit sends no resize event.
    if (this.isIosStandalone() && this.safeAreaProbe && typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(schedule);
      observer.observe(this.safeAreaProbe);
      signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }
    const scheduleKeyboardViewportChange = () => {
      this.scheduleMeasure();
      // VisualViewport emits scroll/resize events during an ordinary finger
      // drag while the keyboard is open. Once that gesture has transferred
      // the route scroller to the user, restarting focus settlement here
      // would revoke ownership and restore the old keyboard anchor on the
      // next animation frame, visibly fighting the native scroll.
      if (!this.userOwnsKeyboardScroll
        && (this.focusedEditable || this.snapshot.keyboard.phase !== 'closed')) {
        this.beginKeyboardSettlement();
      }
    };
    window.addEventListener('resize', schedule, { signal });
    window.addEventListener('orientationchange', () => this.invalidateStableSize(), {
      signal,
    });
    window.addEventListener('pageshow', () => this.scheduleSettle(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.suspendKeyboard();
      this.scheduleSettle();
    }, { signal });
    window.addEventListener('pagehide', () => this.suspendKeyboard(), { signal });
    window.addEventListener('scroll', () => {
      this.correctWindowScroll();
      schedule();
    }, { signal, passive: true });

    window.visualViewport?.addEventListener('resize', scheduleKeyboardViewportChange, { signal });
    window.visualViewport?.addEventListener('scroll', scheduleKeyboardViewportChange, { signal });

    const virtualKeyboard = (navigator as NavigatorWithVirtualKeyboard).virtualKeyboard;
    virtualKeyboard?.addEventListener('geometrychange', schedule, { signal });

    // WebKit starts its implicit input-focus work before `click`, which is too
    // late to prevent the standalone layout viewport from panning. Claim the
    // initial touch now; touchend below focuses only completed taps, so a drag
    // beginning on a field still scrolls instead of opening the keyboard.
    document.addEventListener('pointerdown', (event) => {
      if (!needsKeyboardFocusGuard(event.target)
        || document.activeElement === event.target
        || (event.pointerType !== 'touch' && event.pointerType !== 'pen')) return;
      this.captureKeyboardAnchor(event.target);
      this.beginKeyboardSettlement();
      this.editablePointerTap = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        editable: event.target,
        cancelled: false,
      };
      event.preventDefault();
    }, { signal, capture: true, passive: false });

    // On iOS a prevented pointerdown can suppress the compatibility click.
    // Complete the focus transfer on pointerup as well as touchend so a dock
    // field never needs a second tap, while still cancelling for a real drag.
    document.addEventListener('pointermove', (event) => {
      const tap = this.editablePointerTap;
      if (!tap || tap.pointerId !== event.pointerId) return;
      if (Math.hypot(event.clientX - tap.startX, event.clientY - tap.startY) > 8) {
        tap.cancelled = true;
      }
    }, { signal, capture: true, passive: true });
    document.addEventListener('pointerup', (event) => {
      const tap = this.editablePointerTap;
      if (!tap || tap.pointerId !== event.pointerId) return;
      this.editablePointerTap = null;
      if (!tap.cancelled) this.focusEditable(tap.editable);
    }, { signal, capture: true });
    document.addEventListener('pointercancel', (event) => {
      if (this.editablePointerTap?.pointerId === event.pointerId) {
        this.editablePointerTap = null;
      }
    }, { signal, capture: true });

    // Once an inactive editable's native touch action is claimed, explicitly
    // transfer vertical movement to the application scroller. This applies to
    // route fields and dock fields alike and preserves the tap-versus-scroll
    // distinction while suppressing WebKit's automatic focus pan.
    document.addEventListener('touchstart', (event) => {
      if (!needsKeyboardFocusGuard(event.target)
        || document.activeElement === event.target
        || event.touches.length !== 1) return;
      const scroller = this.primaryScroller(event.target);
      const touch = event.touches[0];
      if (!touch) return;
      event.preventDefault();
      this.captureKeyboardAnchor(event.target);
      this.beginKeyboardSettlement();
      this.editableScrollDrag = {
        identifier: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        startScrollTop: scroller?.scrollTop ?? 0,
        scroller,
        editable: event.target,
        dragging: false,
      };
    }, { signal, capture: true, passive: false });

    document.addEventListener('touchmove', (event) => {
      const drag = this.editableScrollDrag;
      if (!drag) return;
      const touch = [...event.touches].find(candidate => candidate.identifier === drag.identifier);
      if (!touch) return;
      const deltaX = touch.clientX - drag.startX;
      const deltaY = touch.clientY - drag.startY;
      if (!drag.dragging) {
        if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 8) {
          this.editableScrollDrag = null;
          return;
        }
        if (Math.abs(deltaY) <= 8) return;
        drag.dragging = true;
        this.userOwnsKeyboardScroll = true;
        this.keyboardSettling = false;
        this.stopKeyboardCorrection();
      }
      event.preventDefault();
      if (drag.scroller) {
        drag.scroller.scrollTop = drag.startScrollTop - deltaY;
        drag.scroller.dispatchEvent(new Event('scroll'));
      }
    }, { signal, capture: true, passive: false });

    const finishEditableScrollDrag = (event: TouchEvent) => {
      const drag = this.editableScrollDrag;
      this.editableScrollDrag = null;
      if (!drag || drag.dragging || event.type === 'touchcancel'
        || !drag.editable.isConnected) return;
      this.captureKeyboardAnchor(drag.editable);
      this.beginKeyboardSettlement();
      this.focusEditable(drag.editable);
    };
    document.addEventListener('touchend', finishEditableScrollDrag, { signal, capture: true });
    document.addEventListener('touchcancel', finishEditableScrollDrag, { signal, capture: true });

    // A click is emitted for an intentional tap but suppressed after a scroll
    // gesture. Focusing here (before WebKit's default click action) prevents
    // its layout-viewport pan without making fields grab focus on touch-down.
    document.addEventListener('click', (event) => {
      if (!isEditableElement(event.target) || document.activeElement === event.target) return;
      this.captureKeyboardAnchor(event.target);
      this.focusEditable(event.target);
    }, { signal, capture: true });

    document.addEventListener('focusin', (event) => {
      if (!isEditableElement(event.target)) return;
      this.focusedEditable = event.target;
      const keyboardTarget = event.target.closest(DOCK_KEYBOARD_TARGET_SELECTOR) ? 'dock' : 'content';
      this.setKeyboardTarget(keyboardTarget);
      if (keyboardTarget === 'content') this.keyboardAnchor = null;
      // A pointer/click guard captures the pre-focus position. WebKit may move
      // the internal scroller synchronously during focus even with
      // `preventScroll`; never replace that good anchor with the moved value.
      // Programmatic focus still gets an anchor through this fallback.
      if (!this.keyboardAnchor) this.captureKeyboardAnchor(event.target);
      this.beginKeyboardSettlement();
      this.auditFocusedElement(event.target);
      this.scheduleSettle();
    }, { signal });

    document.addEventListener('focusout', () => {
      queueMicrotask(() => {
        if (signal.aborted) return;
        this.focusedEditable = isEditableElement(document.activeElement)
          ? document.activeElement
          : null;
        if (this.focusedEditable) {
          this.setKeyboardTarget(this.focusedEditable.closest(DOCK_KEYBOARD_TARGET_SELECTOR) ? 'dock' : 'content');
        } else if (this.snapshot.keyboard.phase === 'closed') {
          this.setKeyboardTarget('none');
        }
        this.beginKeyboardSettlement();
        this.scheduleSettle();
      });
    }, { signal });

    const takeKeyboardScrollControl = (event: Event) => {
      // The opening touch is still owned by the focus guard above. A real drag
      // transfers ownership in touchmove; releasing a tap focuses manually.
      if ((event.type === 'pointerdown' || event.type === 'touchstart')
        && needsKeyboardFocusGuard(event.target)
        && document.activeElement !== event.target
        && this.snapshot.keyboard.phase === 'closed') return;
      if (!this.keyboardSettling && this.snapshot.keyboard.phase === 'closed') return;
      this.userOwnsKeyboardScroll = true;
      this.keyboardSettling = false;
      this.rememberKeyboardScroll();
      this.stopKeyboardCorrection();
    };
    document.addEventListener('pointerdown', takeKeyboardScrollControl, {
      signal,
      capture: true,
      passive: true,
    });
    document.addEventListener('touchstart', takeKeyboardScrollControl, {
      signal,
      capture: true,
      passive: true,
    });
    document.addEventListener('wheel', takeKeyboardScrollControl, {
      signal,
      capture: true,
      passive: true,
    });
    document.addEventListener('scroll', () => {
      if (this.correctingKeyboardScroll || (this.keyboardSettling && !this.userOwnsKeyboardScroll)) return;
      this.rememberKeyboardScroll();
    }, { signal, capture: true, passive: true });

    document.addEventListener('click', (event) => {
      if (!this.options.topTapToTop || !this.isIosStandalone() || this.focusedEditable
        || !(event.target instanceof Element)) return;
      if (!event.target.closest('[data-hf-header]')) return;
      if (event.target.closest(
        'a, button, input, textarea, select, [contenteditable]:not([contenteditable="false"])',
      )) return;
      this.scrollPrimaryViewToTop();
    }, { signal, capture: true });

    for (const mode of ['standalone', 'fullscreen', 'minimal-ui'] as const) {
      window.matchMedia(`(display-mode: ${mode})`).addEventListener('change', () => {
        this.invalidateStableSize();
      }, { signal });
    }

    this.measure(true);
    this.scheduleSettle();
    return () => this.stop();
  }

  stop(): void {
    this.abortController?.abort();
    this.abortController = null;
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    for (const timer of this.settleTimers) window.clearTimeout(timer);
    this.settleTimers.clear();
    this.safeAreaProbe?.remove();
    this.safeAreaProbe = null;
    this.editableScrollDrag = null;
    this.editablePointerTap = null;
    this.stopKeyboardCorrection();
    this.clearUnfocusedKeyboardTimer();
    this.keyboardAnchor = null;
    this.setKeyboardTarget('none');
    this.keyboardMotion = 'idle';
    document.documentElement.dataset.hfKeyboardMotion = this.keyboardMotion;
    delete document.documentElement.dataset.hfKeyboardOcclusion;
    this.keyboardSettling = false;
    this.userOwnsKeyboardScroll = false;
    this.installedFrameInset = 0;
    this.widthMismatchSince = null;
  }

  scheduleSettle(): void {
    this.scheduleMeasure();
    for (const delay of this.options.settleDelaysMs) {
      const timer = window.setTimeout(() => {
        this.settleTimers.delete(timer);
        this.scheduleMeasure();
      }, delay);
      this.settleTimers.add(timer);
    }
  }

  private scheduleMeasure(): void {
    if (this.frameRequest) return;
    this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = 0;
      this.measure(false);
    });
  }

  private invalidateStableSize(): void {
    this.snapshot = { ...this.snapshot, stableHeight: 0, stableWidth: 0 };
    this.installedFrameInset = 0;
    this.stableSamples = 0;
    this.lastCandidate = null;
    this.scheduleSettle();
  }

  private suspendKeyboard(): void {
    this.focusedEditable?.blur();
    this.focusedEditable = null;
    this.stopKeyboardCorrection();
    this.keyboardSettling = false;
    this.userOwnsKeyboardScroll = false;
    this.keyboardAnchor = null;
    this.setKeyboardTarget('none');
    this.keyboardMotion = 'idle';
    document.documentElement.dataset.hfKeyboardMotion = this.keyboardMotion;
    if (this.snapshot.keyboard.phase === 'closed') return;
    this.snapshot = {
      ...this.snapshot,
      keyboard: { phase: 'closed', height: 0, source: 'none' },
      revision: this.snapshot.revision + 1,
    };
    this.writeCss(this.snapshot);
    for (const listener of this.listeners) listener();
    emitRuntimeEvent('viewport-change', this.snapshot);
  }

  private createSafeAreaProbe(): void {
    const probe = document.createElement('div');
    probe.dataset.hfSafeAreaProbe = '';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = [
      'position:fixed',
      'inset:0',
      'visibility:hidden',
      'pointer-events:none',
      'padding-top:env(safe-area-inset-top,0px)',
      'padding-right:env(safe-area-inset-right,0px)',
      'padding-bottom:env(safe-area-inset-bottom,0px)',
      'padding-left:env(safe-area-inset-left,0px)',
    ].join(';');
    document.documentElement.append(probe);
    this.safeAreaProbe = probe;
  }

  private readSafeArea(): SafeAreaInsets {
    if (!this.safeAreaProbe) return { top: 0, right: 0, bottom: 0, left: 0 };
    const styles = getComputedStyle(this.safeAreaProbe);
    return {
      top: finite(Number.parseFloat(styles.paddingTop), 0),
      right: finite(Number.parseFloat(styles.paddingRight), 0),
      bottom: finite(Number.parseFloat(styles.paddingBottom), 0),
      left: finite(Number.parseFloat(styles.paddingLeft), 0),
    };
  }

  private readVirtualKeyboardHeight(): number {
    const rect = (navigator as NavigatorWithVirtualKeyboard).virtualKeyboard?.boundingRect;
    return finite(rect?.height ?? 0, 0);
  }

  private isIosStandalone(): boolean {
    return (navigator as NavigatorWithVirtualKeyboard).standalone === true;
  }

  private layoutViewportHeight(layoutHeight: number): number {
    return Math.max(layoutHeight, finite(window.innerHeight, layoutHeight));
  }

  private detectInstalledFrameInset(layoutHeight: number, safeAreaTop: number): number {
    /*
     * `screen.height` includes native UI that may sit outside the standalone
     * WebView. With an opaque iOS status bar, for example, a 874pt screen owns
     * an 812pt layout viewport. Using the screen height makes the shell 62px
     * too tall, pushes its dock offscreen, and prevents keyboard close
     * detection from ever matching the restored visual viewport.
     *
     * A `black-translucent` Home Screen app has the inverse WebKit quirk on
     * current iOS: the app surface begins at physical y=0, but the closed
     * layout viewport can remain shorter than the scene by exactly the top
     * safe-area inset. Only that measured equality authorizes use of the
     * larger screen height. This adapts to every iPhone safe area without
     * treating an opaque native status bar as app-owned space.
     */
    if (!this.isIosStandalone() || safeAreaTop <= 0) return 0;
    const layoutFrameHeight = this.layoutViewportHeight(layoutHeight);
    const screenHeight = finite(window.screen.height, layoutFrameHeight);
    const missingHeight = screenHeight - layoutFrameHeight;
    const tolerance = Math.max(1, safeAreaTop * 0.08);
    return missingHeight > 0
      && Math.abs(missingHeight - safeAreaTop) <= tolerance
      ? missingHeight
      : 0;
  }

  private readPageTop(layoutHeight?: number): number {
    if (!this.isIosStandalone()) return 0;
    const maximum = Math.max(1, layoutHeight ?? this.snapshot.stableHeight ?? window.innerHeight);
    return bounded(window.visualViewport?.pageTop ?? 0, 0, maximum);
  }

  private primaryScroller(element: HTMLElement): HTMLElement | null {
    const direct = element.closest<HTMLElement>(
      `${KEYBOARD_SCROLL_SELECTOR}, [data-hf-scroll-view]`,
    );
    if (direct) return direct;
    // A viewport-owned overlay must never transfer an editable drag to the
    // route scroller behind it. Surfaces can nominate their own scroll owner;
    // without one, native control scrolling remains local to the overlay.
    if (element.closest(KEYBOARD_SURFACE_SELECTOR)) return null;
    return element.closest<HTMLElement>('[data-hf-shell]')
      ?.querySelector<HTMLElement>('[data-hf-scroll-view]') ?? null;
  }

  private correctWindowScroll(): void {
    if (!this.userOwnsKeyboardScroll
      && window.scrollY !== 0
      && (window.visualViewport?.scale ?? 1) <= 1.01) {
      window.scrollTo(0, 0);
    }
  }

  private captureKeyboardAnchor(element: HTMLElement): void {
    // Dock controls should not move the route underneath them. Page controls,
    // however, must be allowed to scroll above the keyboard as it opens.
    if (!element.closest(DOCK_KEYBOARD_TARGET_SELECTOR)) {
      this.keyboardAnchor = null;
      return;
    }
    const scroller = this.primaryScroller(element);
    if (!scroller) return;
    this.keyboardAnchor = { scroller, scrollTop: scroller.scrollTop };
  }

  private rememberKeyboardScroll(): void {
    if (!this.keyboardAnchor) return;
    this.keyboardAnchor.scrollTop = this.keyboardAnchor.scroller.scrollTop;
  }

  private setKeyboardTarget(target: KeyboardTarget): void {
    const changed = this.keyboardTarget !== target;
    this.keyboardTarget = target;
    const root = document.documentElement;
    root.dataset.hfKeyboardTarget = target;
    getHomeframeRootStyle().setProperty(
      '--hf-dock-keyboard-offset',
      target === 'dock' ? `${Math.max(0, this.snapshot.keyboard.height)}px` : '0px',
    );
    // The target selects stable or visual shell geometry. Republish both
    // together so the shell height and keyboard overlap can never disagree.
    if (changed && this.abortController && this.snapshot.revision > 0) {
      this.writeCss(this.snapshot);
    }
  }

  private focusEditable(element: HTMLElement): void {
    if (!element.isConnected || document.activeElement === element) return;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const pageScroller = element.closest(DOCK_KEYBOARD_TARGET_SELECTOR)
      ? null
      : this.primaryScroller(element);
    const pageScrollTop = pageScroller?.scrollTop ?? 0;
    element.focus({ preventScroll: true });
    if (element instanceof HTMLInputElement
      && ['text', 'search', 'tel', 'url', 'password'].includes(element.type)) {
      const end = element.value.length;
      element.setSelectionRange(end, end);
    } else if (element instanceof HTMLTextAreaElement) {
      const end = element.value.length;
      element.setSelectionRange(end, end);
    }
    // Undo WebKit's synchronous internal focus pan. AppScrollView performs the
    // intentional reveal later, once real keyboard geometry is available.
    if (pageScroller && pageScroller.scrollTop !== pageScrollTop) {
      pageScroller.scrollTop = pageScrollTop;
    }
    if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
      window.scrollTo(scrollX, scrollY);
    }
  }

  private beginKeyboardSettlement(): void {
    if (!this.keyboardAnchor && this.focusedEditable) {
      this.captureKeyboardAnchor(this.focusedEditable);
    }
    this.keyboardSettling = true;
    this.userOwnsKeyboardScroll = false;
    if (this.keyboardCorrectionTimer) window.clearTimeout(this.keyboardCorrectionTimer);
    this.keyboardCorrectionTimer = window.setTimeout(() => {
      this.keyboardCorrectionTimer = 0;
      this.keyboardSettling = false;
      if (this.keyboardCorrectionFrame) cancelAnimationFrame(this.keyboardCorrectionFrame);
      this.keyboardCorrectionFrame = 0;
      if (!this.focusedEditable && this.snapshot.keyboard.phase === 'closed') {
        this.keyboardAnchor = null;
      }
    }, this.options.keyboardStabilizationMs);
    if (!this.keyboardCorrectionFrame) {
      this.keyboardCorrectionFrame = requestAnimationFrame(() => this.correctKeyboardPan());
    }
  }

  private correctKeyboardPan(): void {
    this.keyboardCorrectionFrame = 0;
    if (!this.keyboardSettling) return;
    // WebKit does not guarantee a resize event for every painted keyboard
    // frame. Poll the live VisualViewport during settlement so the dock can
    // follow native geometry instead of replaying a guessed CSS animation.
    this.measure(false);
    if (!this.userOwnsKeyboardScroll && this.keyboardAnchor) {
      this.correctingKeyboardScroll = true;
      this.keyboardAnchor.scroller.scrollTop = this.keyboardAnchor.scrollTop;
      this.correctingKeyboardScroll = false;
    }
    if ((window.visualViewport?.scale ?? 1) <= 1.01) window.scrollTo(0, 0);
    getHomeframeRootStyle().setProperty(
      '--hf-layout-viewport-top',
      `${this.snapshot.keyboard.phase === 'closed' ? 0 : this.readPageTop()}px`,
    );
    this.keyboardCorrectionFrame = requestAnimationFrame(() => this.correctKeyboardPan());
  }

  private stopKeyboardCorrection(): void {
    if (this.keyboardCorrectionFrame) cancelAnimationFrame(this.keyboardCorrectionFrame);
    if (this.keyboardCorrectionTimer) window.clearTimeout(this.keyboardCorrectionTimer);
    this.keyboardCorrectionFrame = 0;
    this.keyboardCorrectionTimer = 0;
  }

  private clearUnfocusedKeyboardTimer(): void {
    if (this.unfocusedKeyboardTimer) window.clearTimeout(this.unfocusedKeyboardTimer);
    this.unfocusedKeyboardTimer = 0;
  }

  private activeScrollView(): HTMLElement | null {
    return document.querySelector<HTMLElement>(
      '[data-hf-viewport]:not([data-hf-edge-preview-content]) [data-hf-scroll-view]',
    ) ?? document.querySelector<HTMLElement>('[data-hf-scroll-view]');
  }

  private scrollPrimaryViewToTop(): void {
    const scroller = this.activeScrollView();
    if (!scroller || scroller.scrollTop <= 0) return;
    if (typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      scroller.scrollTop = 0;
    }
    emitRuntimeEvent('scroll-to-top', { source: 'app-header' });
  }

  private measure(force: boolean): void {
    const visual = window.visualViewport;
    const layoutWidth = document.documentElement.clientWidth || window.innerWidth;
    const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
    const previousWidth = this.snapshot.width || layoutWidth;
    const previousHeight = this.snapshot.height || layoutHeight;
    const width = bounded(visual?.width ?? layoutWidth, previousWidth, Math.max(1, layoutWidth * 2));
    const height = bounded(visual?.height ?? layoutHeight, previousHeight, Math.max(1, layoutHeight * 2));
    const x = bounded(visual?.offsetLeft ?? 0, this.snapshot.x, Math.max(1, layoutWidth));
    const y = bounded(visual?.offsetTop ?? 0, this.snapshot.y, Math.max(1, layoutHeight));
    const pageTop = this.readPageTop(layoutHeight);
    const scale = bounded(visual?.scale ?? 1, this.snapshot.scale || 1, 10) || 1;
    const layoutWidthChanged = Math.abs(layoutWidth - this.lastLayoutWidth) > 1;
    const widthsMatch = Math.abs(layoutWidth - width) <= 1;
    // WebKit may resize the layout and visual viewports in different frames.
    // Mixing their heights would briefly lift or drop a focused composer.
    // Bound the wait in case an unzoomed view really has different widths.
    if (!force && this.isIosStandalone() && scale === 1 && !widthsMatch
      && (this.focusedEditable || this.snapshot.keyboard.phase !== 'closed')
      && (layoutWidthChanged || Math.abs(width - previousWidth) > 1)) {
      this.widthMismatchSince ??= performance.now();
      if (performance.now() - this.widthMismatchSince < WIDTH_SETTLE_MS) {
        this.scheduleMeasure();
        return;
      }
    }
    this.widthMismatchSince = null;
    this.lastLayoutWidth = layoutWidth;

    // Keyboard shrinkage can make the visual viewport wider than it is tall in
    // portrait. Orientation belongs to the stable layout viewport, not that
    // transient visible rectangle.
    const orientation = layoutWidth > layoutHeight ? 'landscape' as const : 'portrait' as const;
    const displayMode = detectDisplayMode();
    const rawSafeArea = this.readSafeArea();

    let stableWidth = this.snapshot.stableWidth;
    let stableHeight = this.snapshot.stableHeight;
    // Folding and resizing a split view can change both dimensions without
    // rotating. Rebase before inferring a keyboard from the old screen's
    // height. If the visual viewport arrived late, discard the interim baseline
    // once both widths agree.
    const viewportIdentityChanged = this.snapshot.revision > 0
      && (orientation !== this.snapshot.orientation
        || displayMode !== this.snapshot.displayMode
        || layoutWidthChanged
        || (widthsMatch && scale === 1 && Math.abs(layoutWidth - stableWidth) > 1));
    if (viewportIdentityChanged) {
      stableWidth = 0;
      stableHeight = 0;
      this.stableSamples = 0;
      this.lastCandidate = null;
      this.installedFrameInset = 0;
    }
    // WebKit can initially expose only the content frame of a translucent
    // standalone scene and then expand the layout viewport to the full screen.
    // The inset describes the current layout frame, not a lifetime maximum:
    // retaining the startup value after that expansion double-counts safeTop
    // and pushes bottom UI below the physical screen.
    this.installedFrameInset = this.detectInstalledFrameInset(
      layoutHeight,
      rawSafeArea.top,
    );
    const physicalFrameHeight = this.layoutViewportHeight(layoutHeight)
      + this.installedFrameInset;
    if (!stableWidth || !stableHeight) {
      stableWidth = Math.max(layoutWidth, width);
      stableHeight = Math.max(physicalFrameHeight, height + y);
    }

    const virtualKeyboardHeight = Math.min(this.readVirtualKeyboardHeight(), stableHeight);
    const closedVisualBottom = Math.max(1, stableHeight - this.installedFrameInset);
    const visualKeyboardHeight = Math.max(0, stableHeight - (height + y));
    const visualKeyboardReduction = Math.max(0, closedVisualBottom - (height + y));
    const threshold = Math.min(
      this.options.keyboardThresholdPx,
      stableHeight * this.options.keyboardThresholdRatio,
    );
    const previousOpen = this.snapshot.keyboard.phase === 'open'
      || this.snapshot.keyboard.phase === 'opening';
    const previousActive = this.snapshot.keyboard.phase !== 'closed';
    const visualKeyboardCapable = this.isIosStandalone()
      || navigator.maxTouchPoints > 0
      || window.matchMedia?.('(pointer: coarse)').matches === true;
    const meaningfulVisualReduction = visualKeyboardReduction >= threshold && scale <= 1.01;
    const movingVisualReduction = visualKeyboardReduction > 1 && scale <= 1.01;
    const inferredOpen = visualKeyboardCapable
      && Boolean(this.focusedEditable)
      && (meaningfulVisualReduction || (this.keyboardSettling && movingVisualReduction));
    // After blur, WebKit can retain the old visual viewport for several frames.
    // Keep publishing that geometry as `closing` so an avoid dock follows the
    // keyboard instead of falling to the physical bottom prematurely.
    const inferredClosing = visualKeyboardCapable
      && !this.focusedEditable
      && previousActive
      && movingVisualReduction;
    const hasVirtualKeyboard = virtualKeyboardHeight > 0
      && (Boolean(this.focusedEditable) || previousActive);
    let keyboardHeight = hasVirtualKeyboard
      ? virtualKeyboardHeight
      : inferredOpen || inferredClosing ? visualKeyboardHeight : 0;
    let keyboardSource = hasVirtualKeyboard
      ? 'virtual-keyboard' as const
      : inferredOpen || inferredClosing ? 'visual-viewport' as const : 'none' as const;

    // Without an editable, keyboard geometry can only be a closing animation.
    // WebKit sometimes leaves the visual viewport reduced after the keyboard
    // has gone; following that indefinitely keeps the opaque keyboard mask up
    // as a blank band over the page. Bound the residual to a closing window.
    if (keyboardHeight > 0 && !this.focusedEditable && previousActive) {
      const now = performance.now();
      if (!this.unfocusedKeyboardSince) {
        this.unfocusedKeyboardSince = now;
        this.clearUnfocusedKeyboardTimer();
        this.unfocusedKeyboardTimer = window.setTimeout(() => {
          this.unfocusedKeyboardTimer = 0;
          this.scheduleMeasure();
        }, UNFOCUSED_KEYBOARD_LIMIT_MS + 20);
      }
      if (now - this.unfocusedKeyboardSince >= UNFOCUSED_KEYBOARD_LIMIT_MS) {
        keyboardHeight = 0;
        keyboardSource = 'none';
      }
    } else if (this.focusedEditable || keyboardHeight === 0) {
      this.unfocusedKeyboardSince = 0;
      this.clearUnfocusedKeyboardTimer();
    }
    const residualExpired = keyboardHeight === 0 && this.unfocusedKeyboardSince > 0;

    let keyboardPhase: KeyboardPhase;
    if (keyboardHeight > 0) {
      if (!this.focusedEditable) keyboardPhase = 'closing';
      else keyboardPhase = previousOpen && closeEnough(keyboardHeight, this.snapshot.keyboard.height)
          ? 'open'
          : 'opening';
    } else if (residualExpired) {
      keyboardPhase = 'closed';
    } else {
      keyboardPhase = previousOpen || this.snapshot.keyboard.phase === 'closing'
        ? 'closing'
        : 'closed';
      if (keyboardPhase === 'closing' && closeEnough(height + y, closedVisualBottom)) {
        keyboardPhase = 'closed';
      }
    }

    if (keyboardPhase === 'closed' && scale <= 1.01) {
      stableWidth = Math.max(width + x, layoutWidth);
      stableHeight = Math.max(height + y + this.installedFrameInset, physicalFrameHeight);
    }

    const candidate = {
      width,
      height,
      x,
      y,
      pageTop,
      stableWidth,
      stableHeight,
      scale,
      orientation,
      safeArea: {
        top: Math.min(rawSafeArea.top, stableHeight / 2),
        right: Math.min(rawSafeArea.right, stableWidth / 2),
        bottom: Math.min(rawSafeArea.bottom, stableHeight / 2),
        left: Math.min(rawSafeArea.left, stableWidth / 2),
      },
      keyboard: {
        phase: keyboardPhase,
        height: keyboardHeight,
        source: keyboardSource,
      },
      displayMode,
    };

    if (this.lastCandidate
      && closeEnough(this.lastCandidate.width, candidate.width)
      && closeEnough(this.lastCandidate.height, candidate.height)
      && closeEnough(this.lastCandidate.y, candidate.y)
      && closeEnough(this.lastCandidate.pageTop, candidate.pageTop)
      && closeEnough(this.lastCandidate.keyboard.height, candidate.keyboard.height)) {
      this.stableSamples += 1;
    } else {
      this.stableSamples = 0;
    }
    this.lastCandidate = candidate;

    if (keyboardPhase === 'opening' && this.stableSamples >= 1) {
      candidate.keyboard.phase = 'open';
    } else if (keyboardPhase === 'closing'
      && keyboardHeight === 0
      && closeEnough(height + y, stableHeight - this.installedFrameInset)
      && this.stableSamples >= 1) {
      candidate.keyboard.phase = 'closed';
    }

    const serializedPrevious = JSON.stringify({ ...this.snapshot, revision: 0 });
    const serializedNext = JSON.stringify({ ...candidate, revision: 0 });
    if (!force && serializedPrevious === serializedNext) return;

    const keyboardDelta = Math.abs(candidate.keyboard.height - this.snapshot.keyboard.height);
    if (keyboardDelta > 0.5) {
      const geometryDriven = candidate.keyboard.source !== 'none'
        || this.snapshot.keyboard.source !== 'none';
      const maximumTrackingStep = Math.max(40, stableHeight * 0.08);
      // Follow native intermediate frames directly. If WebKit skips the
      // opening frames and publishes the final keyboard geometry in one large
      // jump, let the dock replay that opening through Homeframe's curve so it
      // visibly travels with the keyboard instead of teleporting. Closing is
      // always painted immediately: easing a skipped closing jump makes the
      // attachment trail a keyboard that is already gone.
      const skippedOpeningFrames = candidate.keyboard.phase === 'opening'
        && keyboardDelta > maximumTrackingStep;
      this.keyboardMotion = geometryDriven && !skippedOpeningFrames
        ? 'tracking'
        : 'fallback';
    }
    this.snapshot = { ...candidate, revision: this.snapshot.revision + 1 };
    if (this.snapshot.keyboard.phase === 'closed' && !this.focusedEditable) {
      this.keyboardTarget = 'none';
    }
    this.writeCss(this.snapshot);
    for (const listener of this.listeners) listener();
    emitRuntimeEvent('viewport-change', this.snapshot);
  }

  private writeCss(snapshot: HomeframeViewportSnapshot): void {
    const root = document.documentElement;
    const style = getHomeframeRootStyle();
    const px = (value: number) => `${Math.max(0, value)}px`;
    style.setProperty('--hf-viewport-width', px(snapshot.width));
    style.setProperty('--hf-viewport-height', px(snapshot.height));
    style.setProperty('--hf-viewport-x', px(snapshot.x));
    style.setProperty('--hf-viewport-y', px(snapshot.y));
    style.setProperty(
      '--hf-layout-viewport-top',
      px(this.isIosStandalone() && snapshot.keyboard.phase !== 'closed' ? snapshot.pageTop : 0),
    );
    const visualRight = snapshot.x + snapshot.width;
    const visualBottom = snapshot.y + snapshot.height;
    // Installed apps keep their shell rectangle stable across keyboard
    // changes. A browser tab must do the same while a dock-owned field has
    // the keyboard: the manual navigation dock belongs to the stable layout
    // viewport (and is covered by the keyboard), while its avoiding attachment
    // follows VisualViewport. Shrinking the shell in that state makes mobile
    // Safari lift the navigation row above the keyboard and place it on top of
    // the attachment.
    const useStableInstalledGeometry = snapshot.displayMode !== 'browser'
      && snapshot.displayMode !== 'unknown';
    const useStableDockGeometry = this.keyboardTarget === 'dock';
    const useStableShellGeometry = useStableInstalledGeometry || useStableDockGeometry;
    style.setProperty(
      '--hf-shell-width',
      px(useStableShellGeometry ? Math.max(snapshot.stableWidth, visualRight) : visualRight),
    );
    style.setProperty(
      '--hf-shell-height',
      px(useStableShellGeometry ? Math.max(snapshot.stableHeight, visualBottom) : visualBottom),
    );
    // The part of the shell the keyboard actually covers. A stable shell keeps
    // its full height, so the keyboard covers its bottom. A visual (browser
    // tab) shell already ends at the keyboard; subtracting the keyboard again
    // painted the opaque keyboard mask and scroll spacer over visible content.
    style.setProperty(
      '--hf-keyboard-overlap',
      px(useStableShellGeometry ? snapshot.keyboard.height : 0),
    );
    style.setProperty('--hf-stable-width', px(snapshot.stableWidth));
    style.setProperty('--hf-stable-height', px(snapshot.stableHeight));
    style.setProperty('--hf-safe-top', px(snapshot.safeArea.top));
    style.setProperty('--hf-safe-right', px(snapshot.safeArea.right));
    style.setProperty('--hf-safe-bottom', px(snapshot.safeArea.bottom));
    style.setProperty('--hf-safe-left', px(snapshot.safeArea.left));
    style.setProperty(
      '--hf-effective-safe-bottom',
      px(snapshot.safeArea.bottom - snapshot.keyboard.height),
    );
    style.setProperty('--hf-keyboard-height', px(snapshot.keyboard.height));
    style.setProperty(
      '--hf-dock-keyboard-offset',
      this.keyboardTarget === 'dock' ? px(snapshot.keyboard.height) : '0px',
    );
    style.setProperty(
      '--hf-input-min-font-size',
      px(this.options.inputZoomMinimumPx / Math.min(Math.max(snapshot.scale, 0.1), 1)),
    );
    style.setProperty(
      '--hf-keyboard-open',
      snapshot.keyboard.phase === 'closed' ? '0' : '1',
    );
    root.dataset.hfKeyboard = snapshot.keyboard.phase;
    root.dataset.hfKeyboardTarget = this.keyboardTarget;
    root.dataset.hfKeyboardMotion = this.keyboardMotion;
    root.dataset.hfDisplayMode = snapshot.displayMode;
    root.dataset.hfOrientation = snapshot.orientation;
    root.dataset.hfIosStandalone = this.isIosStandalone() ? 'true' : 'false';
  }

  private auditFocusedElement(element: HTMLElement): void {
    const computedSize = Number.parseFloat(getComputedStyle(element).fontSize);
    const effectiveMinimum = this.options.inputZoomMinimumPx
      / Math.min(Math.max(this.snapshot.scale, 0.1), 1);
    if (computedSize >= effectiveMinimum) return;
    const detail = {
      element,
      computedSize,
      minimumSize: effectiveMinimum,
      selector: describeElement(element),
    };
    emitRuntimeEvent('input-zoom-risk', detail);
    const message = `[Homeframe HF_INPUT_ZOOM] ${detail.selector} has ${computedSize}px focused text; `
      + `use at least ${effectiveMinimum.toFixed(2)}px at the current viewport scale to prevent iOS focus zoom.`;
    if (this.options.strictInputZoom) throw new Error(message);
    console.error(message, element);
  }
}

function describeElement(element: HTMLElement): string {
  const id = element.id ? `#${CSS.escape(element.id)}` : '';
  const classes = [...element.classList].slice(0, 3).map((name) => `.${CSS.escape(name)}`).join('');
  return `${element.tagName.toLowerCase()}${id}${classes}`;
}

let defaultController: ViewportController | null = null;

export function getViewportController(options?: ViewportRuntimeOptions): ViewportController {
  defaultController ??= new ViewportController(options);
  return defaultController;
}
