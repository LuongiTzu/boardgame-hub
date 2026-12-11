import { test, expect } from '@playwright/test';
test.use({ isMobile: true, hasTouch: true });

test('one player can start with zero eliminations and edit the recommended time', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.catalog-arena .game-description .button')).toHaveCSS('background-color', 'rgb(255, 121, 189)');
  await page.getByRole('button', { name: 'Chọn Ai đỉnh nhất???' }).click();
  await page.getByLabel('Tên của bạn').fill('Người chơi một mình');
  await page.getByRole('button', { name: 'Tạo phòng Ai đỉnh nhất???' }).click();
  await page.getByLabel('Số vòng').fill('4');
  await page.getByLabel('Số người bị loại').first().fill('0');
  for (const input of await page.getByLabel('Số người bị loại').all()) {
    await expect(input).toHaveValue('0');
  }
  const minuteBox = await page.getByLabel('Phút').first().boundingBox();
  const eliminationBox = await page.getByLabel('Số người bị loại').first().boundingBox();
  expect(Math.abs(minuteBox!.y - eliminationBox!.y)).toBeLessThan(2);
  await page.getByLabel('Độ khó').first().selectOption('2');
  await expect(page.getByLabel('Phút').first()).toHaveValue('5');
  await page.getByLabel('Mini-game').first().selectOption('jigsaw');
  await expect(page.getByLabel('Phút').first()).toHaveValue('9');
  await page.getByLabel('Giây').first().fill('30');
  await expect(page.getByRole('button', { name: 'Bắt đầu giải' })).toBeEnabled();
  await page.getByRole('button', { name: 'Bắt đầu giải' }).click();
  await expect(page.locator('.arena-status')).toContainText('0/1 suất');
});

test('the server deadline survives a disconnected host and can end a final without a winner', async ({
  page,
  request,
  context,
}) => {
  await page.goto('/?game=arena');
  await page.getByLabel('Tên của bạn').fill('Quản trò ngoài sân');
  await page.getByRole('button', { name: 'Tạo phòng Ai đỉnh nhất???' }).click();
  const code = await page.locator('.arena-invite a').innerText();
  for (const name of ['Bạn An', 'Bạn Bình']) {
    const joined = await request.post('/api/arena/' + code + '/join', {
      data: { name },
    });
    expect(joined.ok()).toBe(true);
  }
  await page.getByLabel('Tôi cũng tham gia').uncheck();
  await page.getByLabel('Phút').fill('0');
  await page.getByLabel('Giây').fill('30');
  await page.getByRole('button', { name: 'Bắt đầu giải' }).click();
  await expect(page.locator('.arena-status')).toContainText('Còn lại');
  await expect(page.locator('.arena-memory')).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByText('Đang kết nối phòng…')).toBeVisible();
  await new Promise((resolve) => setTimeout(resolve, 30500));
  await context.setOffline(false);
  await expect(page.locator('.arena-result')).toContainText(
    'Không có người chiến thắng',
  );
});

