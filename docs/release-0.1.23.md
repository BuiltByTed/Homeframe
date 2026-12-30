# Homeframe 0.1.23

The installed iPhone Duo shell puts compact navigation on the outside edge
of each Split View pane. Swapping panes can change the safe area without
resizing the window. The shell follows the inset while retaining the route
and focused control. The cover keeps the right rail.

Style both edges with `[data-hf-navigation-rail]`. The navigation layout
attribute now includes `left-rail`. Both narrow panes still report
`useDuoLayout() === 'outer'`.

Apps that place the open portrait header beside the clock can opt into
[full-height installation](./ios-status-bar-migration.md#iphone-duo).
Existing icons can retain a smaller viewport.
