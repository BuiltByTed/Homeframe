import { useEffect, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  AppScrollView,
  AppHeader,
  AppShell,
  AppSidebarLabel,
  AppViewport,
  FloatingWindow,
  HomeframeErrorBoundary,
  HomeframeInput,
  HomeframeNudgeProvider,
  HomeframeProvider,
  HomeframeReadinessProvider,
  SelectableText,
  ViewportDock,
  ViewportAttachment,
  useAppSidebar,
  useDuoLayout,
  useHomeframeReadiness,
  useHomeframeLogout,
  useHomeframeUpdate,
  useNudgeCoordinator,
} from '@builtbyted/react';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.dataset.hfReady = 'true';
  document.documentElement.dataset.hfKeyboard = 'closed';
  delete document.documentElement.dataset.hfError;
  delete document.documentElement.dataset.hfModal;
  delete document.documentElement.dataset.hfPrompt;
  delete document.documentElement.dataset.hfNudges;
  delete document.documentElement.dataset.hfCriticalTask;
  history.replaceState({}, '', '/');
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

describe('React shell primitives', () => {
  it('completes logout cleanup when no service-worker registration exists', async () => {
    const getRegistration = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration },
    });
    function LogoutHarness() {
      const logout = useHomeframeLogout();
      const [complete, setComplete] = useState(false);
      return (
        <button type="button" onClick={() => void logout().then(() => setComplete(true))}>
          {complete ? 'Complete' : 'Log out'}
        </button>
      );
    }
    render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <LogoutHarness />
      </HomeframeProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Complete' })).toBeVisible());
    expect(getRegistration).toHaveBeenCalledOnce();
  });

  it('renders the fixed shell regions and portal root', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell header={<div>Header</div>} bottom={<div>Bottom</div>}>
            <AppScrollView><div>Content</div></AppScrollView>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    expect(container.querySelector('[data-hf-viewport]')).not.toBeNull();
    expect(container.querySelector('[data-hf-header]')).toHaveTextContent('Header');
    expect(container.querySelector('[data-hf-scroll-view]')).toHaveTextContent('Content');
    expect(container.querySelector('[data-hf-dock]')).toHaveTextContent('Bottom');
    expect(container.querySelector('[data-hf-portals]')).not.toBeNull();
  });

  it('remeasures safe-area-backed regions when viewport geometry changes', () => {
    const { container } = render(<AppHeader>Header</AppHeader>);
    const header = container.querySelector<HTMLElement>('[data-hf-header]')!;
    Object.defineProperty(header, 'offsetHeight', { configurable: true, value: 116 });

    window.dispatchEvent(new CustomEvent('homeframe:viewport-change'));

    expect(document.documentElement.style.getPropertyValue('--hf-header-height')).toBe('116px');
  });

  it('portals a floating window above shell chrome and owns modal focus lifecycle', async () => {
    function FloatingWindowHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <div data-hf-shell="">
            <button type="button" onClick={() => setOpen(true)}>Open Mark</button>
          </div>
          <div data-hf-portals="" />
          <FloatingWindow
            open={open}
            placement="bottom-start"
            desktopPresentation="fullscreen"
            mobilePresentation="fullscreen"
            aria-label="Mark"
            onDismiss={() => setOpen(false)}
          >
            <button type="button">Inside Mark</button>
          </FloatingWindow>
        </>
      );
    }

    const { container } = render(<FloatingWindowHarness />);
    const trigger = screen.getByRole('button', { name: 'Open Mark' });
    trigger.focus();
    fireEvent.click(trigger);
    const floatingWindow = await screen.findByRole('dialog', { name: 'Mark' });
    expect(floatingWindow.closest('[data-hf-portals]')).not.toBeNull();
    expect(floatingWindow.closest('[data-hf-floating-placement="bottom-start"]')).not.toBeNull();
    expect(floatingWindow.closest('[data-hf-floating-desktop="fullscreen"]')).not.toBeNull();
    expect(floatingWindow).toHaveAttribute('data-hf-keyboard-surface');
    expect(floatingWindow.parentElement).toHaveAttribute('data-hf-keyboard-surface');
    expect(document.documentElement.dataset.hfModal).toBe('open');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Inside Mark' })).toHaveFocus());

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(container.querySelector('[data-hf-floating-window]')).toBeNull());
    expect(document.documentElement.dataset.hfModal).toBeUndefined();
    expect(trigger).toHaveFocus();
  });

  it('dismisses a non-modal floating window on Escape without trapping focus', async () => {
    function NonModalFloatingWindowHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Open inspector</button>
          <div data-hf-portals="" />
          <FloatingWindow
            open={open}
            modal={false}
            aria-label="Inspector"
            onDismiss={() => setOpen(false)}
          >
            <button type="button">Inspector action</button>
          </FloatingWindow>
        </>
      );
    }

    const { container } = render(<NonModalFloatingWindowHarness />);
    const trigger = screen.getByRole('button', { name: 'Open inspector' });
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByRole('dialog', { name: 'Inspector' });
    expect(document.documentElement.dataset.hfModal).toBeUndefined();
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(container.querySelector('[data-hf-floating-window]')).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it('supports an existing shell with explicit measured primitive composition', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell manualComposition className="existing-shell">
            <div className="existing-stage">
              <AppScrollView>Content</AppScrollView>
            </div>
            <ViewportDock>Navigation</ViewportDock>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]');
    expect(shell).toHaveClass('existing-shell');
    expect(shell).toHaveAttribute('data-hf-manual-composition');
    expect(shell?.querySelector('[data-hf-content]')).toBeNull();
    expect(shell?.querySelector('[data-hf-scroll-view]')).toHaveTextContent('Content');
    expect(shell?.querySelector('[data-hf-dock]')).toHaveTextContent('Navigation');
  });

  it('keeps a shell as the direct viewport child through the error boundary', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <HomeframeErrorBoundary fallback={<div>Recovery</div>}>
            <AppShell manualComposition>Content</AppShell>
          </HomeframeErrorBoundary>
        </AppViewport>
      </HomeframeProvider>,
    );
    const viewport = container.querySelector('[data-hf-viewport]')!;
    const shell = container.querySelector('[data-hf-shell]')!;
    expect(viewport.firstElementChild).toBe(shell);
  });

  it('combines overlay placement with keyboard avoidance', () => {
    const { container } = render(
      <ViewportDock placement="overlay" keyboard="avoid">Search</ViewportDock>,
    );
    const dock = container.querySelector('[data-hf-dock]');
    expect(dock).toHaveAttribute('data-hf-dock-placement', 'overlay');
    expect(dock).toHaveAttribute('data-keyboard-policy', 'avoid');
  });

  it('measures viewport attachments and exposes AppShell convenience slots', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell
            header={<div>Header</div>}
            headerAttachment={<div>Video</div>}
            bottom={<div>Navigation</div>}
            bottomAttachment={<div>Search</div>}
            bottomAttachmentKeyboard="avoid"
          >
            <AppScrollView>Content</AppScrollView>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const attachments = container.querySelectorAll('[data-hf-viewport-attachment]');
    expect(container.querySelector('[data-hf-shell]')).toHaveAttribute('data-hf-has-dock', 'true');
    expect(container.querySelector('[data-hf-shell]')).toHaveAttribute(
      'data-hf-bottom-keyboard-policy',
      'avoid',
    );
    expect(attachments).toHaveLength(2);
    expect(attachments[0]).toHaveAttribute('data-hf-attachment-anchor', 'header');
    expect(attachments[0]).toHaveAttribute('data-keyboard-policy', 'manual');
    expect(attachments[1]).toHaveAttribute('data-hf-attachment-anchor', 'dock');
    expect(attachments[1]).toHaveAttribute('data-keyboard-policy', 'avoid');
  });

  it('exposes a keyboard-covered dock policy for independently avoiding attachments', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell
            bottom={<nav>Navigation</nav>}
            bottomKeyboard="manual"
            bottomAttachment={<input aria-label="Composer" />}
            bottomAttachmentKeyboard="avoid"
          >
            Content
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    expect(container.querySelector('[data-hf-shell]')).toHaveAttribute(
      'data-hf-bottom-keyboard-policy',
      'manual',
    );
    expect(container.querySelector('[data-hf-dock]')).toHaveAttribute(
      'data-keyboard-policy',
      'manual',
    );
  });

  it('marks when a bottom attachment must own the safe bottom', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell bottomAttachment={<div>Search</div>}>
            <AppScrollView>Content</AppScrollView>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    expect(container.querySelector('[data-hf-shell]')).toHaveAttribute('data-hf-has-dock', 'false');
    expect(container.querySelector('[data-hf-dock]')).toBeNull();
  });

  it('allows direct viewport attachment composition', () => {
    const { container } = render(
      <ViewportAttachment anchor="dock" keyboard="hide">Controls</ViewportAttachment>,
    );
    expect(container.firstElementChild).toHaveAttribute('data-keyboard-policy', 'hide');
  });

  it('supports expanded, icon-rail, and hidden desktop sidebars with a pinned footer', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell
            header={<div>Header</div>}
            headerPlacement="full"
            sidebarStorageKey="test:sidebar-mode"
            sidebar={<nav><AppSidebarLabel>Dashboard</AppSidebarLabel></nav>}
            sidebarFooter={<SidebarControls />}
          >
            <div>Content</div>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]')!;
    const sidebar = container.querySelector('[data-hf-sidebar]')!;
    expect(shell).toHaveAttribute('data-hf-desktop-layout', 'true');
    expect(shell).toHaveAttribute('data-hf-header-placement', 'full');
    expect(shell).toHaveAttribute('data-hf-sidebar-mode', 'expanded');
    expect(sidebar).toHaveTextContent('Dashboard');
    expect(container.querySelector('[data-hf-sidebar-footer]')).toHaveTextContent('Sidebar controls');

    fireEvent.click(screen.getByRole('button', { name: 'Use icon rail' }));
    expect(shell).toHaveAttribute('data-hf-sidebar-mode', 'rail');
    expect(localStorage.getItem('test:sidebar-mode')).toBe('rail');

    fireEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    expect(shell).toHaveAttribute('data-hf-sidebar-mode', 'hidden');
    expect(sidebar).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Show navigation' }));
    expect(shell).toHaveAttribute('data-hf-sidebar-mode', 'expanded');
    expect(sidebar).not.toHaveAttribute('aria-hidden');
  });

  it('renders accessible icon buttons for the mobile sidebar instead of text buttons', () => {
    const { container, unmount } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell header={<div>Header</div>} sidebar={<nav>Navigation</nav>}>
            <div>Content</div>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]')!;
    const trigger = container.querySelector<HTMLButtonElement>('[data-hf-mobile-sidebar-trigger] button')!;
    const dismiss = container.querySelector<HTMLButtonElement>('[data-hf-mobile-sidebar-dismiss] button')!;
    expect(shell).toHaveAttribute('data-hf-has-mobile-sidebar-trigger', 'true');
    for (const button of [trigger, dismiss]) {
      expect(button).toHaveAttribute('data-hf-sidebar-icon-button');
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.textContent).toBe('');
    }
    expect(trigger).toHaveAccessibleName('Open navigation');
    expect(dismiss).toHaveAccessibleName('Close navigation');
    // The close row precedes the navigation content inside the flyout.
    const sidebar = container.querySelector('[data-hf-sidebar]')!;
    expect(sidebar.firstElementChild).toHaveAttribute('data-hf-mobile-sidebar-dismiss');
    expect(sidebar.children[1]).toHaveAttribute('data-hf-sidebar-content');
    unmount();

    const custom = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell
            header={<div>Header</div>}
            sidebar={<nav>Navigation</nav>}
            mobileSidebarTrigger={false}
            mobileSidebarDismiss={false}
          >
            <div>Content</div>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    expect(custom.container.querySelector('[data-hf-shell]')).not.toHaveAttribute('data-hf-has-mobile-sidebar-trigger');
    expect(custom.container.querySelector('[data-hf-mobile-sidebar-trigger]')).toBeNull();
    expect(custom.container.querySelector('[data-hf-mobile-sidebar-dismiss]')).toBeNull();
  });

  it('enforces editable text sizing and marks intentional selection', () => {
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <HomeframeInput aria-label="Name" style={{ color: 'red' }} />
          <SelectableText>Copy me</SelectableText>
        </AppViewport>
      </HomeframeProvider>,
    );
    expect(screen.getByLabelText('Name')).toHaveAttribute('data-hf-input');
    const inlineStyle = screen.getByLabelText('Name').getAttribute('style') ?? '';
    expect(inlineStyle).toContain('color: red');
    expect(container.querySelector('[data-hf-selectable]')).toHaveTextContent('Copy me');
  });

  it('keeps service-worker actions stable across update snapshots and rerenders', async () => {
    render(
      <HomeframeProvider>
        <UpdateGuardHarness />
      </HomeframeProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('guard-count')).toHaveTextContent('1'));
    fireEvent.click(screen.getByRole('button', { name: 'Rerender guard' }));
    expect(screen.getByTestId('guard-count')).toHaveTextContent('1');
    expect(screen.getByTestId('guard-registrations')).toHaveTextContent('1');
  });

  it('preserves a shared route scroller for URL-only modal replacements', () => {
    const view = render(
      <AppScrollView scrollKey="route-one" navigationType="push">
        <div>Gallery</div>
      </AppScrollView>,
    );
    const scroller = view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!;
    scroller.scrollTop = 240;
    fireEvent.scroll(scroller);

    view.rerender(
      <AppScrollView
        scrollKey="route-one"
        navigationType="replace"
        scrollBehavior="preserve"
      >
        <div>Gallery modal open</div>
      </AppScrollView>,
    );
    expect(scroller.scrollTop).toBe(240);
  });

  it('restores scroll when route-scoped scroll views unmount and remount', () => {
    const view = render(
      <AppScrollView key="one" scrollKey="remounted-route-one" navigationType="push">
        <div>First route</div>
      </AppScrollView>,
    );
    view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!.scrollTop = 275;

    view.rerender(
      <AppScrollView key="two" scrollKey="remounted-route-two" navigationType="push">
        <div>Second route</div>
      </AppScrollView>,
    );
    view.rerender(
      <AppScrollView key="one-again" scrollKey="remounted-route-one" navigationType="back">
        <div>First route restored</div>
      </AppScrollView>,
    );

    expect(view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!.scrollTop).toBe(275);
  });

  it('applies an explicit cold-launch permalink scroll position', () => {
    const view = render(
      <AppScrollView
        scrollKey="permalink-entry"
        navigationType="reload"
        permalinkScroll={{ type: 'position', top: 640 }}
      >
        <div style={{ height: 2000 }}>Permalink destination</div>
      </AppScrollView>,
    );
    expect(view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!.scrollTop).toBe(640);
  });

  it('reveals a page field above the measured keyboard occlusion', async () => {
    const view = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppScrollView><HomeframeInput aria-label="Covered field" /></AppScrollView>
        </AppViewport>
      </HomeframeProvider>,
    );
    const viewport = view.container.querySelector<HTMLElement>('[data-hf-viewport]')!;
    const scroller = view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!;
    const input = screen.getByLabelText('Covered field');
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      top: 0, right: 390, bottom: 800, left: 0, width: 390, height: 800, x: 0, y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({
      top: 80, right: 390, bottom: 740, left: 0, width: 390, height: 660, x: 0, y: 80,
      toJSON: () => ({}),
    });
    vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({
      top: 610, right: 370, bottom: 650, left: 20, width: 350, height: 40, x: 20, y: 610,
      toJSON: () => ({}),
    });
    const scrollBy = vi.spyOn(scroller, 'scrollBy');
    input.focus();
    // Focus republishes runtime geometry; apply the measured keyboard after it.
    document.documentElement.style.setProperty('--hf-keyboard-height', '300px');
    document.documentElement.style.setProperty('--hf-keyboard-overlap', '300px');
    window.dispatchEvent(new CustomEvent('homeframe:viewport-change'));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(scrollBy).toHaveBeenCalledWith({ top: 162, behavior: 'smooth' });
    document.documentElement.style.removeProperty('--hf-keyboard-height');
    document.documentElement.style.removeProperty('--hf-keyboard-overlap');
  });

  it('does not subtract the keyboard again when a browser-tab viewport already ends at it', async () => {
    const view = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppScrollView><HomeframeInput aria-label="Visible field" /></AppScrollView>
        </AppViewport>
      </HomeframeProvider>,
    );
    const viewport = view.container.querySelector<HTMLElement>('[data-hf-viewport]')!;
    const scroller = view.container.querySelector<HTMLElement>('[data-hf-scroll-view]')!;
    const input = screen.getByLabelText('Visible field');
    // The browser shell has shrunk to the 500px visual viewport above the keyboard.
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      top: 0, right: 390, bottom: 500, left: 0, width: 390, height: 500, x: 0, y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({
      top: 80, right: 390, bottom: 500, left: 0, width: 390, height: 420, x: 0, y: 80,
      toJSON: () => ({}),
    });
    vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({
      top: 400, right: 370, bottom: 440, left: 20, width: 350, height: 40, x: 20, y: 400,
      toJSON: () => ({}),
    });
    const scrollBy = vi.spyOn(scroller, 'scrollBy');
    input.focus();
    document.documentElement.style.setProperty('--hf-keyboard-height', '344px');
    document.documentElement.style.setProperty('--hf-keyboard-overlap', '0px');
    window.dispatchEvent(new CustomEvent('homeframe:viewport-change'));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(scrollBy).not.toHaveBeenCalled();
    document.documentElement.style.removeProperty('--hf-keyboard-height');
    document.documentElement.style.removeProperty('--hf-keyboard-overlap');
  });

  it('prioritizes only an actually eligible install nudge and releases notifications after permanent dismissal', async () => {
    render(
      <HomeframeNudgeProvider config={{
        install: { minSessions: 1, minEngagedMs: 0, cooldownDays: 0, maxImpressions: 3 },
        notifications: { minSessions: 1, minEngagedMs: 0, cooldownDays: 0, maxImpressions: 3 },
      }}>
        <NudgeHarness />
      </HomeframeNudgeProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
    expect(screen.getByTestId('notification-eligible')).toHaveTextContent('false');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss install permanently' }));
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('false'));
    expect(screen.getByTestId('notification-eligible')).toHaveTextContent('true');
  });

  it('keeps the current nudge eligible after recording its impression', async () => {
    render(
      <HomeframeNudgeProvider config={{
        install: { minSessions: 1, minEngagedMs: 0, cooldownDays: 1, maxImpressions: 3 },
      }}>
        <NudgeHarness />
      </HomeframeNudgeProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
    fireEvent.click(screen.getByRole('button', { name: 'Record install impression' }));
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
  });

  it('suppresses all nudges while an app-defined critical task is active', async () => {
    let release: () => void = () => undefined;
    render(
      <HomeframeNudgeProvider config={{
        install: { minSessions: 1, minEngagedMs: 0, cooldownDays: 0, maxImpressions: 3 },
      }}>
        <NudgeHarness onCriticalTask={(nextRelease) => { release = nextRelease; }} />
      </HomeframeNudgeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
    fireEvent.click(screen.getByRole('button', { name: 'Start critical task' }));
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('false'));
    act(() => release());
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
  });

  it('resets cooldown counters on a policy version change but preserves permanent denial', async () => {
    localStorage.setItem('hf:nudges:install', JSON.stringify({
      impressions: 99,
      lastShownAt: Date.now(),
      snoozedUntil: Date.now() + 999_999,
      permanent: false,
      success: false,
      policyVersion: 'old',
    }));
    const first = render(
      <HomeframeNudgeProvider config={{
        policyVersion: 'new',
        install: { minSessions: 1, minEngagedMs: 0, cooldownDays: 0, maxImpressions: 1 },
      }}>
        <NudgeHarness />
      </HomeframeNudgeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('true'));
    first.unmount();

    localStorage.setItem('hf:nudges:install', JSON.stringify({
      impressions: 0,
      lastShownAt: null,
      snoozedUntil: null,
      permanent: true,
      success: false,
      policyVersion: 'old',
    }));
    render(
      <HomeframeNudgeProvider config={{
        policyVersion: 'new',
        install: { minSessions: 1, minEngagedMs: 0, cooldownDays: 0, maxImpressions: 1 },
      }}>
        <NudgeHarness />
      </HomeframeNudgeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('install-eligible')).toHaveTextContent('false'));
  });

  it('applies route and network policy without treating navigator.onLine as permission', async () => {
    history.replaceState({}, '', '/allowed');
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    render(
      <HomeframeNudgeProvider config={{
        install: { minSessions: 1, minEngagedMs: 0, routes: ['/allowed'], requiresNetwork: false },
        notifications: { minSessions: 1, minEngagedMs: 0, routes: ['/allowed'], requiresNetwork: true },
      }}>
        <NudgeHarness installCandidate={false} />
      </HomeframeNudgeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('notification-eligible')).toHaveTextContent('false'));
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(
      () => expect(screen.getByTestId('notification-eligible')).toHaveTextContent('true'),
      { timeout: 3_000 },
    );
  });

  it('turns an abandoned readiness hold into a recoverable branded failure', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <HomeframeReadinessProvider>
        <ReadinessHarness />
      </HomeframeReadinessProvider>,
    );
    act(() => vi.advanceTimersByTime(15_000));
    expect(screen.getByRole('alert')).toHaveTextContent('restore-session');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(document.documentElement.dataset.hfReadinessError).toBe('true');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('HF_READINESS_TIMEOUT'), expect.any(String));
    vi.useRealTimers();
  });
});