for (const game of ['memory', 'tubes', 'bricks'] as const) {
  test(
    'hard ' + game + ' on a 360px touch screen',
    async ({ page, request }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto('/?game=arena');
      await page.getByLabel('Tên của bạn').fill('Chủ giải');
      await page
        .getByRole('button', { name: 'Tạo phòng Ai đỉnh nhất???', exact: true })
        .click();
      const link = page.locator('.arena-invite a');
      await expect(link).toBeVisible();
      const code = await link.innerText();
      const res = await request.post('/api/arena/' + code + '/join', {
        data: { name: 'Bạn thứ hai' },
      });
      expect(res.ok()).toBe(true);
      await page.getByLabel('Mini-game').selectOption(game);
      await page.getByLabel('Độ khó').selectOption('2');
      await page.getByRole('button', { name: 'Bắt đầu giải' }).click();
      const area = page.locator('.arena-play-area');
      const control = area.locator(game === 'memory' ? '.arena-memory button' :
        game === 'tubes' ? '.arena-tubes button:has(span)' : '.arena-controls button').first();
      await control.evaluate(el => el.scrollIntoView({block: 'center'}));
      const frame = () => area.evaluate(el => [el.getBoundingClientRect().top, window.scrollY]);
      const before = await frame();
      const box = (await control.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      const drift = await area.evaluate(async (el, [top, scroll]) => {
        let max = 0;
        const until = performance.now() + 400;
        do {
          await new Promise(requestAnimationFrame);
          max = Math.max(max, Math.abs(el.getBoundingClientRect().top - top), Math.abs(window.scrollY - scroll));
        } while (performance.now() < until);
        return max;
      }, before);
      expect(drift).toBeLessThan(1);
      if (game === 'tubes') await control.tap(); // Clear the source before testing the pour.
      if (game === 'memory') {
        const cards = page.locator('.arena-memory button');
        await expect(cards).toHaveCount(40);
        await expect(cards.first()).toHaveClass('revealed');
      } else if (game === 'tubes') {
        const tubes = page.locator('.arena-tubes button');
        await expect(tubes).toHaveCount(11);
        expect((await tubes.first().boundingBox())!.width).toBeGreaterThanOrEqual(44);
        const full = tubes.filter({ has: page.locator('span') }).first();
        const empty = page
          .locator('.arena-tubes button:not(:has(span))')
          .first();
        const to = await empty.getAttribute('aria-label');
        await full.click();
        await empty.click();
        await expect(
          page.getByRole('button', { name: to!, exact: true }),
        ).toHaveCount(0);
        await page.getByRole('button',{name:'Làm lại bàn rót'}).click();
        await expect(page.getByRole('button',{name:to!,exact:true})).toBeVisible();
      } else {
        const canvas = page.locator('.arena-bricks');
        await expect(canvas).toBeVisible();
        const initial = await canvas.evaluate((e) =>
          (e as HTMLCanvasElement).toDataURL(),
        );
        await page.getByRole('button', { name: 'Thả ngay' }).click();
        await expect
          .poll(() =>
            canvas.evaluate((e) => (e as HTMLCanvasElement).toDataURL()),
          )
          .not.toBe(initial);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.getByRole('button', { name: 'Tạm dừng', exact: true }).click();
      await expect(page.locator('.arena-status')).toContainText('Tạm dừng');
      await page.reload();
      await expect(
        page.getByRole('button', { name: 'Tiếp tục', exact: true }),
      ).toBeEnabled();
      if (game === 'bricks') {
        await page.getByRole('button', {name:'Tiếp tục',exact:true}).click();
        await page.locator('.arena-bricks').tap();
        const drop = page.getByRole('button', {name:'Thả ngay'});
        for (let i = 0; i < 22 && await drop.isVisible(); i++) {
          await drop.click();
          if (await page.locator('.arena-top-out').isVisible()) break;
        }
        await expect(page.locator('.arena-top-out')).toContainText('Chủ giải thua');
      }
    },
  );
}

test('mobile web invitation, playing host, recovery and final seat', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
    hasTouch: true,
    isMobile: true,
  });
  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const host = await context.newPage(),
      guest = await guestContext.newPage();
    await host.goto(process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5173/');
    await host
      .getByRole('button', { name: 'Chọn Ai đỉnh nhất???', exact: true })
      .click();
    await host.getByLabel('Tên của bạn').fill('Lu chủ phòng');
    await host
      .getByRole('button', { name: 'Tạo phòng Ai đỉnh nhất???', exact: true })
      .click();
    await expect(
      host.getByRole('heading', { name: 'Thiết lập giải' }),
    ).toBeVisible();
    await guest.goto(
      (await host.locator('.arena-invite a').getAttribute('href')) as string,
    );
    await guest.getByLabel('Tên của bạn').fill('Bạn thi đấu');
    await guest.getByRole('button', { name: 'Vào phòng', exact: true }).click();
    await expect(host.locator('.arena-roster')).toContainText('Bạn thi đấu');
    await host.getByLabel('Mini-game').selectOption('jigsaw');
    await host.getByLabel('Độ khó').selectOption('2');
    await host.getByRole('button', { name: 'Lưu thiết lập' }).click();
    await expect(guest.getByText(/7×7/)).toBeVisible();
    await host.getByRole('button', { name: 'Bắt đầu giải' }).click();
    await expect(
      host.getByRole('button', { name: 'Mảnh 1', exact: true }),
    ).toBeVisible();
    // Match by image crop. The labels identify tray pieces without giving away the solution.
    const trayNames = await host
      .locator('.arena-tray button')
      .evaluateAll((buttons) => {
        const names: string[] = [];
        for (const button of buttons) {
          names[Number((button as HTMLElement).dataset.piece)] =
            button.getAttribute('aria-label')!;
        }
        return names;
      });
    await host.getByRole('button', { name: trayNames[0], exact: true }).click();
    await host.getByRole('button', { name: 'Ô 1', exact: true }).click();
    await expect(host.locator('.arena-tray button')).toHaveCount(48);
    await host.getByRole('button', {name: 'Mảnh tại ô 1', exact: true}).click();
    await host.getByRole('button', {name: 'Đưa mảnh về khay'}).click();
    await expect(host.locator('.arena-tray button')).toHaveCount(49);
    await host.getByRole('button', {name: trayNames[0], exact: true}).dragTo(host.getByRole('button', {name: 'Ô 1', exact: true}));
    await expect(host.locator('.arena-tray button')).toHaveCount(48);
    for (let remaining = 4; remaining > 0; remaining--) {
      const boardTop = () => host.locator('.arena-puzzle').evaluate(el => el.getBoundingClientRect().top + scrollY);
      const top = await boardTop();
      await host.getByRole('button', {name: 'Xem ảnh mẫu · ' + remaining + '/4'}).click();
      await expect(host.getByAltText('Ảnh mẫu', {exact:true})).toBeVisible();
      expect(await boardTop()).toBeCloseTo(top);
      await host.getByRole('button', {name: /Ẩn ảnh mẫu/}).click();
      expect(await boardTop()).toBeCloseTo(top);
    }
    await expect(host.getByRole('button', {name: /Xem ảnh mẫu/})).toBeDisabled();
    await host.getByRole('button', { name: 'Tạm dừng', exact: true }).click();
    await expect(guest.locator('.arena-status')).toContainText('Tạm dừng');
    await context.setOffline(true);
    await expect(
      host.getByRole('button', { name: 'Tiếp tục', exact: true }),
    ).toBeDisabled();
    await context.setOffline(false);
    await expect(
      host.getByRole('button', { name: 'Tiếp tục', exact: true }),
    ).toBeEnabled();
    await host.reload();
    await expect(host.locator('.arena-tray button')).toHaveCount(48);
    await host.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    for (let i = 2; i <= 49; i++) {
      await host
        .getByRole('button', { name: trayNames[i - 1], exact: true })
        .click();
      await host.getByRole('button', { name: 'Ô ' + i, exact: true }).click();
    }
    for (const page of [host, guest]) {
      await expect(page.locator('.arena-result')).toContainText('Lu chủ phòng');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await host.getByText('Kết nối của phòng',{exact:true}).click();
    await expect(host.getByText(/lượt xác nhận đã đo/)).toContainText('0 lỗi xử lý');
    await expect(guest.getByText('Kết nối của phòng',{exact:true})).toHaveCount(0);
    await host.getByRole('button', { name: 'Chơi giải mới trong phòng' }).click();
    await expect(host.getByRole('button', { name: 'Bắt đầu giải' })).toBeEnabled();
    await expect(guest.getByRole('heading', { name: 'Lịch thi đấu' })).toBeVisible();
    host.once('dialog', dialog => dialog.accept());
    await host.getByRole('button', { name: 'Về trang chủ', exact: true }).click();
    for (const page of [host, guest]) await expect(page.getByRole('button', { name: 'Chọn Ai đỉnh nhất???' })).toBeVisible();
  } finally {
    await context.close();
    await guestContext.close();
  }
});
