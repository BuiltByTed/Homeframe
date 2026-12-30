import { expect, test, type Page } from '@playwright/test';

// Installed WebKit reports the current window while screen.width may still
// describe the display the app launched on. Exercise a single live document.
const closed = { width: 466, height: 657, right: 84 };
const open = { width: 951, height: 648, right: 84 };
const upright = { width: 669, height: 930, top: 61 };
type WindowSize = { width: number; height: number; top?: number; right?: number; left?: number };

async function changeDisplay(page: Page, size: WindowSize) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.evaluate(({ top = 0, left = 0, right = 0 }) => {
    const probe = document.querySelector<HTMLElement>('[data-hf-safe-area-probe]')!;
    probe.style.padding = `${top}px ${right}px 34px ${left}px`;
    window.dispatchEvent(new Event('resize'));
  }, size);
  await expect.poll(() => page.locator('[data-hf-shell]').evaluate(node => node.clientWidth))
    .toBe(size.width);
  await expect.poll(() => page.locator('html').evaluate(node =>
    parseFloat(getComputedStyle(node).getPropertyValue('--hf-safe-right')))).toBe(size.right ?? 0);
  await expect.poll(() => page.locator('html').evaluate(node =>
    parseFloat(getComputedStyle(node).getPropertyValue('--hf-safe-top')))).toBe(size.top ?? 0);
}

async function launchInstalled(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    Object.defineProperties(screen, { width: { value: 466 }, height: { value: 678 } });
  });
  await page.setViewportSize(closed);
  await page.goto('/?e2e=1');
  await expect(page.locator('[data-hf-navigation-rail]')).toBeVisible();
  await changeDisplay(page, closed);
}

test('installed Duo moves navigation without replacing the route, focus or draft', async ({ page }) => {
  await launchInstalled(page);
  const shell = page.locator('[data-hf-shell]');
  const rail = page.locator('[data-hf-navigation-rail]');
  const sidebar = page.locator('[data-hf-sidebar]');
  const links = rail.getByRole('link');
  await expect(links).toHaveCount(4);
  const items = await links.evaluateAll(nodes => nodes.map(link => link.getBoundingClientRect().toJSON()));
  for (const [index, item] of items.entries()) {
    expect(item.x).toBeGreaterThanOrEqual(closed.width - closed.right);
    expect(item.height).toBeGreaterThanOrEqual(44);
    expect(item.width).toBeGreaterThanOrEqual(44);
    expect(item.top).toBeGreaterThanOrEqual(index ? items[index - 1].bottom : 168);
    expect(item.bottom).toBeLessThanOrEqual(closed.height - 34);
  }
  await rail.getByRole('link', { name: 'Keyboard' }).click();
  const composer = page.getByRole('textbox', { name: 'Persistent composer' });
  await composer.fill('Keep this draft');
  const original = await composer.elementHandle();
  for (const [size, layout] of [
    [{ width: 867, height: 669 }, 'sidebar'],
    [{ width: 469, height: 669 }, 'left-rail'],
    [{ width: 469, height: 669, right: 84 }, 'right-rail'],
    [{ width: 469, height: 669 }, 'left-rail'],
    [{ width: 382, height: 678 }, 'right-rail'],
    [{ width: 669, height: 869 }, 'sidebar'],
    [{ width: 951, height: 669, right: 84 }, 'sidebar'],
    [{ width: 669, height: 951, top: 82 }, 'sidebar'],
    [{ width: 951, height: 587, right: 84 }, 'sidebar'],
    [{ width: 867, height: 587 }, 'sidebar'],
    [{ width: 594, height: 466 }, 'right-rail'],
    [open, 'sidebar'], [upright, 'sidebar'], [{ width: 951, height: 669, top: 61 }, 'sidebar'],
    [{ width: 678, height: 445, right: 84 }, 'right-rail'],
    [{ width: 678, height: 445, left: 84 }, 'right-rail'], [closed, 'right-rail'],
  ] as const) {
    await changeDisplay(page, size);
    await expect(shell).toHaveAttribute('data-hf-navigation-layout', layout);
    await expect(page).toHaveURL(/\/keyboard$/);
    await expect(composer).toHaveValue('Keep this draft');
    expect(await original!.evaluate(node => node === document.activeElement)).toBe(true);
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(1);
    await expect(page.locator('[data-hf-dock], [data-hf-mobile-sidebar-scrim]')).toHaveCount(0);
    await expect(page.locator('[data-hf-mobile-sidebar-trigger]')).toBeHidden();
    await expect(page.locator('nav a.active')).toHaveText('Keyboard');
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        content: rect('[data-hf-content]').toJSON(),
        header: rect('[data-hf-header]').toJSON(),
        attachment: rect('[data-hf-attachment-anchor="dock"]').toJSON(),
        dock: getComputedStyle(document.documentElement).getPropertyValue('--hf-bottom-height'),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(geometry.overflow).toBe(0);
    expect(parseFloat(geometry.dock)).toBe(0);
    expect(geometry.attachment.bottom).toBeCloseTo(size.height, 0);
    if (layout === 'sidebar') {
      await expect(shell).toHaveAttribute('data-hf-sidebar-layout', 'docked');
      await expect(rail).toHaveCount(0);
      await expect(sidebar).toBeVisible();
      const column = (await sidebar.boundingBox())!;
      expect(column.x).toBe(0);
      expect(column.width).toBeGreaterThan(180);
      expect(geometry.attachment.left).toBe(column.width);
      expect(geometry.content.left).toBe(column.width);
    } else {
      await expect(sidebar).toHaveCount(0);
      const column = (await rail.boundingBox())!;
      if (layout === 'left-rail') {
        expect(column.x).toBe(0);
        expect(geometry.attachment.left).toBe(column.width);
        expect(geometry.header.left).toBe(column.width);
        expect(geometry.content.left).toBe(column.width);
        expect(geometry.content.right).toBe(size.width);
        continue;
      }
      expect(column.x + column.width).toBe(size.width);
      expect(geometry.attachment.right).toBe(column.x);
      expect(geometry.header.right).toBe(column.x);
      expect(geometry.content.right).toBe(column.x);
      expect(geometry.content.left).toBe('left' in size ? size.left : 0);
    }
  }
});

