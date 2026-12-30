import {
  createContext,
  createElement,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ComponentPropsWithoutRef,
  type ElementType,
  type HTMLAttributes,
  type MutableRefObject,
  type ReactNode,
  type Ref,
  type UIEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { getHomeframeRootStyle, getViewportController } from '@builtbyted/runtime';
import { useHomeframe } from './context.js';
import { SidePanelLayout } from './side-panel.js';
import { publishModalState } from './modal-state.js';

type PolymorphicProps<T extends ElementType> = {
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

export function AppViewport<T extends ElementType = 'div'>({
  as,
  children,
  ...props
}: PolymorphicProps<T>) {
  const { config } = useHomeframe();
  return createElement(as ?? 'div', {
    ...props,
    'data-hf-viewport': '',
    'data-hf-selection': config.selection,
  }, children, createElement('div', { 'data-hf-portals': '', key: 'homeframe-portals' }));
}

export interface AppShellProps extends HTMLAttributes<HTMLDivElement> {
  /** One persistent SidePanel. Keep it mounted and toggle its open prop to preserve app/panel state. */
  sidePanel?: ReactNode;
  as?: ElementType;
  contentAs?: ElementType;
  /**
   * Marks an existing shell composition while the app places AppHeader,
   * AppScrollView, ViewportDock, and portal primitives itself. No empty or
   * duplicate convenience slots are generated in this mode.
   */
  manualComposition?: boolean;
  header?: ReactNode;
  /** Overlays the measured header while scroll content starts beneath it and can move behind it. */
  headerOverlay?: boolean;
  /** Viewport-attached content below the measured header; route content scrolls behind it. */
  headerAttachment?: ReactNode;
  /**
   * Primary navigation. Uses the mobile dock, a right rail on the iPhone
   * Duo cover, an outside rail in Split View, and the sidebar when fully
   * open. An explicit sidebar replaces this slot whenever it is docked.
   */
  navigation?: ReactNode;
  /** Persistent bottom content such as a composer, independent of navigation. */
  bottom?: ReactNode;
  /** Viewport-attached content above the measured bottom dock; route content scrolls behind it. */
  bottomAttachment?: ReactNode;
  /** Keyboard behavior for the bottom attachment. */
  bottomAttachmentKeyboard?: DockKeyboardPolicy;
  headerSafeArea?: boolean;
  bottomKeyboard?: DockKeyboardPolicy;
  /** Controls whether the bottom dock reserves a shell row or overlays content. */
  bottomPlacement?: DockPlacement;
  /** Enables the responsive desktop grid when provided. */
  sidebar?: ReactNode;
  /** Pinned action/account region at the bottom of the desktop sidebar. */
  sidebarFooter?: ReactNode;
  sidebarLabel?: string;
  sidebarMode?: AppSidebarMode;
  defaultSidebarMode?: AppSidebarMode;
  onSidebarModeChange?: (mode: AppSidebarMode) => void;
  /** Optional localStorage key for an uncontrolled sidebar mode. */
  sidebarStorageKey?: string;
  headerPlacement?: AppHeaderPlacement;
  /** Replaces the default menu button shown when the sidebar is fully hidden. */
  sidebarReveal?: ReactNode;
  /** Replaces the default mobile menu icon button. Pass false to render `AppSidebarTrigger` in your own header instead. */
  mobileSidebarTrigger?: ReactNode | false;
  /** Replaces the default close icon button inside the mobile flyout. Pass false to omit it. */
  mobileSidebarDismiss?: ReactNode | false;
  mobileSidebarOpen?: boolean;
  defaultMobileSidebarOpen?: boolean;
  onMobileSidebarOpenChange?: (open: boolean) => void;
  /** Closes the mobile flyout after an in-sidebar link is activated. */
  closeMobileSidebarOnNavigate?: boolean;
}

export type AppSidebarMode = 'expanded' | 'rail' | 'hidden';
export type AppHeaderPlacement = 'sidebar' | 'content' | 'full';

export interface AppSidebarController {
  mode: AppSidebarMode;
  setMode(mode: AppSidebarMode): void;
  cycleMode(): void;
  mobileOpen: boolean;
  openMobile(): void;
  closeMobile(): void;
  toggleMobile(): void;
  sidebarId?: string;
}

const AppSidebarContext = createContext<AppSidebarController | null>(null);

export function useAppSidebar(): AppSidebarController {
  return useContext(AppSidebarContext) ?? {
    mode: 'hidden',
    setMode: () => undefined,
    cycleMode: () => undefined,
    mobileOpen: false,
    openMobile: () => undefined,
    closeMobile: () => undefined,
    toggleMobile: () => undefined,
  };
}

function SidebarMenuIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function SidebarCloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/**
 * Toggles the mobile sidebar flyout. Without children it renders a styled
 * 44px menu icon; pass children to supply your own content and styling.
 * Inside an `AppShell` with a sidebar it is hidden at the desktop breakpoint,
 * where the sidebar is always on screen.
 */
export function AppSidebarTrigger({
  children,
  onClick,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const sidebar = useAppSidebar();
  return (
    <button
      type="button"
      {...props}
      data-hf-sidebar-trigger=""
      data-hf-sidebar-icon-button={children == null ? '' : undefined}
      aria-controls={props['aria-controls'] ?? sidebar.sidebarId}
      aria-expanded={sidebar.mobileOpen}
      aria-label={props['aria-label'] ?? (sidebar.mobileOpen ? 'Close navigation' : 'Open navigation')}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) sidebar.toggleMobile();
      }}
    >
      {children ?? <SidebarMenuIcon />}
    </button>
  );
}

