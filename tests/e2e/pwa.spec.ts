import { test, expect } from '@playwright/test';

test('production PWA caches app shell, opens offline and serves security headers', async ({ page }) => {
  test.skip(!process.env.TEST_BASE_URL, 'Service worker is enabled in production builds only.');
  const response = await page.goto('/');
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const manifest = await page.request.get('/manifest.webmanifest');
  expect((await manifest.json()).name).toBe('BoardGameWithLu');
  await page.context().setOffline(true); await page.reload();
  await expect(page.getByRole('heading', { name: /Một chỗ hẹn/ })).toBeVisible();
  await page.getByRole('button', { name: 'Tiện ích', exact: true }).click();
  await page.getByRole('button', { name: 'Tung một viên' }).click();
  await expect(page.locator('.dice-result')).toHaveText(/^[1-6]$/);
  await page.context().setOffline(false);
});
