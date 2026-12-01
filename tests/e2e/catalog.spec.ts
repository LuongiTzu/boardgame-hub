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
  await expect(page.locator('select').first()).toHaveValue('9');
  if (process.env.TEST_BASE_URL) {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await expect(page.locator('select').first()).toBeVisible();
  }
  await page.context().setOffline(true);
  await page.locator('select').first().selectOption('4');
  await page.locator('.moderator-setup button').first().click();
  await expect(page.locator('.role-faction')).toHaveCount(3);
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/role-config-mobile.png', fullPage: true });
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

test('moderator can assign roles, resume and select a hanging directly in the morning', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chọn Ma Sói', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn chế độ quản trò', exact: true }).click();
  await page.getByLabel('Số người chơi').selectOption('4');
  await page.getByRole('button', { name: 'Tiếp tục · Chọn vai' }).click();
  await page.getByRole('button', { name: 'Thêm Thợ săn', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục · Nhập tên' }).click();
  for (const [i, name] of ['An', 'Binh', 'Chi', 'Dung'].entries()) await page.locator('.mod-names input').nth(i).fill(name);
  await page.getByRole('button', { name: 'Bắt đầu đêm 1' }).click();
  await expect(page.getByRole('heading', { name: 'Sói thường' })).toBeVisible();
  await page.screenshot({ path: 'test-results/wolf-turn-mobile.png', fullPage: true });
  await page.locator('.mod-step-block').nth(0).getByRole('button', { name: 'An' }).click();
  await page.locator('.mod-step-block').nth(1).getByRole('button', { name: 'Chi' }).click();
  await expect(page.locator('.mod-step-block').nth(1).getByRole('button', { name: 'Chi', exact:true }).locator('.target-fx-wolf')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Xác nhận GIẾT', exact:true }).click();
  await expect(page.getByRole('heading',{name:'Thợ săn',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.mod-step-block').nth(0).getByRole('button', {name:'Dung',exact:true}).click();
  await expect(page.locator('.mod-step-block').nth(1).getByRole('button', {name:'Dung',exact:true})).toHaveCount(0);
  await page.locator('.mod-step-block').nth(1).getByRole('button', {name:'Binh',exact:true}).click();
  await expect(page.locator('.target-fx-hunter')).toBeVisible();
  await expect(page.locator('[data-source-effect="BulletImpact"]')).toBeVisible();
  await page.getByRole('button', {name:'Xác nhận KÉO THEO',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tiên tri' })).toBeVisible();
  await expect.poll(()=>page.locator('.mod-heading').evaluate(element=>Math.abs(element.getBoundingClientRect().top-18))).toBeLessThan(4);
  await page.locator('.mod-step-block').nth(0).getByRole('button', { name: 'Binh' }).click();
  await page.locator('.mod-step-block').nth(1).getByRole('button', { name: 'An' }).click();
  await expect(page.getByRole('dialog', { name: 'Đây là Sói' })).toContainText('An');
  await page.reload();
  await page.getByRole('dialog', { name: 'Đây là Sói' }).getByRole('button', { name: 'Đã xem · Tiếp tục' }).click();
  await page.getByRole('button', { name: 'Hoàn tác bước vừa chốt' }).click();
  await page.locator('.mod-step-block').nth(0).getByRole('button', { name: 'Binh' }).click();
  await page.locator('.mod-step-block').nth(1).getByRole('button', { name: 'Chi' }).click();
  await page.getByRole('dialog', { name: 'Đây không phải Sói' }).getByRole('button', { name: 'Đã xem · Tiếp tục' }).click();
  await expect(page.getByRole('heading', { name: 'Thảo luận buổi sáng' })).toBeVisible();
  await expect(page.locator('.morning-deaths')).toContainText('Chi');
  await expect(page.locator('.mod-notes')).toHaveCount(0);
  await page.getByRole('button', {name:'Hiện vai để quản lý'}).click();
  await expect(page.locator('.mod-notes')).toBeVisible();
  await page.getByRole('button', {name:'Ẩn vai',exact:true}).click();
  await page.getByRole('button', {name:'2 phút',exact:true}).click();
  await expect(page.getByRole('timer')).toHaveText('02:00');
  await expect(page.locator('.clock-state')).toHaveText('SẴN SÀNG');
  await page.getByRole('button', {name:'Bắt đầu',exact:true}).click();
  await expect(page.locator('.clock-state')).toHaveText('ĐANG CHẠY');
  await page.getByRole('button', {name:'Reset',exact:true}).click();
  await expect(page.getByRole('timer')).toHaveText('02:00');
  await page.screenshot({path:'test-results/morning-mobile.png',fullPage:true});
  const hanging = page.getByRole('region', { name: 'Treo cổ buổi sáng' });
  await expect(hanging.getByRole('button', { name: 'Chi', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Phiếu cho An')).toHaveCount(0);
  await hanging.getByRole('button', { name: 'Không treo ai', exact: true }).click();
  await hanging.getByRole('button', { name: 'Xác nhận không treo ai', exact: true }).click();
  await expect(page.getByRole('heading', {name:'Đêm 2 · Gọi vai'})).toBeVisible();
  await page.getByRole('button', { name: 'Hoàn tác bước vừa chốt' }).click();
  await hanging.getByRole('button', { name: 'An', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận treo An' }).click();
  await page.getByRole('dialog', {name:'Phe Dân chiến thắng'}).getByRole('button',{name:'Đã xem · Tiếp tục'}).click();
  await expect(page.locator('.mod-winner')).toContainText('Phe Dân chiến thắng');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
