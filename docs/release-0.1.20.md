# Homeframe 0.1.20

`@builtbyted/homeframe` and `scaffold-homeframe-app` advance to 0.1.20. This is
a preview release. The starter uses adaptive navigation by default.

## iPhone Duo

- In the installed app, `AppShell.navigation` puts primary links in a right rail
  when the Duo is closed and in a docked sidebar when open in portrait or
  landscape. An explicit `sidebar` supplies the wider menu.
- The framework keeps the route mounted and recalculates keyboard geometry
  when the window changes width, including folds without rotation.
- `useDuoLayout()` returns `'outer'`, `'inner'` or `null` from the installed iOS
  window dimensions. [WebKit reports both fully closed and fully open displays
  as continuous](https://webkit.org/blog/18486/). Safari tabs and other window
  sizes keep the standard layout.
- The Vite adapter generates Apple startup images for both displays in both
  orientations. The splash centers in the current window if the old display
  dimensions persist after a fold.

## Upgrade

```bash
npm install --save-exact @builtbyted/homeframe@0.1.20
```

Move primary links from `bottom` to `navigation` to opt in. Keep a composer in
`bottom` or use `bottomAttachment` for an overlay. Existing shells without the
new slot retain their original placement. Preserve the manifest identity, scope,
worker URL and `splash.appleStatusBarStyle: 'default'`.

Follow the [migration and layout examples](./adoption-runbook.md#adapt-primary-navigation-for-iphone-duo).
Rebuild, run strict doctor, then test folding and unfolding with an unfinished
draft and the keyboard open. Verify native launch and navigation on hardware
as part of the physical-device release matrix.
