# Homeframe

Homeframe is a React PWA framework for apps that live on the iOS Home Screen. It owns the viewport, safe areas, keyboard geometry, app shell, startup presentation, History API routing, manifest assets, service worker, updates, installation capability, and notification capability while leaving product UI in the application.

**[Open the live kitchen-sink PWA](https://builtbyted.github.io/Homeframe/)** to test the framework in Safari, as an iPhone Home Screen app, in desktop Chrome/Safari, or in an installed desktop app window.

The same application runs as an installable desktop Chrome PWA. Safari browser mode remains edge-to-edge: page content may extend beneath Safari's chrome while fixed headers, docks, composers, and navigation stay inside the usable visual viewport.

## What it solves

| Common iOS PWA failure | Homeframe's contract |
| --- | --- |
| A black, white, or translucent gap appears around the Home indicator. | Roots translucent iOS scenes in the full, keyboard-stable `100vh` canvas, measures all four safe areas, and applies the bottom inset to the dock instead of shortening the page canvas. This avoids WebKit's percentage-height blank strip and adapts to each iPhone rather than assuming a screen size. |
| Safari content should extend behind browser chrome, but controls must remain reachable. | Browser mode paints edge-to-edge while the header, nav, and composer stay inside the usable visual viewport. |
| Folding an iPhone Duo leaves the tabs in the wrong place. | [Adaptive navigation](#iphone-duo-navigation) moves primary links between a right rail and a sidebar while the current route stays mounted. |
| iOS leaves a blurry/translucent strip above the app header. | `splash.appleStatusBarStyle: 'default'` generates matching installation metadata and bootstrap geometry. Keep one persistent opaque shell/header. Doctor enforces the generated contract; affected older Home Screen installations may need removal and re-addition. See the [migration guide](./docs/ios-status-bar-migration.md). |
| A splash interrupts browser/desktop launches or its logo moves during iOS startup. | Branded splash defaults to installed mobile apps only. The native and HTML launch surfaces share artwork and physical-screen alignment, including the opaque iOS status-bar offset. Install icons default to `purpose: any`; platform masking is an explicit opt-in. |
| Opening the keyboard moves the whole page or makes the header jump down and slide back. | The installed shell stays the same size during keyboard changes and adapts when the window resizes. Homeframe captures the pre-focus scroll anchor and corrects WebKit's hidden layout-viewport pan so the header stays in place. |
| Bottom navigation or a text composer teleports when the keyboard opens or closes, or page content shows behind the keyboard. | `ViewportDock keyboard="avoid"` follows measured `visualViewport` geometry frame by frame, continuously removes the Home-indicator inset as the keyboard takes over that edge, and grows an opaque shell mask over the keyboard-owned rectangle. A short linear transition is used only when the browser reports one final geometry jump. |
| Scrolling a long thread while the keyboard is open makes the app shake or snap back. | A real pointer/touch/wheel gesture transfers the internal scroller to the user. Visual Viewport events continue updating keyboard geometry but cannot restart focus settlement or restore the old scroll anchor while the user owns scrolling. |
| Touching a field while trying to scroll opens the keyboard. | Homeframe claims WebKit's native focus action on touch/pen down, but focuses with `preventScroll` only after a completed tap. A drag beginning on a field is transferred to the app scroller and never opens the keyboard. |
| Focusing an input zooms the entire app. | Inputs are audited and clamped to a physically safe minimum size, including iOS scaled-display modes. |
| Labels, icons, and navigation text become selected or show callouts. | UI text selection and touch callouts are disabled by default while form controls, code, and explicit `data-hf-selectable` regions remain selectable. |
| An edge Back/Forward swipe exposes a white system surface in a light OS theme. | Installed iOS/iPadOS mode uses an interactive, finger-tracking in-app history transition with a cached destination scene. Safari, Chrome, and desktop PWAs retain browser History API navigation. |
| Back/Forward refreshes the destination or loses scroll; button navigation inherits stale scroll. | Routes are same-document, keyed entries. History traversal restores per-entry scroll, while links, buttons, and tabs start the destination at the top. |
| A copied link opens the app but loses the selected view or scroll target. | URL-backed permalinks combine route parameters, query-backed view state, and either a stable fragment anchor or an optional exact `AppScrollView` position. They survive cold launch, process death, installation mode, and another device. |
| An internal app scroller loses the familiar quick route back to the top. | Tapping a non-interactive part of the app-owned header scrolls the active `AppScrollView` to top; interactive header controls remain untouched. iOS does not expose the native status-bar tap itself to web JavaScript. |
| Returning from the app switcher flashes an empty white page. | Generated launch images, a static pre-React splash, lifecycle snapshots, and an explicit app canvas cover cold start and resume. |
| The startup logo begins centered, jumps toward a safe area, then moves back. | The generated Apple startup image and HTML splash center the logo on the same canvas. On iPhone Duo, [0.1.24](./docs/release-0.1.24.md) uses the current app window even when the screen still reports the cover dimensions. Safe-area padding, measured shell height, and optional title layout cannot move the logo during handoff. |
| Icons, splash images, manifest fields, status-bar metadata, and theme colors drift apart. | One typed config generates Apple touch icons, maskable icons, startup images, adaptive metadata, and the web manifest. Color mode can follow the system or force light/dark. |
| A service-worker update mixes old and new assets or strands users on a stale bundle. | Atomic build-ID caches, bounded runtime caches (including media Range responses), offline navigation, and configurable prompt/automatic/manual activation keep a release internally consistent. Update checks are coalesced, and overlapping/cross-tab checks follow the winning worker instead of surfacing a losing candidate as a false failure. Safe-point reload is configurable. |
| Install and notification prompts are inconsistent or violate platform rules. | Headless capability hooks expose when and how to nudge. The app still owns the component, copy, timing, and user gesture. Push subscription, notification routing, and badging are included. |
| The iPhone fix breaks the desktop-installed app. | Display-mode policies are explicit. The same shell supports iPhone Safari, iPhone Home Screen, desktop Safari/Chrome, and Chrome's installed app window. |

Homeframe also keeps the document itself stationary—only `AppScrollView` scrolls—and supplies lifecycle checkpoints so unfinished UI state survives backgrounding and update reloads.

The normative behavior and acceptance criteria are in [SPEC.md](./SPEC.md).
Migration instructions are in [docs/adoption-runbook.md](./docs/adoption-runbook.md),
release guarantees are in [docs/compatibility-policy.md](./docs/compatibility-policy.md),
and the current finding ledger is in [docs/security-review.md](./docs/security-review.md).

## Try the example

```bash
npm install
npm run build
npm run demo:serve -- --port=4180
```

Open `http://localhost:4180` for ordinary local testing. A non-loopback iPhone or Mac needs HTTPS for service workers, installation, and notifications; see [docs/secure-local-testing.md](./docs/secure-local-testing.md).

The kitchen-sink app exercises safe areas, keyboard docking, focus zoom, routing, history restoration, cold-launch permalinks, URL-backed view state, offline mode, updates, install education, push subscriptions, notifications, badging, lifecycle restore, and diagnostics. Add `?homeframe-debug` to show the geometry HUD.

The hosted GitHub Pages build is static, so its local notification flow works but its “send real web push” control explains how to run the server-backed delivery test locally.

Production recovery, private-cache logout, and the same-URL worker kill-switch are
covered in [the recovery runbook](./docs/recovery-and-kill-switch.md).

## Create a new Homeframe app

```bash
npx scaffold-homeframe-app my-app
cd my-app
npm run dev
```

The scaffold creates a strict TypeScript Vite/React app with the correct
Homeframe provider, shell, scroller, router, generated PWA assets, atomic update
policy, and keyboard-safe controls. It also includes an `AGENTS.md` contract and
`docs/HOMEFRAME_RUNBOOK.md`, so AI coding tools receive the framework ownership
rules, change workflow, validation commands, device matrix, and release checklist
alongside the source they are modifying.

Use `--app-name "My App"`, `--package-name my-app`, or `--no-install` when needed.
The command refuses to overwrite a non-empty directory.

## Add Homeframe to a Vite React app

Install the framework package:

```bash
npm install @builtbyted/homeframe
npm install -D vite @vitejs/plugin-react typescript
```

Create `homeframe.config.ts`:

```ts
import { defineHomeframe } from '@builtbyted/homeframe/vite';

export default defineHomeframe({
  app: {
    id: '/',
    name: 'My App',
    shortName: 'My App',
    startUrl: '/',
    scope: '/',
    display: 'standalone',
    colorScheme: 'system',
    themeColor: '#172554',
    themeColorDark: '#020617',
    backgroundColor: '#172554',
    backgroundColorDark: '#020617',
    icon: './brand/icon-1024.png',
    // Optional and intentionally opt-in. Omit this to preserve the exact `icon`
    // silhouette on desktop Chrome/macOS without Chrome-added framing.
    maskableIcon: './brand/icon-maskable-1024.png',
    // Opaque adaptive-icon canvas; defaults to themeColor (not backgroundColor)
    // so Chrome/Android do not add a white plate around transparent artwork.
    maskableIconBackgroundColor: '#172554',
    appleTouchIcon: './brand/icon-ios-1024.png',
  },
  viewport: {
    selection: 'controls-only',
    snapshot: 'brand',
    bottomDock: 'avoid',
    // Optional: let route content remain visible behind the native keyboard.
    keyboardOcclusion: 'transparent',
  },
  router: { historyMode: 'auto' },
  nudges: {
    install: { minSessions: 2, minEngagedMs: 30_000 },
    notifications: { minSessions: 2, minEngagedMs: 45_000 },
  },
  serviceWorker: {
    update: { mode: 'automatic', reload: 'safe-point' },
    notifications: {
      applicationServerKey: process.env.VITE_VAPID_PUBLIC_KEY,
      subscriptionTransport: '/api/push/subscriptions',
    },
  },
});
```

Set `app.colorScheme` to `system` (the default), `light`, or `dark`. System mode emits adaptive browser metadata, critical canvas colors, and light/dark Apple startup images. A forced scheme locks the document canvas and generated assets; Homeframe separately avoids iOS's OS-owned light swipe fallback by selecting managed edge navigation in installed iOS/iPadOS web apps.

`viewport.keyboardOcclusion` defaults to `opaque`, which paints the configured dock surface beneath the native keyboard while it animates. Set it to `transparent` when the app should remain visually continuous behind the keyboard; Homeframe still measures the keyboard and moves only attachments whose keyboard policy is `avoid`. The mask covers only `--hf-keyboard-overlap`, the part of the shell the keyboard actually covers: the full keyboard in installed apps, whose shell stays full height, and nothing in a browser tab, whose shell already ends at the keyboard. Use the same variable for app padding that must clear the keyboard.

The router's default `historyMode: 'auto'` uses ordinary History API entries in Safari, Chrome, and desktop PWAs. Installed iOS/iPadOS web apps use a URL-synchronized managed stack plus left-edge Back and right-edge Forward gestures because WebKit's native snapshot view can fall back to an unpaintable system-white surface. Use `historyMode: 'browser'` to opt back into the native installed gesture, or `historyMode: 'managed'` to exercise the fallback in tests.

### iPhone Duo navigation

Pass the primary links to `AppShell.navigation` once. The [starter](./packages/scaffold/template/src/App.tsx)
uses this slot from [0.1.20](./docs/release-0.1.20.md). Use [0.1.23](./docs/release-0.1.23.md) or later for full-height installation and Split View. Existing apps can move their tab bar from `bottom` to `navigation`
and leave any composer in `bottom`.

```tsx
<AppShell
  header={<Header />}
  navigation={<PrimaryNavigation />}
  bottom={<Composer />}
>
  <AppScrollView><RouterOutlet /></AppScrollView>
</AppShell>
```

| Window | Primary links | `data-hf-navigation-layout` |
| --- | --- | --- |
| Installed iPhone Duo, closed or right Split View pane | Vertical rail on the right | `right-rail` |
| Installed iPhone Duo, left Split View pane | Vertical rail on the left | `left-rail` |
| Installed iPhone Duo, open in either orientation | Docked sidebar on the left | `sidebar` |
| Other windows, including Safari tabs | Bottom dock, unless a desktop sidebar is docked | `bottom` or `sidebar` |

The composer stays at the bottom in each layout. Use `bottomAttachment`
for a row that overlays content above the dock. It follows the bottom edge
when navigation moves to the side and no dock remains.

Style the links in a single column inside `[data-hf-navigation-rail]` and
`[data-hf-sidebar]`. Homeframe reserves the rail, handles safe areas and
scrolls long menus. The default `--hf-navigation-rail-width` is 68px. An
explicit `sidebar` supplies the wider menu on the open Duo and on desktop.
Without `navigation`, the existing `bottom` and `sidebar` behavior is unchanged.

Homeframe checks the installed iOS window dimensions on resize and resume.
[WebKit reports a continuous posture for both fully open and fully closed
displays](https://webkit.org/blog/18486/), and `screen.width` can lag behind
a display change. A split window or zoomed layout outside the supported sizes
uses standard navigation. See the [migration and test guide](./docs/adoption-runbook.md#adapt-primary-navigation-for-iphone-duo).

### Responsive desktop shell

Passing `sidebar` to `AppShell` enables its desktop grid at 900px while preserving the ordinary header/content/bottom layout below that breakpoint. The sidebar has an independently scrolling main region and a pinned `sidebarFooter`; it can remain expanded, collapse to an icon rail, or hide completely. Set `headerPlacement` to `sidebar`, `content`, or `full` to choose the header span. Wrap text in `AppSidebarLabel` so the framework can visually hide it in rail mode without removing accessible names.

```tsx
<AppShell
  header={<Header />}
  headerPlacement="full"
  sidebar={<PrimaryNavigation />}
  sidebarFooter={<AccountAndSidebarControls />}
  sidebarStorageKey="my-app:sidebar-mode"
>
  <AppScrollView>{children}</AppScrollView>
</AppShell>
```

Use `useAppSidebar()` inside the sidebar or its footer to read the current `expanded | rail | hidden` mode and call `setMode()` or `cycleMode()`. The controlled `sidebarMode` and `onSidebarModeChange` props are available when layout state belongs in application state. Override `--hf-sidebar-width` and `--hf-sidebar-rail-width` to fit the product. Homeframe narrows both below 1100px. Rail and hidden modes apply to docked sidebars.

Outside adaptive Duo layouts, the sidebar becomes a mobile flyout below 900px. Homeframe reserves space in the header row for a 44px menu button and supplies a close button inside the flyout. Both have accessible names and survive generic app `button` resets. Pass `mobileSidebarTrigger={false}` and place `<AppSidebarTrigger />` in your own header to move the menu button. It hides when the sidebar docks. Pass a node to replace either control, or set both `mobileSidebarTrigger` and `mobileSidebarDismiss` to `false` to use only the primary links on small screens.

For an established application whose shell DOM must remain intact during
adoption, set `manualComposition` and place one `AppHeader`, `AppScrollView`,
and `ViewportDock` yourself. Homeframe still owns shell state, viewport
geometry, keyboard policy, and portal placement without generating duplicate
convenience regions.

```tsx
<AppShell manualComposition className="existing-shell">
  <AppHeader>{header}</AppHeader>
  <AppScrollView>{route}</AppScrollView>
  <ViewportDock keyboard="hide">{navigation}</ViewportDock>
</AppShell>
```

### Full-height side panels

Use `AppShell.sidePanel` for tools, details, conversations, or other auxiliary UI:

```tsx
<AppShell
  header={<Header />}
  sidePanel={
    <SidePanel open={panelOpen} onOpenChange={setPanelOpen} side="right"
      aria-label="Workspace tools" header={<PanelTitle />} footer={<PanelActions />}>
      <PanelContent />
    </SidePanel>
  }
>
  <AppScrollView>{children}</AppScrollView>
</AppShell>
```

`side="left" | "right"` selects the physical edge. By default, a 400px panel
narrows the entire shell whenever at least 720px remains for the app. Below that
it overlays the app; below 768px it fills the UI. Configure these thresholds with
`width`, `minAppWidth`, and `mobileBreakpoint`. The available shell-container
width drives the choice, including window resize and zoom.

Keep one `SidePanel` mounted in the slot and change `open`. Its draft/scroll state
and the existing shell/header DOM survive opening, closing and resizing. The
body scrolls independently; header/footer slots remain reachable above the
keyboard. Overlay/fullscreen modes use dialog focus containment, an inert app,
Escape/backdrop dismissal, and focus restoration. The push presentation lets
the app remain interactive. Reduced motion is respected. Supply an accessible
name and app-owned content/styles; `--hf-side-panel-background` controls its
opaque surface. Import `SidePanel` from `@builtbyted/homeframe`.

### Deep links and permalinks

Every in-scope path, query string, and fragment is directly loadable as long as the production server rewrites document routes to the Homeframe entry document. The generated service worker applies the same scoped document fallback offline. The Pages example emits physical documents for its known routes so they return 200 immediately, plus a matching `404.html` shell for unknown dynamic routes.

`history.state` remains private to one browser history entry and is not shareable. Put durable view state in the URL instead:

```tsx
const permalink = usePermalink();

const shareUrl = permalink.create({
  to: '/projects/42',
  view: { tab: 'activity', filter: ['open', 'assigned'] },
  scroll: { anchor: 'comment-7', offset: 12 },
});

const { scrollKey, direction, scrollBehavior, permalinkScroll } =
  useRouteScrollRestoration();

<AppScrollView
  scrollKey={scrollKey}
  navigationType={direction}
  scrollBehavior={scrollBehavior}
  permalinkScroll={permalinkScroll}
>
  <article id="comment-7">…</article>
</AppScrollView>;
```

The path identifies the route/view, `view` patches ordinary query parameters, and the fragment targets either an element `id` or `data-hf-permalink-anchor`. Prefer stable semantic anchors when possible. Use `scroll: 'current'` to capture the exact internal scroll position into `__hf_scroll` when pixel-level restoration is genuinely useful. Both forms retry while async route content arrives and yield immediately to user scrolling.

The live kitchen sink includes a **Deep links & permalinks** lab with query-controlled layout/filter state, an anchor permalink, and exact-position capture.

### Reactive framework state

Homeframe exposes state through narrowly subscribed hooks instead of injecting a giant props object. Apps can consume a hook in a container and pass the result into any app-owned component:

| Hook | Reactive state |
| --- | --- |
| `useKeyboard()` | `opening`, `open`, `closing`, or `closed`; height and geometry source |
| `useViewport()` / `useSafeArea()` / `useDisplayMode()` | visual and stable dimensions, offsets, scale, all safe-area insets, browser/standalone/fullscreen mode |
| `useDuoLayout()` | `'outer'` or `'inner'` for matching installed iOS windows, `null` otherwise |
| `useNavigationGesture()` | `idle`, `tracking`, `committing`, or `cancelling`; Back/Forward direction, progress, delta, and commit threshold |
| `useRouterSnapshot()` / `useNavigationDirection()` | URL, route match/params/data, entry key/index, push/replace/reload/Back/Forward direction, loading/error status |
| `usePermalink()` | decoded portable view/scroll state and the share-ready URL builder |
| `useAppLifecycle()` | `booting`, `visible`, `hidden`, or `restoring`; persisted-page and visibility timestamps |
| `useServiceWorker()` / `useHomeframeUpdate()` | worker build, update readiness, deferrals, guards, errors, and actions |
| `useInstallCapability()` / `useNotificationCapability()` | eligibility, blockers, permission/subscription state, and user-gesture actions |

Non-React code can use `subscribeRuntimeEvents()`. The same local event stream includes viewport, lifecycle, route, navigation-gesture, worker, install, notification, recovery, and diagnostic transitions; telemetry is opt-in and app-owned.

Desktop apps that opt into `displayOverride: ['window-controls-overlay',
'standalone']` can pass `windowControlsOverlay` to `AppHeader` and place draggable
title-bar content in `HomeframeWindowDragRegion`. Homeframe consumes Chromium's
`titlebar-area-*` environment values while interactive descendants remain
non-draggable.

Add the adapter to Vite:

```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { homeframe } from '@builtbyted/homeframe/vite';
import homeframeConfig from './homeframe.config';

export default defineConfig({ plugins: [react(), homeframe(homeframeConfig)] });
```

Use an intentionally empty document head and a stable root:

```html
<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8"></head>
  <body><div id="homeframe-root"></div><script type="module" src="/src/main.tsx"></script></body>
</html>
```

Import the framework styles once and contain the app in its shell:

```tsx
import '@builtbyted/homeframe/styles.css';
import type { ReactNode } from 'react';
import {
  AppScrollView,
  AppShell,
  AppViewport,
  HomeframeProvider,
} from '@builtbyted/homeframe';

export function Root({ navigation, children }: { navigation: ReactNode; children: ReactNode }) {
  return (
    <HomeframeProvider>
      <AppViewport>
        <AppShell header="My App" navigation={navigation}>
          <AppScrollView>{children}</AppScrollView>
        </AppShell>
      </AppViewport>
    </HomeframeProvider>
  );
}
```

The build embeds the serializable client policy before the application bundle,
so `<HomeframeProvider>` and `createHomeframeRouter()` automatically consume this
configuration. Apps only pass a React-side override for non-serializable adapters
or deliberate test overrides; there is no second update, viewport, nudge, or
notification configuration to keep in sync.

For a complete router and shell composition, follow [examples/kitchen-sink/src/App.tsx](./examples/kitchen-sink/src/App.tsx).

Viewport-owned dialogs and tools can use `FloatingWindow`. Its default desktop
presentation remains a padded floating panel; set
`desktopPresentation="fullscreen"` when a maximized tool must occupy the entire
Homeframe portal above the header, navigation, and every safe-area edge. The
independent `mobilePresentation="fullscreen" | "sheet"` option continues to own
the compact/PWA treatment.

## Headless install and notification UI

Homeframe makes policy and capability state available without imposing a design:

```tsx
const install = useInstallCapability();
const notifications = useNotificationCapability();

if (install.eligible) return <MyInstallCard capability={install} />;
if (notifications.eligible) return <MyNotificationCard capability={notifications} />;
```

On iOS, the install capability supplies customizable manual Share → Add to Home Screen instructions. Notification permission is requested only from an app-owned user gesture, and iOS browser mode reports `requires-install`. A push delivery server and public VAPID key are still required; Homeframe never embeds a private key in browser code.

iOS may prefer the document's generated Apple touch icon over the manifest icon.
Use `app.appleTouchIcon` when the iOS treatment differs. The generated maskable
icon uses an opaque app-color canvas and contains source artwork within the
standard maskable safe circle instead of cropping it silently.

Homeframe content-versions the generated manifest, install icons, Apple touch
icon, favicon, and startup images in browser metadata. Changing source artwork
therefore changes the referenced URL and bypasses stale CDN and browser cache
entries without changing the app's manifest identity.

## Verification

```bash
npm test
npm run doctor
```

The repository also includes a native XCUITest harness in `tests/ios` for both
Mobile Safari and the actual installed Home Screen app viewport contract.
Simulator coverage is a regression gate, not a substitute for the physical-device
release matrix in the spec.

All authored JavaScript-runtime source, Node tooling, tests, and configuration are strict TypeScript. `npm run check:typescript` rejects `.js`, `.jsx`, `.mjs`, or `.cjs` source outside generated/dependency directories. CSS, HTML, JSON, and the native XCUITest harness remain in their platform-native formats; generated package and app output is JavaScript under `dist`.

## npm packages

- `@builtbyted/homeframe`: the complete framework. React shell and router APIs are
  exported at the package root; advanced APIs are available from `/react`,
  `/router`, `/runtime`, `/sw`, `/vite`, and `/eslint-plugin`. It also installs the
  `homeframe` CLI binary.
- `scaffold-homeframe-app`: runnable starter generator with AI coding guardrails,
  used through `npx scaffold-homeframe-app`.
