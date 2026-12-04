import { expect, test } from '@playwright/test';

test('mobile sidebar uses icon controls that never cover the header or squeeze the navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Apps commonly ship a global element-level button reset. It must not turn
  // the framework icon buttons back into padded text buttons. Append it to the
  // app stylesheet (the strict CSP forbids injected inline styles).
  await page.route('**/assets/*.css', async (route) => {
    const response = await route.fetch();
    const body = `${await response.text()}\nbutton{padding:.7rem 1rem;border:2px solid red;background:#eee}`;
    await route.fulfill({ response, body });
  });
  await page.goto('/?e2e=1');

  const trigger = page.locator('[data-hf-mobile-sidebar-trigger] button');
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAccessibleName('Open navigation');
  await expect(trigger).toHaveText('');
  const triggerBox = (await trigger.boundingBox())!;
  expect(triggerBox.width).toBe(44);
  expect(triggerBox.height).toBe(44);
  const triggerStyle = await trigger.evaluate((element) => {
    const style = getComputedStyle(element);
    return { padding: style.paddingLeft, border: style.borderTopWidth, background: style.backgroundColor };
  });
  expect(triggerStyle).toEqual({ padding: '0px', border: '0px', background: 'rgba(0, 0, 0, 0)' });

  // The trigger is vertically centered on the header row and the header
  // reserves its column, so app-owned brand content starts to its right.
  const header = (await page.locator('[data-hf-header]').boundingBox())!;
  expect(Math.abs((triggerBox.y + triggerBox.height / 2) - (header.y + header.height / 2))).toBeLessThan(1.5);
  const brand = (await page.locator('.top-bar .brand-mark').boundingBox())!;
  expect(brand.x).toBeGreaterThanOrEqual(triggerBox.x + triggerBox.width);

  await trigger.click();
  const sidebar = page.locator('[data-hf-sidebar]');
  await expect(sidebar).toHaveAttribute('aria-modal', 'true');
  const dismiss = page.locator('[data-hf-mobile-sidebar-dismiss] button');
  await expect(dismiss).toBeVisible();
  await expect(dismiss).toHaveAccessibleName('Close navigation');
  await expect(dismiss).toHaveText('');
  await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);

  const sidebarBox = (await sidebar.boundingBox())!;
  const dismissBox = (await dismiss.boundingBox())!;
  const content = (await page.locator('[data-hf-sidebar-content]').boundingBox())!;
  // Close button sits in a compact top-right row; the navigation starts right
  // below it instead of being pushed to the bottom by a flexible close row.
  expect(dismissBox.x + dismissBox.width).toBeGreaterThan(sidebarBox.x + sidebarBox.width - 20);
  expect(dismissBox.y).toBeLessThan(sidebarBox.y + 20);
  expect(content.y).toBeLessThanOrEqual(dismissBox.y + dismissBox.height + 1);
  expect(content.height).toBeGreaterThan(sidebarBox.height / 2);
  await expect(page.locator('[data-hf-mobile-sidebar-scrim]')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.28)');
  await page.screenshot({ path: 'test-results/mobile-sidebar-open.png' });

  await dismiss.click();
  await expect(sidebar).toHaveAttribute('aria-hidden', 'true');
  await expect(trigger).toBeFocused();
});

test('a stored desktop-hidden sidebar still opens fully on mobile with labels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('homeframe-demo:sidebar-mode', 'rail'));
  await page.goto('/?e2e=1');
  await page.locator('[data-hf-mobile-sidebar-trigger] button').click();
  const sidebar = page.locator('[data-hf-sidebar]');
  await expect(sidebar).toHaveCSS('opacity', '1');
  const label = sidebar.locator('[data-hf-sidebar-label]').first();
  await expect.poll(async () => (await label.boundingBox())?.width ?? 0).toBeGreaterThan(1);

  await page.evaluate(() => localStorage.setItem('homeframe-demo:sidebar-mode', 'hidden'));
  await page.reload();
  await page.locator('[data-hf-mobile-sidebar-trigger] button').click();
  await expect(sidebar).toHaveCSS('opacity', '1');
  await expect(sidebar).toBeVisible();
});
