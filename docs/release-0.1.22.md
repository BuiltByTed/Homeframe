# Homeframe 0.1.22

This preview of `@builtbyted/homeframe` and `scaffold-homeframe-app` includes
the [smaller Home Screen windows](./release-0.1.21.md) and corrects a fold
that could leave the right rail on the open display.

An iOS resize event can temporarily expose the old width after rotation.
Homeframe now checks the layout again before the next paint and observes the
document root for delayed changes. The shell and its route stay mounted.
No additional app listener or change to installation metadata is needed.