describe('iPhone Duo navigation', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function resize(width: number, height: number, event = 'resize') {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    fireEvent(window, new Event(event));
  }

  function setupWindow(width: number, height: number, mode: 'installed' | 'safari' | 'android' = 'installed') {
    vi.stubGlobal('navigator', mode === 'android'
      ? { userAgent: 'Android', onLine: true }
      : { userAgent: 'iPhone', standalone: mode === 'installed', onLine: true });
    const matchMedia = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({
      ...matchMedia(query),
      matches: (query === '(max-width: 899px)' && window.innerWidth <= 899)
        || (query === '(display-mode: standalone)' && mode !== 'safari'),
    }));
    resize(width, height);
  }

  it.each([
    ['installed', 466, 678, 'outer'],
    ['installed', 678, 466, 'outer'],
    ['installed', 669, 951, 'inner'],
    ['installed', 951, 669, 'inner'],
    ['installed', 669, 902, 'inner'],
    ['installed', 382, 678, 'outer'],
    ['installed', 594, 466, 'outer'],
    ['installed', 469, 669, 'outer'],
    ['installed', 867, 669, 'inner'],
    ['installed', 669, 869, 'inner'],
    ['installed', 951, 587, 'inner'],
    ['installed', 867, 587, 'inner'],
    ['installed', 375, 667, null],
    ['installed', 667, 375, null],
    ['installed', 320, 568, null],
    ['safari', 382, 678, null],
    ['safari', 951, 537, null],
    ['safari', 867, 669, null],
    ['android', 669, 869, null],
    ['installed', 390, 844, null],
    ['installed', 440, 956, null],
    ['installed', 932, 430, null],
    ['installed', 385, 609, null],
    ['installed', 768, 1024, null],
    ['safari', 466, 678, null],
    ['safari', 469, 669, null],
    ['safari', 951, 669, null],
    ['android', 466, 678, null],
    ['android', 469, 669, null],
    ['android', 669, 951, null],
  ] as const)('classifies %s at %i × %i as %s', (mode, width, height, expected) => {
    setupWindow(width, height, mode);
    expect(renderHook(useDuoLayout).result.current).toBe(expected);
  });

  it('uses the layout window during rotation, split view and cover transitions', () => {
    setupWindow(867, 669);
    vi.stubGlobal('screen', { width: 466, height: 678 });
    const visual = Object.assign(new EventTarget(), { width: 867, height: 669 });
    vi.stubGlobal('visualViewport', visual);
    const hook = renderHook(useDuoLayout);
    expect(hook.result.current).toBe('inner');
    resize(469, 669);
    expect(hook.result.current).toBe('outer');
    // Closing the cover can briefly yield a zero-height visual viewport.
    Object.assign(visual, { width: 382, height: 0 });
    resize(382, 678);
    expect(hook.result.current).toBe('outer');
    vi.stubGlobal('innerWidth', 669);
    vi.stubGlobal('innerHeight', 869);
    act(() => { visual.dispatchEvent(new Event('resize')); });
    expect(hook.result.current).toBe('inner');
    resize(373, 665, 'orientationchange');
    expect(hook.result.current).toBe('outer');
    resize(951, 537, 'pageshow');
    expect(hook.result.current).toBe('inner');
    resize(390, 844);
    expect(hook.result.current).toBeNull();
    resize(1024, 768);
    expect(hook.result.current).toBeNull();
  });

  it('moves a single rail between equal-size split panes as the status inset settles', async () => {
    setupWindow(469, 669);
    vi.stubGlobal('screen', { width: 466, height: 678 });
    const visual = Object.assign(new EventTarget(), { width: 469, height: 669 });
    vi.stubGlobal('visualViewport', visual);
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell navigation={<nav>Tabs</nav>} sidebar={<nav>Library</nav>}>
            <AppScrollView>
              <HomeframeInput aria-label="Search" style={{ fontSize: 16 }} />
            </AppScrollView>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]')!;
    const route = shell.querySelector('[data-hf-scroll-view]')!;
    const nav = screen.getByRole('navigation');
    const input = screen.getByRole('textbox');
    const probe = document.querySelector<HTMLElement>('[data-hf-safe-area-probe]')!;
    expect(shell).toHaveAttribute('data-hf-navigation-layout', 'left-rail');
    route.scrollTop = 125;
    input.focus();
    fireEvent.change(input, { target: { value: 'Preserved' } });

    // A keyboard and a pane swap can both update the visual viewport
    // while the layout window remains exactly 469 × 669.
    visual.height = 426;
    for (const [right, placement] of [[84, 'right-rail'], [0, 'left-rail']] as const) {
      probe.style.padding = `0px ${right}px 34px 0px`;
      act(() => { visual.dispatchEvent(new Event('resize')); });
      await waitFor(() => expect(shell).toHaveAttribute('data-hf-navigation-layout', placement));
      expect(shell).toHaveAttribute('data-hf-duo-layout', 'outer');
      expect(shell.querySelector('[data-hf-sidebar], [data-hf-dock]')).toBeNull();
      expect(screen.getByRole('navigation')).toBe(nav);
      expect(nav.closest('[data-hf-navigation-rail]')).not.toBeNull();
      expect(screen.getByRole('textbox')).toBe(input);
      expect(input).toHaveFocus();
      expect(input).toHaveValue('Preserved');
      expect(shell.querySelector('[data-hf-scroll-view]')).toBe(route);
      expect(route.scrollTop).toBe(125);
    }
  });

  it('moves navigation while retaining the focused composer and route scroll through a fold', () => {
    setupWindow(466, 678);
    // The old screen dimensions can remain cached while the keyboard
    // independently reduces the visual viewport. Only the layout window folds.
    vi.stubGlobal('screen', { width: 466, height: 678 });
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { width: 466, height: 398 }));
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppViewport>
          <AppShell
            header="Header"
            navigation={<nav aria-label="Primary"><a href="/">Home</a></nav>}
            bottom={<HomeframeInput aria-label="Draft" style={{ fontSize: 16 }} />}
          >
            <AppScrollView>Route</AppScrollView>
          </AppShell>
        </AppViewport>
      </HomeframeProvider>,
    );
    const hook = renderHook(useDuoLayout);
    const shell = container.querySelector('[data-hf-shell]')!;
    const scroller = container.querySelector('[data-hf-scroll-view]')!;
    scroller.scrollTop = 150;
    const draft = screen.getByRole('textbox');
    draft.focus();
    fireEvent.change(draft, { target: { value: 'Keep this draft' } });
    for (const [width, height, event, layout, placement, region] of [
      [466, 678, 'resize', 'outer', 'right-rail', '[data-hf-navigation-rail]'],
      [469, 669, 'resize', 'outer', 'left-rail', '[data-hf-navigation-rail]'],
      [382, 678, 'resize', 'outer', 'right-rail', '[data-hf-navigation-rail]'],
      [678, 466, 'resize', 'outer', 'right-rail', '[data-hf-navigation-rail]'],
      [669, 951, 'resize', 'inner', 'sidebar', '[data-hf-sidebar-content]'],
      [951, 669, 'resize', 'inner', 'sidebar', '[data-hf-sidebar-content]'],
      [466, 678, 'pageshow', 'outer', 'right-rail', '[data-hf-navigation-rail]'],
      [390, 844, 'resize', null, 'bottom', '[data-hf-dock]'],
    ] as const) {
      resize(width, height, event);
      expect(hook.result.current).toBe(layout);
      expect(shell.getAttribute('data-hf-duo-layout')).toBe(layout);
      expect(shell).toHaveAttribute('data-hf-navigation-layout', placement);
      expect(screen.getByRole('navigation').closest(region)).not.toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('textbox')).toBe(draft);
      expect(draft).toHaveFocus();
      expect(draft).toHaveValue('Keep this draft');
      expect(draft.closest('[data-hf-dock]')).not.toBeNull();
      expect(shell.querySelector('[data-hf-scroll-view]')).toBe(scroller);
      expect(scroller.scrollTop).toBe(150);
    }
  });

  it('recovers when the final resize temporarily reports the previous layout', async () => {
    setupWindow(867, 669);
    const hook = renderHook(useDuoLayout);
    expect(hook.result.current).toBe('inner');
    // A preceding orientationchange already measured the open display. The
    // late resize can expose the cover just for its synchronous listeners.
    resize(382, 678);
    vi.stubGlobal('innerWidth', 867);
    vi.stubGlobal('innerHeight', 669);
    await act(async () => { await new Promise(resolve => requestAnimationFrame(resolve)); });
    expect(hook.result.current).toBe('inner');
  });

  it('observes a fold when the installed window announces resize before the layout changes', () => {
    setupWindow(466, 657);
    const hook = renderHook(useDuoLayout);
    expect(hook.result.current).toBe('outer');
    fireEvent(window, new Event('resize'));
    const root = document.documentElement;
    const width = vi.spyOn(root, 'clientWidth', 'get').mockReturnValue(951);
    const height = vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(648);
    try {
      fireEvent(window, new Event('homeframe:viewport-change'));
      expect(hook.result.current).toBe('inner');
    } finally {
      width.mockRestore();
      height.mockRestore();
    }
  });

  it('uses an explicit docked sidebar in place of the rail without reserving an empty bottom dock', () => {
    setupWindow(466, 678);
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppShell navigation={<nav>Tabs</nav>} sidebar={<nav>Library</nav>}>Route</AppShell>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]')!;
    expect(screen.getByRole('navigation')).toHaveTextContent('Tabs');
    expect(shell.querySelector('[data-hf-sidebar], [data-hf-dock]')).toBeNull();
    resize(669, 951);
    expect(shell).toHaveAttribute('data-hf-sidebar-layout', 'docked');
    expect(shell).toHaveAttribute('data-hf-has-dock', 'false');
    expect(screen.getByRole('navigation')).toHaveTextContent('Library');
    expect(screen.getByRole('complementary')).not.toHaveAttribute('inert');
    expect(shell.querySelector('[data-hf-navigation-rail], [data-hf-dock]')).toBeNull();
  });

  it('leaves existing bottom and flyout slots alone without an adaptive navigation slot', () => {
    setupWindow(466, 678);
    const { container } = render(
      <HomeframeProvider config={{ serviceWorker: false }}>
        <AppShell bottom={<nav>Tabs</nav>} sidebar={<nav>Library</nav>}>Route</AppShell>
      </HomeframeProvider>,
    );
    const shell = container.querySelector('[data-hf-shell]')!;
    for (const [width, height] of [[466, 678], [669, 951]] as const) {
      resize(width, height);
      expect(shell).not.toHaveAttribute('data-hf-duo-layout');
      expect(shell).not.toHaveAttribute('data-hf-navigation-layout');
      expect(shell).toHaveAttribute('data-hf-sidebar-layout', 'flyout');
      expect(shell.querySelector('[data-hf-sidebar]')).toHaveAttribute('inert');
      expect(screen.getByRole('navigation').closest('[data-hf-dock]')).not.toBeNull();
    }
    resize(1024, 768);
    expect(shell).toHaveAttribute('data-hf-sidebar-layout', 'docked');
    expect(shell.querySelector('[data-hf-dock]')).toHaveTextContent('Tabs');
  });
});

