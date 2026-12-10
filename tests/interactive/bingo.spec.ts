import { bingoAvatars, memeCatalog } from '../../shared/memes';
import { expect, test, devices, type BrowserContext, type Page } from '@playwright/test';
import type { OnlineView } from '../../shared/online';
import type { Session } from '../../src/lib/db';
import { configureTableDialogs } from './dialogs';

type Seat = { page: Page; session: Session };
const delay = Math.max(0, Number(process.env.TABLE_DELAY_MS ?? 2500));
if (!Number.isFinite(delay)) throw Error('TABLE_DELAY_MS phải là số mili giây.');

async function pause(page: Page, steps = 1) {
  if (!delay) return;
  await page.bringToFront();
  await page.waitForTimeout(delay * steps);
}

async function readSession(page: Page): Promise<Session> {
  return page.evaluate(() => new Promise<Session>((resolve, reject) => {
    const request = indexedDB.open('boardgamewithlu');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const query = db.transaction('sessions').objectStore('sessions').getAll();
      query.onerror = () => reject(query.error);
      query.onsuccess = () => {
        db.close();
        query.result.length ? resolve(query.result[0]) : reject(Error('Chưa có phiên phòng.'));
      };
    };
  }));
}

async function room(seat: Seat): Promise<OnlineView> {
  const response = await seat.page.request.get(`/api/rooms/${seat.session.code}`, {
    headers: { Authorization: `Bearer ${seat.session.token}` },
  });
  if (!response.ok()) throw new Error(`Room snapshot failed: ${response.status()} ${await response.text()}`);
  return (await response.json()).room;
}

