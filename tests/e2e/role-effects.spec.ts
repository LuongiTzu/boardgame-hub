import { test, expect } from '@playwright/test';
import { assignRole, createModeratorGame, nextSlot, nightAction, roleOrder, slotRole, suggestRoles } from '../../shared/games/werewolf-moderator';

test('private comparison survives reload, respects reduced motion and stays hidden after acknowledgement', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chọn Ma Sói', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn chế độ quản trò', exact: true }).click();
  await expect(page.getByText('Đã sẵn sàng', { exact: true })).toBeVisible();

  let game = createModeratorGame(Array.from({ length: 13 }, (_, i) => `Người chơi ${i + 1}`), suggestRoles(13));
  game.firstNightCombined = false;
  while (game.stage === 'assign') {
    const role = slotRole(game)!;
    game = nextSlot(assignRole(game, role, game.players.filter(p => !p.role).slice(0, game.counts[role]).map(p => p.id)));
  }
  game.effects = []; game.day = 2; game.slot = roleOrder.indexOf('detective');
  const wolf = game.players.find(p => p.role === 'wolf')!;
  const town = game.players.find(p => p.role === 'villager')!;
  game = nextSlot(nightAction(game, { targets: [wolf.id, town.id] }));
  await page.evaluate(async game => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('boardgamewithlu');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('moderatorRuns', 'readwrite');
        tx.objectStore('moderatorRuns').put({ id: 'werewolf', game, undo: [] });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }, game);
  await page.reload();
  let result = page.getByRole('dialog', { name: 'KHÁC PHE', exact: true });
  await expect(result).toContainText(wolf.name);
  await expect(result).toContainText(town.name);
  await expect(page.locator('.effect-symbol')).toHaveCSS('animation-name', 'none');
  await expect(page.getByRole('heading', { name: 'Thảo luận buổi sáng' })).toHaveCount(0);
  expect(await result.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/detective-effect-mobile.png' });
  await page.keyboard.press('Escape');
  await expect(result).toBeVisible();
  await page.reload();
  result = page.getByRole('dialog', { name: 'KHÁC PHE', exact: true });
  await result.getByRole('button', { name: 'Đã xem · Tiếp tục' }).click();
  await expect(page.getByRole('heading', { name: 'Thảo luận buổi sáng' })).toBeVisible();
  await expect(page.locator('.mod-notes')).toHaveCount(0);
  await expect(page.getByText('Đã lưu trên thiết bị', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Thảo luận buổi sáng' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