/**
 * Closes the mobile sidebar flyout. Without children it renders a styled 44px
 * close icon; pass children to supply your own content and styling.
 */
export function AppSidebarDismiss({
  children,
  onClick,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const sidebar = useAppSidebar();
  return (
    <button
      type="button"
      {...props}
      data-hf-sidebar-dismiss=""
      data-hf-sidebar-icon-button={children == null ? '' : undefined}
      aria-label={props['aria-label'] ?? (children == null ? 'Close navigation' : undefined)}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) sidebar.closeMobile();
      }}
    >
      {children ?? <SidebarCloseIcon />}
    </button>
  );
}

export function AppSidebarLabel<T extends ElementType = 'span'>({
  as,
  ...props
}: PolymorphicProps<T>) {
  return createElement(as ?? 'span', { ...props, 'data-hf-sidebar-label': '' });
}

function readStoredSidebarMode(
  storageKey: string | undefined,
  fallback: AppSidebarMode,
): AppSidebarMode {
  if (!storageKey || typeof window === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === 'expanded' || stored === 'rail' || stored === 'hidden'
      ? stored
      : fallback;
  } catch {
    return fallback;
  }
}

export function AppShell({
  sidePanel,
  as = 'div',
  contentAs = 'main',
  manualComposition = false,
  header,
  headerOverlay = false,
  headerAttachment,
  navigation,
  bottom,
  bottomAttachment,
  bottomAttachmentKeyboard = 'avoid',
  headerSafeArea = true,
  bottomKeyboard,
  bottomPlacement = 'flow',
  sidebar,
  sidebarFooter,
  sidebarLabel = 'Primary navigation',
  sidebarMode,
  defaultSidebarMode = 'expanded',
  onSidebarModeChange,
  sidebarStorageKey,
  headerPlacement = 'full',
  sidebarReveal,
  mobileSidebarTrigger,
  mobileSidebarDismiss,
  mobileSidebarOpen,
  defaultMobileSidebarOpen = false,
  onMobileSidebarOpenChange,
  closeMobileSidebarOnNavigate = true,
  children,
  ...props
}: AppShellProps) {
  const { config } = useHomeframe();
  const dockPolicy = bottomKeyboard ?? config.bottomDock ?? 'avoid';
  const [uncontrolledMode, setUncontrolledMode] = useState(() =>
    readStoredSidebarMode(sidebarStorageKey, defaultSidebarMode));
  const mode = sidebarMode ?? uncontrolledMode;
  const [uncontrolledMobileOpen, setUncontrolledMobileOpen] = useState(defaultMobileSidebarOpen);
  const mobileOpen = mobileSidebarOpen ?? uncontrolledMobileOpen;
  const layout = useSyncExternalStore(
    subscribeToLayout,
    navigation == null ? readStandardLayout : readLayout,
    () => 'mobile' as const,
  );
  const hasRail = layout === 'right-rail' || layout === 'left-rail';
  const inner = layout === 'inner';
  const sidebarContent = sidebar ?? (inner ? navigation : null);
  const hasSidebar = sidebarContent != null && !hasRail;
  const mobileLayout = hasSidebar && !inner && layout !== 'desktop';
  const docked = hasSidebar && !mobileLayout;
  const bottomNavigation = !hasRail && !docked && navigation != null;
  const hasDock = bottomNavigation || bottom != null;
  const generatedSidebarId = useId();
  const sidebarId = `hf-sidebar-${generatedSidebarId.replaceAll(':', '')}`;
  const sidebarRef = useRef<HTMLElement>(null);
  const setMode = useCallback((next: AppSidebarMode) => {
    if (sidebarMode === undefined) setUncontrolledMode(next);
    if (sidebarStorageKey) {
      try { localStorage.setItem(sidebarStorageKey, next); }
      catch { /* Storage is optional; the live state remains usable. */ }
    }
    onSidebarModeChange?.(next);
  }, [onSidebarModeChange, sidebarMode, sidebarStorageKey]);
  const setMobileOpen = useCallback((next: boolean) => {
    if (mobileSidebarOpen === undefined) setUncontrolledMobileOpen(next);
    onMobileSidebarOpenChange?.(next);
  }, [mobileSidebarOpen, onMobileSidebarOpenChange]);
  const sidebarController = useMemo<AppSidebarController>(() => ({
    mode,
    setMode,
    cycleMode: () => setMode(mode === 'expanded' ? 'rail' : mode === 'rail' ? 'hidden' : 'expanded'),
    mobileOpen,
    openMobile: () => setMobileOpen(true),
    closeMobile: () => setMobileOpen(false),
    toggleMobile: () => setMobileOpen(!mobileOpen),
    sidebarId,
  }), [mobileOpen, mode, setMobileOpen, setMode, sidebarId]);
  const sidebarHidden = mobileLayout ? !mobileOpen : mode === 'hidden';

  useEffect(() => {
    if (!mobileLayout || !mobileOpen) return;
    const sidebarElement = sidebarRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableSelector = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const focusable = () => sidebarElement
      ? [...sidebarElement.querySelectorAll<HTMLElement>(focusableSelector)]
      : [];
    const focusFrame = requestAnimationFrame(() => (focusable()[0] ?? sidebarElement)?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        sidebarElement?.focus();
        return;
      }
      const first = items[0]!;
      const last = items.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [mobileLayout, mobileOpen, setMobileOpen]);

  if (manualComposition) {
    return (
      <AppSidebarContext.Provider value={sidebarController}>
        <SidePanelComposition panel={sidePanel}>{createElement(as, {
          ...props,
          'data-hf-shell': '',
          'data-hf-manual-composition': '',
          'data-hf-bottom-keyboard-policy': dockPolicy,
        }, children)}</SidePanelComposition>
      </AppSidebarContext.Provider>
    );
  }

  const shell = createElement(
    as,
    {
      ...props,
      'data-hf-shell': '',
      'data-hf-duo-layout': hasRail ? 'outer' : inner ? 'inner' : undefined,
      'data-hf-navigation-layout': navigation == null ? undefined
        : hasRail ? layout : docked ? 'sidebar' : 'bottom',
      'data-hf-desktop-layout': hasSidebar || undefined,
      'data-hf-sidebar-layout': hasSidebar ? docked ? 'docked' : 'flyout' : undefined,
      'data-hf-sidebar-mode': hasSidebar ? mode : undefined,
      'data-hf-header-placement': hasSidebar ? headerPlacement : undefined,
      'data-hf-header-overlay': headerOverlay || undefined,
      'data-hf-mobile-sidebar-open': mobileLayout ? String(mobileOpen) : undefined,
      'data-hf-has-mobile-sidebar-trigger': hasSidebar && mobileSidebarTrigger !== false ? 'true' : undefined,
      'data-hf-has-dock': String(hasDock),
      'data-hf-bottom-keyboard-policy': hasDock ? dockPolicy : undefined,
    },
    header == null && !hasSidebar
      ? <div />
      : <AppHeader safeArea={headerSafeArea}>{header}</AppHeader>,
    headerAttachment == null
      ? null
      : <ViewportAttachment anchor="header">{headerAttachment}</ViewportAttachment>,
    hasSidebar ? (
      <aside
        ref={sidebarRef}
        id={sidebarId}
        data-hf-sidebar=""
        role={mobileLayout ? 'dialog' : undefined}
        aria-label={sidebarLabel}
        aria-modal={mobileLayout && mobileOpen || undefined}
        aria-hidden={sidebarHidden || undefined}
        inert={sidebarHidden || undefined}
        tabIndex={mobileLayout ? -1 : undefined}
        onClick={(event) => {
          if (mobileLayout && closeMobileSidebarOnNavigate
            && event.target instanceof Element && event.target.closest('a[href]')) {
            setMobileOpen(false);
          }
        }}
      >
        {mobileSidebarDismiss === false ? null : (
          <div data-hf-mobile-sidebar-dismiss="">
            {mobileSidebarDismiss ?? <AppSidebarDismiss />}
          </div>
        )}
        <div data-hf-sidebar-content="">{sidebarContent}</div>
        {sidebarFooter == null ? null : <div data-hf-sidebar-footer="">{sidebarFooter}</div>}
      </aside>
    ) : null,
    createElement(contentAs, { 'data-hf-content': '' }, children),
    bottomAttachment == null
      ? null
      : <ViewportAttachment anchor="dock" keyboard={bottomAttachmentKeyboard}>
          {bottomAttachment}
        </ViewportAttachment>,
    hasDock ? (
      <ViewportDock keyboard={dockPolicy} placement={bottomPlacement}>
        {bottom}
        {bottomNavigation ? navigation : null}
      </ViewportDock>
    ) : null,
    hasRail ? <div data-hf-navigation-rail="">{navigation}</div> : null,
    docked && mode === 'hidden'
      ? <div data-hf-sidebar-reveal="">{sidebarReveal ?? (
          <button type="button" onClick={() => setMode('expanded')} aria-label="Show navigation">☰</button>
        )}</div>
      : null,
    hasSidebar && mobileSidebarTrigger !== false
      ? <div data-hf-mobile-sidebar-trigger="">{mobileSidebarTrigger ?? <AppSidebarTrigger />}</div>
      : null,
    mobileLayout && mobileOpen
      ? <div
          data-hf-mobile-sidebar-scrim=""
          aria-hidden="true"
          onPointerDown={() => setMobileOpen(false)}
        />
      : null,
  );
  return <AppSidebarContext.Provider value={sidebarController}>
    <SidePanelComposition panel={sidePanel}>{shell}</SidePanelComposition>
  </AppSidebarContext.Provider>;
}

function SidePanelComposition({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return panel == null ? children : <SidePanelLayout panel={panel}>{children}</SidePanelLayout>;
}

export type DuoLayout = 'outer' | 'inner';

function subscribeToLayout(notify: () => void) {
  // A late WebKit resize can expose the *previous* geometry only while
  // its listeners run. The viewport store may already hold the settled
  // dimensions and have no change to emit. Recheck once before paint and
  // observe the root for layout changes that arrive on a later frame.
  let pending: number | undefined;
  const checkLayout = () => {
    if (pending === undefined) {
      pending = requestAnimationFrame(() => {
        pending = undefined;
        notify();
      });
    }
    notify();
  };
  const root = new ResizeObserver(notify);
  root.observe(document.documentElement);
  const visual = window.visualViewport;
  window.addEventListener('resize', checkLayout);
  window.addEventListener('pageshow', checkLayout);
  window.addEventListener('orientationchange', checkLayout);
  visual?.addEventListener('resize', checkLayout);
  window.addEventListener('homeframe:viewport-change', notify);
  return () => {
    root.disconnect();
    if (pending !== undefined) cancelAnimationFrame(pending);
    window.removeEventListener('resize', checkLayout);
    window.removeEventListener('pageshow', checkLayout);
    window.removeEventListener('orientationchange', checkLayout);
    visual?.removeEventListener('resize', checkLayout);
    window.removeEventListener('homeframe:viewport-change', notify);
  };
}

function readDuoWindow(): DuoLayout | 'split' | null {
  if (typeof window === 'undefined'
    || (window.navigator as Navigator & { standalone?: boolean }).standalone !== true) return null;
  // Both fully open and fully closed report continuous posture. Read the
  // current layout window, never the transient keyboard/zoom dimensions.
  const width = document.documentElement.clientWidth || window.innerWidth;
  const height = document.documentElement.clientHeight || window.innerHeight;
  const short = Math.min(width, height);
  const long = Math.max(width, height);

  // A half-width pane is slightly wider and shorter than the 466×678 cover.
  if (width === 469 && height === 669) return 'split';

  // The Home Screen host can reserve an entire edge (82–84 CSS px)
  // outside the web view. That space is absent from the safe-area insets.
  // Allow it on either axis, including after returning from another app.
  if (short >= 570 && short <= 690 && long >= 840 && long <= 975) return 'inner';
  if (short >= 420 && short <= 480 && long >= 570 && long <= 700) return 'outer';
  if (short >= 380 && short <= 386 && long >= 640 && long <= 690) return 'outer';

  // Zoomed covers and narrower split windows can look like a 375×667
  // iPhone. Use either Duo screen only to disambiguate these cases.
  // screen can keep reporting the cover across an entire unfold.
  const screenShort = Math.min(window.screen.width, window.screen.height);
  const screenLong = Math.max(window.screen.width, window.screen.height);
  const duoScreen = (screenShort >= 450 && screenShort <= 480 && screenLong >= 650 && screenLong <= 700)
    || (screenShort >= 640 && screenShort <= 690 && screenLong >= 920 && screenLong <= 975);
  if (duoScreen) {
    if (short >= 360 && short <= 415 && long >= 550 && long <= 700) return 'outer';
    if (short >= 520 && short <= 690 && long >= 810 && long <= 975) return 'inner';
  }
  return null;
}

function readDuoLayout(): DuoLayout | null {
  const layout = readDuoWindow();
  return layout === 'split' ? 'outer' : layout;
}

/** Installed iOS window layout, not a hardware identifier. */
export function useDuoLayout(): DuoLayout | null {
  return useSyncExternalStore(subscribeToLayout, readDuoLayout, () => null);
}

function readStandardLayout() {
  return window.matchMedia('(max-width: 899px)').matches ? 'mobile' : 'desktop';
}

function readLayout() {
  const layout = readDuoWindow();
  // Both panes have identical window bounds. Only the right pane includes
  // the status indicators, and its safe inset can settle after the resize.
  if (layout === 'split') {
    return getViewportController().getSnapshot().safeArea.right === 0 ? 'left-rail' : 'right-rail';
  }
  return layout === 'outer' ? 'right-rail' : layout ?? readStandardLayout();
}

function useMeasuredCssVariable(variable: string): MutableRefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => getHomeframeRootStyle().setProperty(variable, `${element.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    // WebKit does not consistently deliver ResizeObserver entries when an
    // element's border box changes only because a root custom property used by
    // env(safe-area-inset-*) changed during standalone cold launch. The
    // viewport runtime has already committed those variables when it emits
    // this event, so remeasure every framework-owned region in that pass.
    window.addEventListener('homeframe:viewport-change', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('homeframe:viewport-change', update);
      getHomeframeRootStyle().setProperty(variable, '0px');
    };
  }, [variable]);
  return ref;
}

export interface AppHeaderProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  safeArea?: boolean;
  windowControlsOverlay?: boolean;
}

export const AppHeader = forwardRef<HTMLElement, AppHeaderProps>(function AppHeader({
  as = 'div',
  safeArea = true,
  windowControlsOverlay = false,
  ...props
}, forwardedRef) {
  const measuredRef = useMeasuredCssVariable('--hf-header-height');
  return createElement(as, {
      ...props,
      ref: (element: HTMLElement | null) => {
        measuredRef.current = element;
        assignRef(forwardedRef, element);
      },
      'data-hf-header': '',
      'data-safe-area': safeArea ? undefined : 'false',
      'data-window-controls-overlay': windowControlsOverlay || undefined,
    });
});

export function HomeframeWindowDragRegion<T extends ElementType = 'div'>({
  as,
  ...props
}: PolymorphicProps<T>) {
  return createElement(as ?? 'div', { ...props, 'data-hf-window-drag': '' });
}

/** `overlay` is retained as the legacy combined placement/policy value. */
export type DockKeyboardPolicy = 'avoid' | 'hide' | 'overlay' | 'manual';
export type DockPlacement = 'flow' | 'overlay';

export interface ViewportDockProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  keyboard?: DockKeyboardPolicy;
  /** Layout placement is independent from keyboard behavior. */
  placement?: DockPlacement;
}

export const ViewportDock = forwardRef<HTMLElement, ViewportDockProps>(function ViewportDock({
  as = 'div',
  keyboard = 'avoid',
  placement = 'flow',
  ...props
}, forwardedRef) {
  const measuredRef = useMeasuredCssVariable('--hf-bottom-height');
  return createElement(as, {
      ...props,
      ref: (element: HTMLElement | null) => {
        measuredRef.current = element;
        assignRef(forwardedRef, element);
      },
      'data-hf-dock': '',
      'data-hf-dock-placement': placement,
      'data-keyboard-policy': keyboard,
    });
});

export const KeyboardDock = ViewportDock;

export type ViewportAttachmentAnchor = 'header' | 'dock';

export interface ViewportAttachmentProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  /** The measured shell region this overlay follows. */
  anchor: ViewportAttachmentAnchor;
  /** Bottom attachments normally avoid the keyboard; header attachments remain stationary. */
  keyboard?: DockKeyboardPolicy;
}

/**
 * A measured, viewport-bound region that overlays route content immediately
 * below the header or above the bottom dock. Put one attachment at each edge
 * and compose multiple app-owned controls inside it as a stack.
 */
export const ViewportAttachment = forwardRef<HTMLElement, ViewportAttachmentProps>(
  function ViewportAttachment({
    as = 'div',
    anchor,
    keyboard = anchor === 'dock' ? 'avoid' : 'manual',
    ...props
  }, forwardedRef) {
    const measuredRef = useMeasuredCssVariable(
      anchor === 'header' ? '--hf-top-attachment-height' : '--hf-bottom-attachment-height',
    );
    return createElement(as, {
      ...props,
      ref: (element: HTMLElement | null) => {
        measuredRef.current = element;
        assignRef(forwardedRef, element);
      },
      'data-hf-viewport-attachment': '',
      'data-hf-attachment-anchor': anchor,
      'data-keyboard-policy': keyboard,
    });
  },
);

export interface AppScrollViewHandle {
  element: HTMLElement | null;
  scrollTo(options?: ScrollToOptions): void;
  reveal(element: Element): void;
}

export type AppScrollTarget =
  | { readonly type: 'position'; readonly top: number }
  | { readonly type: 'anchor'; readonly anchor: string; readonly offset: number };

export interface AppScrollViewProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  scrollKey?: string;
  navigationType?: 'back' | 'forward' | 'replace' | 'push' | 'reload' | 'unknown';
  scrollBehavior?: 'reset' | 'restore' | 'preserve';
  /** A URL-backed cold-launch target supplied by `useRouteScrollRestoration()`. */
  permalinkScroll?: AppScrollTarget | null;
  revealFocusedControl?: boolean;
}

const scrollPositions = new Map<string, number>();

export const AppScrollView = forwardRef<AppScrollViewHandle, AppScrollViewProps>(
  function AppScrollView({
    as = 'div',
    scrollKey,
    navigationType = 'unknown',
    scrollBehavior,
    permalinkScroll,
    revealFocusedControl = true,
    onScroll,
    ...props
  }, forwardedRef) {
    const ref = useRef<HTMLElement>(null);
    const activeScrollKey = useRef(scrollKey);

    useImperativeHandle(forwardedRef, () => ({
      element: ref.current,
      scrollTo: (options = {}) => ref.current?.scrollTo(options),
      reveal: (element) => revealInside(ref.current, element),
    }), []);

    useLayoutEffect(() => {
      // The scroll listener records the outgoing entry before React replaces its
      // contents. Reading scrollTop here is too late: a shorter destination may
      // already have clamped the shared scroller and would corrupt restoration.
      activeScrollKey.current = scrollKey;
      if ((!scrollKey && !permalinkScroll) || !ref.current) return;
      const action = scrollBehavior ?? (navigationType === 'back'
        || navigationType === 'forward'
        || navigationType === 'reload' ? 'restore' : 'reset');
      if (action === 'preserve' && !permalinkScroll) return;
      const node = ref.current;
      const restoredTop = action === 'restore' && scrollKey
        ? scrollPositions.get(scrollKey) ?? 0
        : 0;
      const applyTarget = () => {
        const target = permalinkScroll
          ? permalinkTargetTop(node, permalinkScroll)
          : restoredTop;
        if (target === null) return false;
        node.scrollTop = target;
        return Math.abs(node.scrollTop - target) < 1;
      };
      if (applyTarget()) return;
      if (!permalinkScroll && (action !== 'restore' || restoredTop <= 0)) return;

      // Route data frequently arrives after the destination scroller mounts.
      // A one-shot assignment is clamped against the short loading state and
      // permanently loses the saved position. Retry until the content can hold
      // the target, while yielding immediately to any real user interaction.
      let frame = 0;
      let cancelled = false;
      const deadline = performance.now() + 10_000;
      const cancel = () => {
        cancelled = true;
        if (frame) cancelAnimationFrame(frame);
      };
      const retry = () => {
        if (cancelled || ref.current !== node || performance.now() >= deadline) return;
        if (applyTarget()) return;
        frame = requestAnimationFrame(retry);
      };
      for (const eventName of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
        node.addEventListener(eventName, cancel, { capture: true, once: true });
      }
      frame = requestAnimationFrame(retry);
      return () => {
        cancel();
        for (const eventName of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
          node.removeEventListener(eventName, cancel, { capture: true });
        }
      };
    }, [navigationType, permalinkScroll, scrollBehavior, scrollKey]);

    // Keep the mounted node in the cleanup closure. React detaches object refs
    // during the mutation phase before layout cleanup runs in a real browser,
    // so reading ref.current here loses route-scoped scroll positions even
    // though jsdom leaves the ref populated long enough to mask the defect.
    useLayoutEffect(() => {
      const mountedNode = ref.current;
      return () => {
        const key = activeScrollKey.current;
        if (key && mountedNode) scrollPositions.set(key, mountedNode.scrollTop);
      };
    }, []);

    useEffect(() => {
      if (!revealFocusedControl) return;
      const listener = () => {
        const active = document.activeElement;
        if (active instanceof Element) requestAnimationFrame(() => revealInside(ref.current, active));
      };
      window.addEventListener('homeframe:viewport-change', listener);
      return () => window.removeEventListener('homeframe:viewport-change', listener);
    }, [revealFocusedControl]);

    return createElement(as, {
        ...props,
        ref,
        'data-hf-scroll-view': '',
        'data-hf-scroll-key': scrollKey,
        onScroll: (event: UIEvent<HTMLElement>) => {
          if (scrollKey) scrollPositions.set(scrollKey, event.currentTarget.scrollTop);
          onScroll?.(event);
        },
      });
  },
);

function permalinkTargetTop(scroller: HTMLElement, target: AppScrollTarget): number | null {
  if (target.type === 'position') return Math.max(0, target.top);
  const byId = document.getElementById(target.anchor);
  const anchor = byId && scroller.contains(byId)
    ? byId
    : [...scroller.querySelectorAll<HTMLElement>('[data-hf-permalink-anchor]')]
        .find(element => element.dataset.hfPermalinkAnchor === target.anchor) ?? null;
  if (!anchor) return null;
  return Math.max(
    0,
    scroller.scrollTop
      + anchor.getBoundingClientRect().top
      - scroller.getBoundingClientRect().top
      - target.offset,
  );
}

function revealInside(scroller: HTMLElement | null, element: Element): void {
  if (!scroller || !scroller.contains(element)) return;
  const bounds = element.getBoundingClientRect();
  const scrollerBounds = scroller.getBoundingClientRect();
  const viewport = element.closest<HTMLElement>('[data-hf-viewport]');
  const viewportBottom = viewport?.getBoundingClientRect().bottom ?? scrollerBounds.bottom;
  // Only the part of the shell the keyboard covers. A browser-tab shell already
  // ends at the keyboard, so subtracting the full keyboard height again would
  // reveal controls far too high and scroll blank space into view.
  const keyboardOverlap = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--hf-keyboard-overlap'),
  ) || 0;
  const visibleBottom = Math.min(scrollerBounds.bottom, viewportBottom - keyboardOverlap);
  const margin = 12;
  if (bounds.bottom > visibleBottom - margin) {
    scroller.scrollBy({ top: bounds.bottom - visibleBottom + margin, behavior: 'smooth' });
  } else if (bounds.top < scrollerBounds.top + margin) {
    scroller.scrollBy({ top: bounds.top - scrollerBounds.top - margin, behavior: 'smooth' });
  }
}

export function HomeframePortal({ children }: { children: ReactNode }) {
  const [portal, setPortal] = useState<HTMLElement | null>(() => (
    typeof document === 'undefined'
      ? null
      : document.querySelector<HTMLElement>('[data-hf-portals]')
  ));
  useLayoutEffect(() => {
    if (portal?.isConnected) return;
    const next = document.querySelector<HTMLElement>('[data-hf-portals]');
    if (next) {
      setPortal(next);
      return;
    }
    const observer = new MutationObserver(() => {
      const discovered = document.querySelector<HTMLElement>('[data-hf-portals]');
      if (!discovered) return;
      setPortal(discovered);
      observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [portal]);
  return portal ? createPortal(children, portal) : null;
}

export function HomeframePortalRoot(props: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} data-hf-portals="" />;
}

export type FloatingWindowPlacement = 'bottom-start' | 'bottom-end' | 'center';
export type FloatingWindowDesktopPresentation = 'floating' | 'fullscreen';
export type FloatingWindowMobilePresentation = 'fullscreen' | 'sheet';

export interface FloatingWindowProps extends HTMLAttributes<HTMLElement> {
  open?: boolean;
  placement?: FloatingWindowPlacement;
  desktopPresentation?: FloatingWindowDesktopPresentation;
  mobilePresentation?: FloatingWindowMobilePresentation;
  modal?: boolean;
  backdrop?: boolean;
  dismissOnBackdrop?: boolean;
  onDismiss?: () => void;
}

const FLOATING_WINDOW_FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * A viewport-owned application window. It is portaled above shell chrome,
 * traps focus while modal, and can become a full-screen mobile/PWA surface.
 */
export const FloatingWindow = forwardRef<HTMLElement, FloatingWindowProps>(
  function FloatingWindow({
    open = true,
    placement = 'bottom-end',
    desktopPresentation = 'floating',
    mobilePresentation = 'fullscreen',
    modal = true,
    backdrop = false,
    dismissOnBackdrop = true,
    onDismiss,
    children,
    ...props
  }, forwardedRef) {
    const windowRef = useRef<HTMLElement>(null);
    const onDismissRef = useRef(onDismiss);

    useLayoutEffect(() => {
      onDismissRef.current = onDismiss;
    }, [onDismiss]);

    useEffect(() => {
      if (!open) return;
      const previouslyFocused = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
      if (modal) publishModalState(true);
      const focusFrame = modal
        ? requestAnimationFrame(() => {
            const element = windowRef.current;
            const target = element?.querySelector<HTMLElement>('[autofocus], ' + FLOATING_WINDOW_FOCUSABLE)
              ?? element;
            target?.focus({ preventScroll: true });
          })
        : null;
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && onDismissRef.current) {
          event.preventDefault();
          onDismissRef.current();
          return;
        }
        if (!modal || event.key !== 'Tab' || !windowRef.current) return;
        const focusable = [...windowRef.current.querySelectorAll<HTMLElement>(
          FLOATING_WINDOW_FOCUSABLE,
        )].filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
        if (focusable.length === 0) {
          event.preventDefault();
          windowRef.current.focus({ preventScroll: true });
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        if (focusFrame !== null) cancelAnimationFrame(focusFrame);
        window.removeEventListener('keydown', onKeyDown);
        if (modal) publishModalState(false);
        if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
      };
    }, [modal, open]);

    if (!open) return null;
    return (
      <HomeframePortal>
        <div
          data-hf-floating-window-layer=""
          data-hf-keyboard-surface=""
          data-hf-floating-placement={placement}
          data-hf-floating-desktop={desktopPresentation}
          data-hf-floating-mobile={mobilePresentation}
          data-hf-floating-modal={modal || undefined}
        >
          {backdrop ? (
            <div
              data-hf-floating-window-backdrop=""
              aria-hidden="true"
              onClick={dismissOnBackdrop ? onDismiss : undefined}
            />
          ) : null}
          {createElement('section', {
            ...props,
            ref: (element: HTMLElement | null) => {
              windowRef.current = element;
              assignRef(forwardedRef, element);
            },
            role: props.role ?? 'dialog',
            'aria-modal': modal || undefined,
            tabIndex: props.tabIndex ?? -1,
            'data-hf-floating-window': '',
            'data-hf-keyboard-surface': '',
          }, children)}
        </div>
      </HomeframePortal>
    );
  },
);

export function SelectableText<T extends ElementType = 'span'>({
  as,
  ...props
}: PolymorphicProps<T>) {
  return createElement(as ?? 'span', { ...props, 'data-hf-selectable': '' });
}

export function NoCallout<T extends ElementType = 'span'>({
  as,
  ...props
}: PolymorphicProps<T>) {
  return createElement(as ?? 'span', { ...props, 'data-hf-no-callout': '' });
}

function assignRef<T>(ref: React.ForwardedRef<T>, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}
