import type { HomeframeConfig } from './types.js';

export function criticalCss(config: HomeframeConfig): string {
  const configuredScheme = config.app.colorScheme ?? 'system';
  const lightBackground = config.app.backgroundColor;
  const darkBackground = config.app.backgroundColorDark ?? lightBackground;
  const background = configuredScheme === 'dark' ? darkBackground : lightBackground;
  const cssScheme = configuredScheme === 'system'
    ? 'light dark'
    : `only ${configuredScheme}`;
  const adaptiveBackground = configuredScheme === 'system'
    ? `@media(prefers-color-scheme:dark){:root{--hf-app-background:${darkBackground};background:${darkBackground}}}`
    : '';
  // Do not position:fixed the document itself. WebKit clips a fixed root above
  // the standalone bottom scene inset (WebKit 237961/301108), producing the
  // exact empty strip Homeframe is intended to prevent. The document remains
  // immobile through overflow:hidden while AppViewport owns viewport geometry.
  //
  // Native startup bitmaps use the physical screen center. In an installed
  // full-screen iOS window the head bootstrap marks the root with
  // data-hf-splash-canvas=screen and publishes the physical screen height. The
  // splash canvas then becomes a screen-sized box anchored to the bottom of the
  // layout viewport (the WebView bottom is the physical screen bottom even when
  // an opaque status bar moves its top edge down), so plain grid centering lands
  // on the physical screen center. No JS measurement of the live viewport is
  // involved, so cold-launch settling cannot move the logo. Keep this independent
  // of runtime shell/safe-area updates.
  const surfaces = ':is(#homeframe-boot-splash,[data-hf-react-splash])';
  const screenCanvas = ':root[data-hf-splash-canvas=screen]';
  return [
    `:root{--hf-app-background:${background};--hf-color-scheme:${cssScheme};background:${background};color-scheme:var(--hf-color-scheme)}`,
    'html,body,#homeframe-root{width:100%;margin:0;overflow:hidden;background:var(--hf-app-background)}html,body{height:100vh;min-height:100vh;overscroll-behavior:none}#homeframe-root{height:100%}',
    '#homeframe-boot-splash{position:fixed;z-index:2147483647;top:0;left:0;width:100vw;height:100vh;display:grid;place-items:center;color:CanvasText;background:var(--hf-app-background);font:600 17px/1.2 system-ui,-apple-system,sans-serif;transition:opacity 160ms ease}',
    '#homeframe-boot-splash img{grid-area:1/1;width:var(--hf-splash-logo-size,22vmin);height:var(--hf-splash-logo-size,22vmin);object-fit:contain}',
    '#homeframe-boot-splash span{position:absolute;top:calc(50% + var(--hf-splash-logo-size,22vmin) / 2 + 16px);right:max(16px,env(safe-area-inset-right));left:max(16px,env(safe-area-inset-left));text-align:center}',
    `${screenCanvas} #homeframe-boot-splash{top:auto;bottom:0;height:var(--hf-splash-canvas-height)}`,
    // A React splash shares the boot canvas so app-rendered launch content
    // (for example a logo inside HomeframeSplash) cannot shift the handoff.
    `${screenCanvas} [data-hf-react-splash]{position:fixed;inset:auto 0 0;height:var(--hf-splash-canvas-height)}`,
    // Duo launch artwork is sized to the current window, including Split View.
    // Container units keep both logo axes and the title on the same scale.
    `:root[data-hf-splash-canvas=window] ${surfaces}{position:fixed;inset:0;width:auto;height:auto;container-type:size;--hf-splash-logo-size:22cqmin}`,
    `${surfaces}{visibility:hidden;opacity:0;pointer-events:none}`,
    `:root[data-hf-splash-enabled=true]:not([data-hf-ready=true]) ${surfaces},:root[data-hf-splash-enabled=true][data-hf-splash-visible=brand] ${surfaces},:root[data-hf-splash-visible=privacy] ${surfaces}{visibility:visible;opacity:1;pointer-events:auto}`,
    '#homeframe-boot-splash>[data-hf-snapshot-content]{display:none}:root[data-hf-splash-visible=privacy] #homeframe-boot-splash>:is(img,span){display:none}:root[data-hf-splash-visible=privacy] #homeframe-boot-splash>[data-hf-snapshot-content]{display:block}',
    adaptiveBackground,
    '@media(prefers-reduced-motion:reduce){#homeframe-boot-splash{transition:none}}',
  ].join('');
}
