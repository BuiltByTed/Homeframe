# Homeframe 0.1.19

Both `@builtbyted/homeframe` and `scaffold-homeframe-app` advance to 0.1.19.
The starter pins the matching framework version. This remains a 0.1.x preview
release; native-device acceptance is separate from automated validation.

## iOS launch splash

- The HTML launch splash no longer measures the live viewport. In installed
  full-screen iOS windows it uses a canvas the size of the physical screen,
  pinned to the bottom of the layout viewport, which is also the bottom of the
  physical screen when an opaque status bar moves the WebView's top edge down.
  Ordinary centering then matches the native startup image from the first frame.
  A stale cold-launch `innerHeight`, unsettled viewport units, or a missing
  `resize` event can no longer leave the logo below the startup image.
- `HomeframeSplash` content shares the same canvas, so app-rendered launch
  content lines up with the native image.
- Apple startup images are generated for iPhone Air and the 11-inch and 13-inch
  M4 iPad Pro displays.

## Mobile sidebar

- Below 900px, the default sidebar controls are 44px menu and close icon buttons
  with accessible names. They hold their shape when the app has generic
  element-level `button` styles.
- The menu button is vertically centered on the header row, and the header
  reserves its column so it no longer covers app brand or title content.
- The flyout close row no longer takes the flexible grid row and pushes the
  navigation to the bottom. The flyout respects safe areas and shows a backdrop.
- Desktop rail and hidden modes apply only on desktop. A stored desktop mode no
  longer hides labels or the whole flyout on mobile.
- `AppSidebarTrigger` hides itself at the desktop breakpoint inside a sidebar
  shell. The mobile flyout, `mobileSidebarTrigger`, and `mobileSidebarDismiss`
  are now documented.

## Software keyboard

- New `--hf-keyboard-overlap`: the part of the shell covered by the keyboard.
  It equals the keyboard height while the shell keeps stable geometry and zero
  while a browser-tab shell already ends at the keyboard. The opaque keyboard
  mask, content scroll spacer, side-panel height, and focused-control reveal use
  it. Browser tabs no longer paint a blank keyboard-height band over visible
  content.
- Residual keyboard geometry that WebKit leaves after blur is released after one
  second without editable focus instead of keeping the mask on screen.

## Upgrade

Pin `@builtbyted/homeframe` to `0.1.19`, update the lockfile, rebuild, run strict
doctor, and deploy the matching artifacts. Preserve installed-app identity and
scope, and keep `splash.appleStatusBarStyle` set to `default`.

- Remove app-owned menu/close buttons that duplicate the framework flyout
  controls, or pass `mobileSidebarTrigger={false}` and render
  `<AppSidebarTrigger />` in the app header. Apps whose sidebar is desktop-only
  can set both `mobileSidebarTrigger` and `mobileSidebarDismiss` to `false`.
- Remove app CSS that offset header content to avoid the old floating trigger.
- Replace `--hf-keyboard-height` with `--hf-keyboard-overlap` in app padding that
  must clear the keyboard.
- Remove app-owned launch/loading screens with a centered logo. Use readiness
  holds or `HomeframeSplash`.

Native installed iOS launch appearance still requires device verification.
