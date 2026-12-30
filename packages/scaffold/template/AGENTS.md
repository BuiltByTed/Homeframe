# Homeframe coding-agent contract

Read `docs/HOMEFRAME_RUNBOOK.md` before changing application architecture. Treat
that runbook and `homeframe.config.ts` as required project context.

## Non-negotiable boundaries

- Keep exactly one `HomeframeProvider`, one `HomeframeRouterProvider`, one
  top-level `AppViewport`, one `AppShell`, and one active primary `AppScrollView`.
- Mount `AppShell` above `RouterOutlet`. Keep the active `AppScrollView` inside
  that persistent shell and around the outlet; it may be keyed by route for scroll
  restoration. Route components render page content only. Never put `AppShell`,
  `AppViewport`, or a page-frame wrapper that creates either one inside a route
  element; the shell and header DOM nodes must retain identity across navigation.
- Compose persistent chrome through `AppShell`. The document itself must never
  scroll.
- Keep the framework-owned header wrapper and top safe-area backing opaque using
  the app colors generated from `homeframe.config.ts`. Do not apply transparency,
  `backdrop-filter`, or `-webkit-backdrop-filter` to `[data-hf-header]`; style an
  inner app header instead.
- Pass the primary links once through `AppShell.navigation`. Homeframe moves
  them from the usual bottom dock to a right rail on the closed iPhone Duo and
  a sidebar on the open Duo in an installed iOS app. Keep link labels accessible
  and tap targets at least 44 by 44 CSS pixels in every layout.
- Put a separate composer or other persistent bottom controls in `AppShell.bottom`
  or a `ViewportDock`/`KeyboardDock`. Do not position app-owned controls against
  the browser viewport.
- Put content that must remain attached below the header or above the bottom
  dock in `AppShell.headerAttachment`/`bottomAttachment`, or use one measured
  `ViewportAttachment` per edge. Compose multiple controls inside that one
  attachment. Do not use app-authored `position: fixed` or `position: sticky`.
- For a bottom control that must overlay content and still follow the software
  keyboard, use `placement="overlay" keyboard="avoid"`. Do not recreate its
  three-edge placement, keyboard translation, or safe-area geometry in app CSS.
- Do not use `100vh`, `100dvh`, `window.innerHeight`, direct `visualViewport`
  measurements, document scrolling, or hand-written safe-area geometry. Use
  Homeframe CSS variables and hooks.
- Do not register a service worker, author a web manifest, or add viewport,
  theme-color, Apple icon, startup-image, or app-capable tags. The
  `@builtbyted/homeframe/vite` adapter generates and owns them.
- Preserve `app.id`, `app.scope`, `app.startUrl`, and the deployed worker URL once
  the app has users. These values are installation identity, not ordinary config.
- Keep `splash.appleStatusBarStyle: 'default'`. Doctor must verify exactly one
  generated status-bar declaration and a matching bootstrap. A source-only check
  cannot certify installation metadata. Affected older Home Screen installations
  may need removal and re-addition after protecting local data; never change app
  identity to force this migration.
- Use the `AppShell.sidePanel` slot and `SidePanel` for a full-height auxiliary
  panel on either side. Keep the panel mounted and toggle `open`; Homeframe owns
  responsive push/overlay/fullscreen layout, focus, safe areas and keyboard sizing.
- Adding `AppShell.sidebar` alongside `navigation` supplies the open Duo menu and
  enables the desktop sidebar. Outside Duo layouts it becomes a framework-owned
  flyout below 900px. Never add a second hamburger or close button.
  Use `mobileSidebarTrigger={false}` plus `<AppSidebarTrigger />`
  to move the menu button into your header, or set both `mobileSidebarTrigger`
  and `mobileSidebarDismiss` to `false` when the sidebar is desktop-only.
- Never draw an app-owned launch or loading screen with a centered logo. Hold the
  Homeframe splash with `useHomeframeReadiness().hold(...)` or use
  `HomeframeSplash`; anything else drops the logo below the startup image.
- For app padding that must clear the software keyboard, use
  `--hf-keyboard-overlap` (the part of the shell the keyboard covers), not
  `--hf-keyboard-height`.
- Use `HomeframeInput`, `HomeframeTextarea`, or `HomeframeSelect` for editable
  controls. All rendered editable text must be at least 16 CSS px.
- Use the Homeframe router, `Link`/`NavLink`, route scroll restoration, and URL
  state/permalinks. Do not replace it with page reloads or a second router.
- Keep `@builtbyted/homeframe` pinned to an exact version.
- Keep application code in strict TypeScript. Do not add JavaScript source files.

## Change workflow

1. Inspect the current shell, route, and `homeframe.config.ts` before editing.
2. Decide whether the change is product UI or framework-owned browser behavior.
3. Implement product UI inside existing Homeframe primitives. If a required
   primitive is missing, stop and identify the framework gap instead of bypassing
   its ownership boundary.
4. Preserve real links, accessible names, focus behavior, reduced motion, and
   light/dark surfaces.
5. Run `npm run check` before declaring the change complete.
6. For viewport, keyboard, safe-area, routing, lifecycle, install, notification,
   or worker changes, complete the device checks in the runbook.

## Definition of done

- `npm run typecheck`, `npm run build`, and `npm run doctor` pass.
- `window.scrollY` remains zero on every route.
- The header does not move when the keyboard opens.
- The same shell and header nodes survive route navigation, exactly one primary
  scroller remains active, the top safe-area surface is opaque, and computed
  backdrop filters are `none`.
- The bottom dock follows keyboard geometry without exposing content behind it.
- Folding and unfolding the installed app preserves the route, draft and
  scroller. Only one set of primary links is visible at a time.
- A user can scroll a long route/thread while the keyboard is open without the
  framework restoring an old scroll position or oscillating the shell.
- The native startup image and HTML splash keep the logo at the same full-screen
  center with no intermediate jump.
- Back/Forward, deep links, reload, offline launch, and update activation preserve
  the expected route and state.
- No duplicate framework ownership was introduced.
- `homeframe doctor --strict` reports no `HF_UNTRACKED_VIEWPORT_UI` warnings;
  app-owned fixed/sticky CSS is a build failure, not an accepted workaround.
