import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import type { Session } from '../../src/lib/db';
import type { RoomView } from '../../shared/game';

async function savedSession(page: Page): Promise<Session> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('boardgamewithlu'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    return new Promise<Session>((resolve, reject) => { const r = database.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => { resolve(r.result[0]); database.close(); }; r.onerror = () => reject(r.error); });
  });
}
async function snapshot(page: Page, session: Session): Promise<RoomView> {
  const response = await page.request.get(`/api/rooms/${session.code}`, { headers: { Authorization: `Bearer ${session.token}` } });
  expect(response.status()).toBe(200); return (await response.json()).room;
}
test('mobile home, offline tools and persistent score', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await expect(page.getByRole('heading', { name: /Một chỗ hẹn/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/home-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Tiện ích', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên người chơi bảng điểm' }).fill('Lu');
  await page.getByRole('button', { name: 'Thêm người chơi', exact: true }).click();
  await page.getByRole('button', { name: 'Cộng điểm Lu' }).click();
  await expect(page.locator('.score-row strong')).toHaveText('1');
  await page.reload(); await page.getByRole('button', { name: 'Tiện ích', exact: true }).click();
  await expect(page.locator('.score-row strong')).toHaveText('1');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Tung một viên' }).click();
  await expect(page.locator('.dice-result')).toHaveText(/^[1-6]$/);
  await page.context().setOffline(false);
});

test('five devices: private roles, moderator pause, wolf resume, stale turn and recovery rotation', async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  const makePage = async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } }); contexts.push(context);
    const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', dialog => void dialog.accept()); return page;
  };
  try {
    const host = await makePage(); await host.goto('/');
    // Exercise stored v1 rooms alongside the separate multiplayer v2 suite.
    await host.route('**/api/rooms', async route => {
      const data = route.request().postDataJSON(); delete data.protocol;
      await route.continue({ postData: JSON.stringify(data) });
    });
    await host.getByRole('button', { name: 'Chọn Ma Sói', exact: true }).click();
    await host.getByRole('button', { name: 'Chọn chế độ nhiều người chơi', exact: true }).click();
    await host.getByLabel('Tên của bạn').fill('Quản trò Lu');
    await host.getByRole('button', { name: 'Tạo phòng Ma Sói' }).click();
    await expect(host.getByText('Đã kết nối', { exact: true })).toBeVisible();
    const hostSession = await savedSession(host);
    const players: { page: Page; session: Session }[] = [];
    for (const name of ['An', 'Bình', 'Chi', 'Dũng']) {
      const page = await makePage(); await page.goto(`/?room=${hostSession.code}`);
      await page.getByLabel('Tên của bạn').fill(name); await page.getByRole('button', { name: 'Vào phòng', exact: true }).click();
      await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible(); players.push({ page, session: await savedSession(page) });
    }
    await host.getByRole('button', { name: 'Chia vai & bắt đầu' }).click();
    await expect(host.getByRole('heading', { name: 'Đêm · Sói hành động' })).toBeVisible();
    const state = await snapshot(host, hostSession);
    const wolf = players.find(p => state.players.find(s => s.id === p.session.playerId)?.role === 'wolf')!;
    const villager = players.find(p => state.players.find(s => s.id === p.session.playerId)?.role === 'villager')!;
    const wolfState = await snapshot(wolf.page, wolf.session);
    const villagerState = await snapshot(villager.page, villager.session);
    expect(villagerState.players.filter(p => p.id !== villager.session.playerId).every(p => !p.role)).toBe(true);
    expect(villagerState.actions).toBeUndefined(); expect(villagerState.inspections).toEqual([]);
    const unauth = await host.request.get(`/api/rooms/${hostSession.code}`); expect(unauth.status()).toBe(401);
    await wolf.page.getByRole('button', { name: villagerState.me.name, exact: true }).click();
    await wolf.page.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).click();
    await expect(wolf.page.getByText(/Server đã ghi nhận:/)).toBeVisible();
    await wolf.page.reload();
    await expect(wolf.page.getByText('Đã kết nối', { exact: true })).toBeVisible();
    expect((await snapshot(wolf.page, wolf.session)).me.role).toBe('wolf');
    expect((await snapshot(wolf.page, wolf.session)).action).toBe(villager.session.playerId);

    // Real host tab closure must pause the game, then reopen using IndexedDB credentials.
    const hostContext = host.context(); await host.close();
    await expect(wolf.page.getByText(/Ván đang tạm dừng vì quản trò mất kết nối/)).toBeVisible();
    const restoredHost = await hostContext.newPage(); restoredHost.on('dialog', d => void d.accept());
    await restoredHost.goto(`/?room=${hostSession.code}`);
    await expect(restoredHost.getByText('Đã kết nối', { exact: true })).toBeVisible();
    await restoredHost.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(wolf.page.getByText(/Ván đang tạm dừng vì quản trò mất kết nối/)).toHaveCount(0);
    await restoredHost.screenshot({ path: 'test-results/moderator-mobile.png', fullPage: true });

    // Player network drop preserves role/action; rejoining syncs the CURRENT phase.
    await wolf.page.context().setOffline(true);
    await expect(wolf.page.getByText('Đang kết nối lại…', { exact: true })).toBeVisible();
    await restoredHost.getByRole('button', { name: 'Chốt lượt & tiếp tục' }).click();
    await expect(restoredHost.getByRole('heading', { name: 'Đêm · Tiên tri hành động' })).toBeVisible();
    await wolf.page.context().setOffline(false);
    await expect(wolf.page.getByText('Đã kết nối', { exact: true })).toBeVisible();
    const resumed = await snapshot(wolf.page, wolf.session);
    expect(resumed.me.role).toBe('wolf'); expect(resumed.phaseId).not.toBe(wolfState.phaseId); expect(resumed.canAct).toBe(false);
    const stale = await wolf.page.request.post(`/api/rooms/${hostSession.code}/command`, {
      headers: { Authorization: `Bearer ${wolf.session.token}` },
      data: { id: crypto.randomUUID(), phaseId: wolfState.phaseId, type: 'action', target: null },
    });
    expect(stale.status()).toBe(400); expect((await stale.json()).error).toContain('Lượt đã thay đổi');

    // A recovery secret rotates credentials and invalidates the old device and old recovery key.
    const recovered = await wolf.page.request.post(`/api/rooms/${hostSession.code}/recover`, { data: { recovery: wolf.session.recovery } });
    expect(recovered.status()).toBe(200); const newSession = await recovered.json();
    expect(newSession.playerId).toBe(wolf.session.playerId); expect(newSession.token).not.toBe(wolf.session.token);
    const old = await wolf.page.request.get(`/api/rooms/${hostSession.code}`, { headers: { Authorization: `Bearer ${wolf.session.token}` } }); expect(old.status()).toBe(401);
    const reuse = await wolf.page.request.post(`/api/rooms/${hostSession.code}/recover`, { data: { recovery: wolf.session.recovery } }); expect(reuse.status()).toBe(401);
    const current = await snapshot(wolf.page, newSession); expect(current.me.role).toBe('wolf'); expect(current.phaseId).toBe(resumed.phaseId);
    expect(errors).toEqual([]);
  } finally { for (const context of contexts) await context.close(); }
});