test('the open portrait header shares the status row after rotation', async ({ page }) => {
  await launchInstalled(page);
  for (const size of [
    { width: 669, height: 951, top: 82 },
    { width: 951, height: 669, right: 84 },
    { width: 669, height: 869 },
    { width: 669, height: 951, top: 82 },
  ]) {
    await changeDisplay(page, size);
    await expect(page.locator('[data-hf-shell]')).toHaveAttribute('data-hf-duo-layout', 'inner');
    const header = (await page.locator('[data-hf-header]').boundingBox())!;
    const settings = (await page.locator('.top-bar .icon-button').last().boundingBox())!;
    expect(header.y).toBe(0);
    expect(settings.width).toBeGreaterThanOrEqual(44);
    expect(settings.height).toBeGreaterThanOrEqual(44);
    if (size.top) {
      expect(header.height).toBeLessThanOrEqual(100);
      expect(Math.abs(settings.y + settings.height / 2 - 48)).toBeLessThan(2);
      expect(settings.x + settings.width).toBeLessThan(521);
    } else {
      expect(header.height).toBeLessThanOrEqual(64);
      expect(settings.x + settings.width).toBeGreaterThan(size.width - (size.right ?? 0) - 24);
    }
  }
});

test('a late change to only the Split View inset moves the existing rail', async ({ page }) => {
  await launchInstalled(page);
  await changeDisplay(page, { width: 469, height: 669, right: 84 });
  const rail = page.locator('[data-hf-navigation-rail]');
  const original = await rail.elementHandle();
  const pane = page.locator('[data-hf-safe-area-probe]');
  for (const [right, side] of [[0, 'left-rail'], [84, 'right-rail']] as const) {
    await pane.evaluate((node, inset) => {
      node.style.paddingRight = inset + 'px';
      // WebKit needs a paint to deliver ResizeObserver for a hidden probe.
      // Request the frame that moving an on-screen window normally produces.
      return new Promise<void>(done => requestAnimationFrame(() => done()));
    }, right);
    await expect(page.locator('[data-hf-shell]')).toHaveAttribute('data-hf-navigation-layout', side);
    expect(await original!.evaluate(node => node === document.querySelector('[data-hf-navigation-rail]'))).toBe(true);
    expect((await rail.boundingBox())!.x).toBe(right ? 469 - right : 0);
  }
});

test('a stale final resize cannot leave the cover rail on the open screen', async ({ page }) => {
  await launchInstalled(page);
  await changeDisplay(page, { width: 867, height: 669 });
  const shell = page.locator('[data-hf-shell]');
  await expect(shell).toHaveAttribute('data-hf-navigation-layout', 'sidebar');
  await page.evaluate(async () => {
    const root = document.documentElement;
    Object.defineProperties(root, {
      clientWidth: { configurable: true, value: 382 },
      clientHeight: { configurable: true, value: 678 },
    });
    try {
      window.dispatchEvent(new Event('resize'));
    } finally {
      Reflect.deleteProperty(root, 'clientWidth');
      Reflect.deleteProperty(root, 'clientHeight');
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(shell).toHaveAttribute('data-hf-navigation-layout', 'sidebar');
  await expect(page.locator('[data-hf-navigation-rail]')).toHaveCount(0);
});

test('a browser tab at the same widths keeps its usual navigation', async ({ page }) => {
  await page.setViewportSize(closed);
  await page.goto('/?e2e=1');
  for (const size of [closed, upright, open, { width: 382, height: 678 }, { width: 867, height: 669 }, { width: 951, height: 537 }]) {
    await page.setViewportSize(size);
    await expect(page.locator('[data-hf-shell]')).toHaveAttribute(
      'data-hf-navigation-layout', size.width >= 900 ? 'sidebar' : 'bottom',
    );
    await expect(page.locator('[data-hf-duo-layout]')).toHaveCount(0);
  }
});

for (const size of [closed, { width: 469, height: 669, right: 0 }]) {
  test(`history swipes stay on the gesture guards beside the ${size.right ? 'right' : 'left'} rail`, async ({ page, browserName, hasTouch }) => {
    test.skip(browserName !== 'chromium' || !hasTouch, 'Uses CDP touches in the iPhone context');
    await launchInstalled(page);
    await changeDisplay(page, size);
    await expect(page.locator('html')).toHaveAttribute('data-hf-history-mode', 'managed');
    const link = page.locator('[data-hf-navigation-rail]').getByRole('link', { name: 'History' });
    await link.tap();
    await expect(page).toHaveURL(/\/history$/);
    const box = (await link.boundingBox())!;
    const y = box.y + box.height / 2;
    const session = await page.context().newCDPSession(page);
    const swipe = async (back: boolean) => {
      for (let step = 0; step <= 8; step++) {
        const offset = 3 + 27 * step;
        await session.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: back ? offset : size.width - offset, y }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    try {
      await swipe(true);
      await expect(page.getByRole('heading', { name: 'Adaptive navigation' })).toBeVisible();
      await expect(page.locator('[data-hf-edge-live]')).toHaveCount(0);
      await swipe(false);
      await expect(page).toHaveURL(/\/history$/);
    } finally {
      await session.detach();
    }
  });
}