test('Bingo multiplayer (5 players + 1 moderator)', async ({ browser, baseURL }, info) => {
  const manual = info.project.name === 'manual';
  test.setTimeout(manual ? 0 : 180_000 + 40 * delay);

  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  const createSeat = async (name: string, code?: string): Promise<Seat> => {
    const context = await browser.newContext({
      ...devices['Pixel 7'],
      baseURL,
    });
    contexts.push(context);
    const page = await context.newPage();
    if (manual) configureTableDialogs(page, false);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`/?game=bingo&mode=multiplayer${code ? `&room=${code}` : ''}`);
    await page.getByLabel('Tên của bạn').fill(name);
    await page.getByRole('button', { name: code ? 'Vào phòng' : /^Tạo phòng /, exact: !!code }).click();
    await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible();
    return { page, session: await readSession(page) };
  };

  try {
    const host = await createSeat('Quản trò Bingo');
    await expect(host.page.getByRole('heading', { name: 'Chế độ quản trò' })).toHaveCount(0);
    await expect(host.page.getByRole('button', { name: 'Bộ đề có sẵn' })).toHaveCount(0);
    await expect(host.page.getByRole('button', { name: 'Tự soạn đề' })).toBeVisible();
    await expect(host.page.getByRole('button', { name: 'AI Lập đề (Gemini)' })).toBeVisible();
    const players: Seat[] = [];
    for (const name of ['An', 'Bình', 'Chi', 'Dũng', 'Em']) players.push(await createSeat(name, host.session.code));

    const chosenAvatars = [1, 8, 18, 25, 33].map(number => memeCatalog[number - 1]);
    for (const [index, player] of players.entries()) {
      const picker = player.page.getByRole('group', { name: 'Avatar của bạn' });
      await expect(picker.getByRole('button')).toHaveCount(bingoAvatars.length);
      const choice = picker.getByRole('button', { name: chosenAvatars[index].label, exact: true });
      await choice.click();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
    }

    await host.page.getByLabel('Số người chơi trong ván').selectOption('5');
    await expect(host.page.locator('.bingo-setup-grid h3').first()).toContainText('10 gợi ý chính');
    await expect(host.page.getByLabel('Em', { exact: true })).toBeChecked();
    if (manual) {
      await host.page.bringToFront();
      console.log(`Phòng Bingo ${host.session.code} đã sẵn sàng với 5 người chơi. Mỗi người có thể đổi avatar trong phòng chờ. Đóng cửa sổ quản trò hoặc nhấn Ctrl+C để kết thúc.`);
      await host.page.waitForEvent('close', { timeout: 0 });
      return;
    }
    await pause(host.page);

    await host.page.route('**/api/bingo/generate', route => route.fulfill({
      json: {
        proposal: {
          count: players.length,
          topic: 'Đồ vật',
          difficulty: 'Trung bình',
          keyword: 'Máy bán hàng tự động',
          synonyms: [],
          hints: Array.from({ length: players.length * 2 }, (_, index) => `Gợi ý ${index + 1}`),
          extras: ['Gợi ý thêm 1', 'Gợi ý thêm 2', 'Gợi ý thêm 3', 'Gợi ý thêm 4'],
          hintsShuffled: true,
        },
      },
    }));
    await host.page.getByRole('button', { name: 'AI Lập đề (Gemini)' }).click();
    await host.page.getByLabel('Từ khóa bí mật').fill('Máy bán hàng tự động');
    await host.page.getByRole('button', { name: 'Lập đề bằng AI' }).click();
    const previewPairs = host.page.locator('.bingo-hint-preview-card');
    await expect(previewPairs).toHaveCount(players.length);
    await pause(host.page);
    await expect(previewPairs.last()).toContainText('Gợi ý 10');
    await expect(previewPairs.nth(0)).toContainText('Gợi ý 1');
    await expect(previewPairs.nth(0)).toContainText('Gợi ý 2');
    await expect(host.page.locator('input[aria-label^="Giải thích gợi ý"]')).toHaveCount(0);
    await expect(host.page.getByLabel(/Tên gọi tương đương/)).toHaveCount(0);
    await host.page.getByRole('button', { name: 'Tự soạn đề' }).click();

    await host.page.getByLabel('Từ khóa bí mật').fill('Máy bán hàng tự động');
    const setup = host.page.locator('.bingo-setup-grid');
    const clues = setup.locator(':scope > div').nth(0).locator('input');
    const extras = setup.locator(':scope > div').nth(1).locator('input');
    for (const [index, clue] of [
      'Có nút bấm', 'Ở hành lang', 'Nhận tiền', 'Cho sản phẩm',
      'Có khe nhỏ', 'Giữ lạnh', 'Tự phục vụ', 'Nơi công cộng', 'Có chân đế', 'Vỏ kim loại',
    ].entries()) await clues.nth(index).fill(clue);
    for (const [index, hint] of [
      'Bán nhiều món đồ', 'Dùng tiền để mua', 'Không cần nhân viên', 'Có thể giữ lạnh',
    ].entries()) await extras.nth(index).fill(hint);

    await host.page.getByRole('button', { name: 'Chia thẻ & bắt đầu', exact: true }).click();
    await pause(host.page);
    await expect(host.page.locator('.online-phase')).toContainText('Nhận thẻ');
    let state = await room(host);
    expect(state.gameId).toBe('bingo');
    expect(state.phase).toBe('deal');
    expect(state.hostBingo?.players.map(player => player.id)).toEqual(players.map(player => player.session.playerId));
    expect(state.hostBingo?.keyword).toBe('Máy bán hàng tự động');

    for (const player of players) {
      const privateView = await room(player);
      expect(privateView.hostBingo).toBeUndefined();
      expect(JSON.stringify(privateView)).not.toContain('Máy bán hàng tự động');
      expect(privateView.secret?.hints).toHaveLength(2);
      expect(memeCatalog.some(meme => meme.src === privateView.secret?.image)).toBe(true);
      await expect(player.page.locator('.private-card-cover')).toHaveAttribute('src', privateView.secret!.image);
      await player.page.bringToFront();
      await player.page.getByRole('button', { name: 'Mở thẻ bí mật', exact: true }).click();
      if (delay) await player.page.waitForTimeout(delay);
      await expect(player.page.locator('.private-card-bingo-hints')).toContainText(privateView.secret!.hints![0]);
      await player.page.getByRole('button', { name: 'Úp thẻ', exact: true }).click();
      await pause(player.page);
      await expect.poll(async () => (await room(player)).players.find(item => item.id === player.session.playerId)?.seen).toBe(true);
    }
    await host.page.getByRole('button', { name: 'Bắt đầu lượt chơi', exact: true }).click();
    await pause(host.page);
    await expect(host.page.locator('.online-phase')).toContainText('Công bố gợi ý');

    // Player 1 publishes with 1 fake clue from their own phone
    await players[0].page.getByRole('button', { name: 'Thay gợi ý 2', exact: true }).click();
    await players[0].page.getByPlaceholder(/Viết gợi ý giả/).fill('Có màu đỏ');
    await players[0].page.getByRole('button', { name: 'Công bố 2 gợi ý', exact: true }).click();
    await pause(players[0].page);

    // Other players see published clues without knowing it was fake
    await expect(players[1].page.locator('.bingo-pub-grid')).toContainText('Có màu đỏ');
    expect((await room(players[1])).bingo?.publications[0].fakeIndex).toBeUndefined();

    // Remaining players publish truthfully
    for (const player of players.slice(1).reverse()) {
      await player.page.getByRole('button', { name: 'Công bố 2 gợi ý', exact: true }).click();
      await pause(player.page);
    }

    await expect(host.page.locator('.online-phase')).toContainText('Thảo luận & BINGO');
    for (const [index, player] of players.entries()) {
      await expect(host.page.locator('.bingo-pub-card').filter({ hasText: player.session.name })
        .getByRole('img', { name: `Avatar của ${player.session.name}`, exact: true })).toHaveAttribute('src', chosenAvatars[index].src);
    }
    expect((await room(host)).bingo?.publications.map(entry => entry.playerId)).toEqual([players[0], ...players.slice(1).reverse()].map(player => player.session.playerId));

    // Host opens extra hint -> visible on players' phones
    const bingoPanel = host.page.locator('.bingo-online-panel');
    await bingoPanel.getByRole('button', { name: /Mở gợi ý bổ sung/ }).click();
    await pause(host.page);
    await expect(players[0].page.locator('.bingo-online-panel')).toContainText('Bán nhiều món đồ');

    // Player 1 writes a note and guesses wrong -> locked -> Player 2 guesses wrong -> Player 1 unlocked -> Player 1 wins
    await players[0].page.getByLabel('Ghi chú suy luận cá nhân').fill('Nghi máy bán hàng');
    await players[0].page.getByLabel('Đáp án BINGO của bạn').fill('Bánh mì');
    await players[0].page.getByRole('button', { name: 'BINGO!', exact: true }).click();
    await pause(players[0].page);
    await expect(players[0].page.locator('.bingo-online-panel')).toContainText('Đang chờ quản trò xác nhận');
    await expect(host.page.locator('.bingo-pending-guess')).toContainText('An đoán “Bánh mì”');
    await host.page.getByRole('button', { name: 'Xác nhận: Sai', exact: true }).click();
    await pause(host.page);
    await expect(players[0].page.locator('.bingo-online-panel')).toContainText('Bạn vừa BINGO sai');

    await players[1].page.getByLabel('Đáp án BINGO của bạn').fill('Sai lần nữa');
    await players[1].page.getByRole('button', { name: 'BINGO!', exact: true }).click();
    await pause(players[1].page);
    await host.page.getByRole('button', { name: 'Xác nhận: Gần đúng', exact: true }).click();
    await pause(host.page);

    await players[0].page.getByLabel('Đáp án BINGO của bạn').fill('Máy bán hàng');
    await players[0].page.getByRole('button', { name: 'BINGO!', exact: true }).click();
    await pause(players[0].page);
    await host.page.getByRole('button', { name: 'Xác nhận: Đúng', exact: true }).click();
    await pause(host.page);

    await expect(host.page.locator('.online-victory')).toContainText('An');
    expect(JSON.stringify(await room(players[1]))).not.toContain('Máy bán hàng tự động');
    await expect(host.page.locator('.bingo-reveal-grid')).toContainText('Xạo gợi ý 2');
    state = await room(host);
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe('An');
    expect(errors).toEqual([]);
    await host.page.locator('.bingo-reveal-grid').scrollIntoViewIfNeeded();
    await pause(host.page, 4);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
