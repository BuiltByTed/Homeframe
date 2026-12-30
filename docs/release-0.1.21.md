# Homeframe 0.1.21

This preview updates `@builtbyted/homeframe` and `scaffold-homeframe-app`.

iOS can reserve a strip along an edge of a Home Screen app, leaving a smaller
layout viewport with no corresponding safe-area inset. The shell now recognizes
these windows during launch, rotation, folding and resume. The right rail fits
the cover and compact split view. The sidebar docks on the open display in
both orientations. Safari tabs keep their usual navigation.

Update the package and lockfile, rebuild the app and publish a new worker
revision. Apps that already supply `AppShell.navigation` need no markup changes.
Keep the existing manifest identity, scope and worker URL.