function NudgeHarness({
  onCriticalTask,
  installCandidate = true,
}: {
  onCriticalTask?: (release: () => void) => void;
  installCandidate?: boolean;
}) {
  const nudges = useNudgeCoordinator();
  useEffect(() => {
    nudges.setCandidate('install', installCandidate);
    nudges.setCandidate('notifications', true);
  }, [installCandidate, nudges.setCandidate]);
  return (
    <div>
      <output data-testid="install-eligible">{String(nudges.eligible('install', nudges.config.install))}</output>
      <output data-testid="notification-eligible">{String(nudges.eligible('notifications', nudges.config.notifications))}</output>
      <button onClick={() => nudges.dismiss('install', true)}>Dismiss install permanently</button>
      <button onClick={() => nudges.impression('install')}>Record install impression</button>
      <button onClick={() => onCriticalTask?.(nudges.registerCriticalTask('checkout'))}>Start critical task</button>
    </div>
  );
}

function SidebarControls() {
  const sidebar = useAppSidebar();
  return (
    <div>
      <span>Sidebar controls</span>
      <button onClick={() => sidebar.setMode('rail')}>Use icon rail</button>
      <button onClick={() => sidebar.setMode('hidden')}>Hide sidebar</button>
    </div>
  );
}

function ReadinessHarness() {
  const readiness = useHomeframeReadiness();
  useEffect(() => readiness.hold('restore-session'), []);
  return <div>Application boot</div>;
}

function UpdateGuardHarness() {
  const update = useHomeframeUpdate();
  const registrations = useRef(0);
  const [, rerender] = useState(0);
  useEffect(() => {
    registrations.current += 1;
    return update.registerGuard(() => true);
  }, [update.registerGuard]);
  return (
    <div>
      <output data-testid="guard-count">{update.guardCount}</output>
      <output data-testid="guard-registrations">{registrations.current}</output>
      <button onClick={() => rerender(value => value + 1)}>Rerender guard</button>
    </div>
  );
}
