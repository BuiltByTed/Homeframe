import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const styles = await readFile(resolve(process.cwd(), 'packages/runtime/src/styles.css'), 'utf8');
// Limit nested selector checks to the docked shell. A flyout must not inherit
// the stored desktop mode or reserve an attachment offset.
const dockedStyles = [...styles.matchAll(
  /\[data-hf-shell\]\[data-hf-sidebar-layout='docked'\]\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g,
)].map((match) => match[1]).join('\n');

describe('runtime structural CSS', () => {
  it('adds keyboard-overlap trailing range to content scroll views', () => {
    expect(styles).toMatch(/\[data-hf-keyboard-target='content'\]\s+\[data-hf-scroll-view\]::after\s*\{[^}]*height:\s*var\(--hf-keyboard-overlap\)/s);
  });

  it('masks only the keyboard-covered part of the shell, never the raw keyboard height', () => {
    expect(styles).toMatch(/\[data-hf-shell\]::after\s*\{[^}]*height:\s*var\(--hf-keyboard-overlap\)/s);
    expect(styles).toMatch(/\[data-hf-side-panel\]\s*\{[^}]*height:\s*calc\(100% - var\(--hf-keyboard-overlap\)\)/s);
  });

  it('keeps the mobile sidebar close row out of the flexible navigation row', () => {
    expect(styles).toMatch(/\[data-hf-sidebar\]\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto/s);
    expect(styles).toMatch(/\[data-hf-mobile-sidebar-dismiss\]\s*\{[^}]*grid-row:\s*1/s);
    expect(styles).toMatch(/\[data-hf-sidebar-content\]\s*\{[^}]*grid-row:\s*2/s);
    expect(styles).toMatch(/\[data-hf-sidebar-footer\]\s*\{[^}]*grid-row:\s*3/s);
  });

  it('applies rail and hidden sidebar modes to the docked layout at any width', () => {
    expect(dockedStyles).toMatch(/&\[data-hf-sidebar-mode='rail'\] \[data-hf-sidebar-label\]\s*\{[^}]*clip:\s*rect\(0 0 0 0\)/s);
    expect(dockedStyles).toMatch(/&\[data-hf-sidebar-mode='hidden'\] \[data-hf-sidebar\]\s*\{[^}]*opacity:\s*0/s);
    expect(dockedStyles).toMatch(/& > \[data-hf-mobile-sidebar-trigger\],[^{}]*\[data-hf-mobile-sidebar-dismiss\],[^{}]*\[data-hf-sidebar-trigger\]\s*\{[^}]*display:\s*none/s);
  });

  it('keeps default sidebar icon buttons unlayered so element-level app button resets cannot restyle them', () => {
    const iconButtonRule = styles.indexOf('\n[data-hf-sidebar-icon-button] {');
    expect(iconButtonRule).toBeGreaterThan(0);
    const before = styles.slice(0, iconButtonRule).replace(/\/\*[\s\S]*?\*\//g, '');
    const depth = [...before].reduce((sum, character) =>
      sum + (character === '{' ? 1 : character === '}' ? -1 : 0), 0);
    expect(depth).toBe(0);
    expect(styles).toMatch(/\n\[data-hf-sidebar-icon-button\] \{[^}]*width:\s*44px[^}]*padding:\s*0[^}]*border:\s*0[^}]*background:\s*transparent/s);
  });

  it('can leave the app visible beneath the native keyboard without an occlusion mask', () => {
    expect(styles).toMatch(/data-hf-keyboard-occlusion='transparent'[^{}]*\[data-hf-shell\]::after\s*\{[^}]*display:\s*none/s);
  });

  it('stops edge navigation guards outside every measured viewport attachment', () => {
    expect(styles).toMatch(/\[data-hf-edge-guard\]\s*\{[^}]*top:\s*calc\(var\(--hf-header-height\) \+ var\(--hf-top-attachment-height\)\)/s);
    expect(styles).toMatch(/\[data-hf-edge-guard\]\s*\{[^}]*bottom:\s*calc\(var\(--hf-bottom-height\) \+ var\(--hf-bottom-attachment-height\) \+ var\(--hf-dock-keyboard-offset\)\)/s);
  });

  it('keeps dock placement independent from keyboard avoidance', () => {
    expect(styles).toMatch(/\[data-hf-dock\]:is\([^)]*\[data-hf-dock-placement='overlay'\][^)]*\)[^{]*\{[^}]*position:\s*fixed/s);
    expect(styles).toMatch(/:is\([^)]*\[data-hf-dock\][^)]*data-hf-attachment-anchor='dock'[^)]*\)\[data-keyboard-policy='avoid'\]\s*\{[^}]*var\(--hf-dock-keyboard-offset\)/s);
    expect(styles).toMatch(/data-hf-keyboard-motion='tracking'[\s\S]*data-keyboard-policy='avoid'[\s\S]*transition-duration:\s*0ms/);
    expect(styles).toMatch(/data-hf-header-overlay='true'[\s\S]*padding-top:\s*var\(--hf-header-height\)/);
  });

  it('positions measured viewport attachments without visual styling', () => {
    expect(styles).toMatch(/\[data-hf-viewport-attachment\]\s*\{[^}]*position:\s*absolute[^}]*right:\s*0[^}]*left:\s*0/s);
    expect(styles).toMatch(/data-hf-attachment-anchor='header'\]\s*\{[^}]*top:\s*var\(--hf-header-height\)/s);
    expect(styles).toMatch(/data-hf-attachment-anchor='dock'\]\s*\{[^}]*bottom:\s*var\(--hf-bottom-height\)/s);
  });

  it('keeps attachments inside the content column alongside a docked sidebar', () => {
    expect(dockedStyles).toMatch(/& > \[data-hf-viewport-attachment\]\[data-hf-attachment-anchor='dock'\]\s*\{[^}]*left:\s*var\(--hf-active-sidebar-width\)/s);
    expect(dockedStyles).toMatch(/&\[data-hf-header-placement='content'\]\s*> \[data-hf-viewport-attachment\]\[data-hf-attachment-anchor='header'\]\s*\{[^}]*left:\s*var\(--hf-active-sidebar-width\)/s);
  });

  it('gives a dock attachment safe-bottom ownership only without a real dock', () => {
    expect(styles).toMatch(/\[data-hf-shell\]\[data-hf-has-dock='false'\][^{}]*> \[data-hf-viewport-attachment\]\[data-hf-attachment-anchor='dock'\][^{]*\{[^}]*padding-bottom:\s*var\(--hf-effective-safe-bottom\)/s);
  });

  it('removes a keyboard-covered manual dock from an avoiding attachment anchor', () => {
    expect(styles).toMatch(/data-hf-keyboard-target='dock'[^{}]*data-hf-bottom-keyboard-policy='manual'[^{}]*data-hf-attachment-anchor='dock'[^{}]*data-keyboard-policy='avoid'[^{}]*\{[^}]*bottom:\s*0/s);
  });

  it('places floating windows above chrome and promotes them to full-screen on mobile', () => {
    expect(styles).toMatch(/\[data-hf-viewport\]\s*\{[^}]*isolation:\s*isolate/s);
    expect(styles).toMatch(/\[data-hf-shell\]\s*\{[^}]*z-index:\s*0/s);
    expect(styles).toMatch(/\[data-hf-floating-window-layer\]\s*\{[^}]*z-index:\s*1200[^}]*inset:\s*0/s);
    expect(styles).toMatch(/@media \(max-width: 900px\)[\s\S]*data-hf-floating-mobile='fullscreen'[\s\S]*> \[data-hf-floating-window\][^{]*\{[^}]*width:\s*100%[^}]*height:\s*100%/s);
    expect(styles).toMatch(/data-hf-floating-window-layer\]:is\([\s\S]*data-hf-floating-mobile='fullscreen'[\s\S]*\)\s*\{[^}]*top:\s*var\(--hf-viewport-y\)[^}]*left:\s*var\(--hf-viewport-x\)[^}]*width:\s*var\(--hf-viewport-width\)[^}]*height:\s*var\(--hf-viewport-height\)/s);
    expect(styles).toMatch(/data-hf-floating-mobile='fullscreen'[\s\S]*> \[data-hf-floating-window\][^{]*\{[^}]*padding-bottom:\s*var\(--hf-effective-safe-bottom\)/s);
    expect(styles).toMatch(/data-hf-floating-mobile='sheet'[\s\S]*> \[data-hf-floating-window\][^{]*\{[^}]*padding-bottom:\s*var\(--hf-effective-safe-bottom\)/s);
  });

  it('gives desktop fullscreen windows final ownership of their geometry', () => {
    expect(styles).toMatch(/data-hf-floating-desktop='fullscreen'[\s\S]*> \[data-hf-floating-window\][^{]*\{[^}]*width:\s*100%\s*!important[^}]*min-width:\s*0\s*!important[^}]*max-width:\s*none\s*!important[^}]*height:\s*100%\s*!important[^}]*min-height:\s*0\s*!important[^}]*max-height:\s*none\s*!important/s);
  });

  it('allows ordinary desktop selection without weakening compact touch surfaces', () => {
    expect(styles).not.toMatch(/\[data-hf-selection='allow-desktop'\]\s*\{[^}]*user-select:\s*none[^}]*\}\s*(?![\s\S]*@media)/s);
    expect(styles).toMatch(/@media \(max-width: 900px\)[\s\S]*\[data-hf-selection='allow-desktop'\]\s*\{[^}]*user-select:\s*none/s);
    expect(styles).toMatch(/\[data-hf-selection='allow-desktop'\] :is\([\s\S]*\[data-hf-selectable\][\s\S]*\)\s*\{[^}]*user-select:\s*text/s);
  });
});
