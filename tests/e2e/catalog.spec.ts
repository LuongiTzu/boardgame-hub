import { test, expect } from '@playwright/test';

test('upgrades existing local data without losing saved sessions or scores', async ({ page }) => {
  // Same origin, but no application scripts: seed the previous Dexie v1 schema.
  await page.goto('/api/health');
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('boardgamewithlu', 10);
      request.onupgradeneeded = () => {
        const db = request.result;
        const sessions = db.createObjectStore('sessions', { keyPath: 'code' }); sessions.createIndex('savedAt', 'savedAt');
        db.createObjectStore('pending', { keyPath: 'key' }); db.createObjectStore('settings', { keyPath: 'key' });
        const history = db.createObjectStore('history', { keyPath: 'id' }); history.createIndex('savedAt', 'savedAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result; const tx = db.transaction(['sessions', 'settings'], 'readwrite');
        tx.objectStore('sessions').put({ code: 'ABCDEFGH', name: 'Lu phiên cũ', playerId: 'old-local-player', token: 'test-token', recovery: 'test-recovery', savedAt: Date.now() });
        tx.objectStore('settings').put({ key: 'scores', value: [{ id: 'p1', name: 'Điểm cũ', score: 12 }] });
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.goto('/');
  await expect(page.getByText('Lu phiên cũ', { exact: true })).toBeVisible();
  await expect(page.getByText('Ma Sói · ABCDEFGH', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tiện ích', exact: true }).click();
  await expect(page.locator('.score-row strong')).toHaveText('12');
  await page.getByRole('button', { name: 'Bàn chơi', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn Kẻ gián điệp', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn chế độ quản trò', exact: true }).click();
  await expect(page.getByLabel('Tên quản trò', { exact: true })).toBeVisible();
});

test('select game and mode, keep moderator drafts independent, restore offline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chọn Kẻ gián điệp', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chế độ quản trò', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chế độ nhiều người chơi', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/game-modes-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Chọn chế độ quản trò', exact: true }).click();
  await page.getByLabel('Tên quản trò', { exact: true }).fill('Lu');
  await page.getByRole('textbox', { name: 'Tên người chơi', exact: true }).fill('An');
  await page.getByRole('button', { name: 'Thêm vào danh sách' }).click();
  await page.getByLabel('Ghi chú của quản trò').fill('Hẹn nhóm lúc 19 giờ.');
  await expect(page.getByText('Đã lưu trên thiết bị', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Tên quản trò', { exact: true })).toHaveValue('Lu');
  await expect(page.locator('.draft-players')).toContainText('An');
  await expect(page.getByLabel('Ghi chú của quản trò')).toHaveValue('Hẹn nhóm lúc 19 giờ.');
  await page.getByRole('button', { name: 'Thư viện game', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn Ma Sói', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn chế độ quản trò', exact: true }).click();
  await expect(page.getByLabel('Tên quản trò', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Ghi chú của quản trò')).toHaveValue('');
  await expect(page.locator('.draft-players')).toHaveCount(0);
  // The first production download can take longer over the public network.
  // Finish installing the PWA while online before asserting offline reload.
  if (process.env.TEST_BASE_URL) {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Tên người chơi', exact: true })).toBeVisible();
  }
  await page.context().setOffline(true);
  await page.getByRole('textbox', { name: 'Tên người chơi', exact: true }).fill('Bình');
  await page.getByRole('button', { name: 'Thêm vào danh sách' }).click();
  await expect(page.getByText('Đã lưu trên thiết bị', { exact: true })).toBeVisible();
  if (process.env.TEST_BASE_URL) {
    await page.reload();
    await expect(page.locator('.draft-players')).toContainText('Bình');
  }
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Thư viện game', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn Kẻ gián điệp', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn chế độ nhiều người chơi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kẻ gián điệp · Nhiều người chơi' })).toBeVisible();
  await expect(page.getByText('Hiện chưa thể tạo phòng hoặc bắt đầu ván Kẻ gián điệp.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Tạo phòng/ })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Chế độ quản trò', exact: true })).toBeVisible();
});

test('API rejects unimplemented games and local-only mode instead of creating a Werewolf room', async ({ request }) => {
  for (const selection of [{ gameId: 'spy', mode: 'multiplayer' }, { gameId: 'werewolf', mode: 'moderator' }, { gameId: 'unknown', mode: 'multiplayer' }]) {
    const response = await request.post('/api/rooms', { data: { name: 'Kiểm thử', ...selection } });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toBeTruthy();
  }
});
