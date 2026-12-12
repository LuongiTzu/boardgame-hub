import { expect, test } from '@playwright/test';
test.use({ isMobile: true, hasTouch: true });

for (const game of ['jigsaw', 'bricks', 'memory'] as const) {
  for (const roleArt of game === 'jigsaw' ? [false] : [false, true]) {
    test(
      '20 concurrent seats with a mobile ' + game + ' board · ' + (roleArt ? 'photos' : 'classic'),
      async ({ page, request, baseURL }, info) => {
        const peers: WebSocket[] = [];
        const intervals: ReturnType<typeof setInterval>[] = [];
        const errors: string[] = [];
        try {
          const atlasRequests: string[] = [];
          page.on('request', req => {
            if (req.url().includes('arena-role-tiles')) atlasRequests.push(req.url());
          });
          await page.setViewportSize({ width: 360, height: 780 });
          await page.goto('/?game=arena');
          await page.getByLabel('Tên của bạn').fill('Quản trò tham gia');
          await page
            .getByRole('button', { name: 'Tạo phòng Ai đỉnh nhất???' })
            .click();
          const code = await page.locator('.arena-invite a').innerText();
          const wsBase = baseURL!.replace(/^http/, 'ws');
          await Promise.all(
            Array.from({ length: 19 }, async (_, i) => {
              const joined = await request.post('/api/arena/' + code + '/join', {
                data: { name: 'Bạn ' + (i + 1) },
              });
              expect(joined.ok()).toBe(true);
              const seat = await joined.json();
              const ticketRes = await request.post(
                '/api/arena/' + code + '/ticket',
                { headers: { Authorization: 'Bearer ' + seat.token }, data: {} },
              );
              expect(ticketRes.ok()).toBe(true);
              const { ticket, id } = await ticketRes.json();
              const ws = new WebSocket(
                wsBase +
                  '/api/arena/' +
                  code +
                  '/ws?ticket=' +
                  ticket +
                  '&id=' +
                  id,
              );
              peers.push(ws);
              await new Promise<void>((resolve, reject) => {
                let seq = 0,
                  canPlay = false,
                  placed = false,
                  inFlight = false;
                const timeout = setTimeout(
                  () => reject(Error('WebSocket join timeout')),
                  10000,
                );
                ws.onmessage = (e) => {
                  const m = JSON.parse(e.data.toString());
                  if (m.type === 'error') errors.push(m.error);
                  if (m.room)
                    canPlay = m.room.phase === 'playing' && !m.room.pausedAt;
                  if (m.type === 'ack') {
                    seq = m.seq;
                    inFlight = false;
                  }
                  if (m.type === 'snapshot') {
                    clearTimeout(timeout);
                    inFlight = false;
                    seq = m.room.players.find(
                      (p: { id: string }) => p.id === id,
                    ).seq;
                    resolve();
                  }
                };
                intervals.push(
                  setInterval(() => {
                    if (!canPlay || inFlight || ws.readyState !== WebSocket.OPEN)
                      return;
                    const move =
                      game === 'jigsaw'
                        ? { a: 0, b: placed ? -1 : 0 }
                        : { a: placed ? 1 : 0 };
                    placed = !placed;
                    inFlight = true;
                    ws.send(
                      JSON.stringify({
                        type: 'move',
                        index: 0,
                        seq: seq + 1,
                        move,
                      }),
                    );
                  }, 300),
                );
              });
            }),
          );
          await page.getByLabel('Mini-game').selectOption(game);
          await page.getByLabel('Độ khó').selectOption('2');
          await expect(page.getByLabel('Số người bị loại')).toHaveValue('19');
          if (roleArt) await page.getByLabel('Dùng ảnh Ma Sói').check();
          for (const visit of game === 'jigsaw' ? ['cold'] : ['cold', 'warm']) {
            const started = await page.evaluate(() => {
              let last = performance.now(), worst = 0, frame: number;
              const sample = (now: number) => {
                worst = Math.max(worst, now - last);
                last = now;
                frame = requestAnimationFrame(sample);
              };
              frame = requestAnimationFrame(sample);
              window.addEventListener('first-board-response', () => {
                cancelAnimationFrame(frame);
                performance.mark('arena-startup-frame', {detail: worst});
              }, {once: true});
              return performance.timeOrigin + last;
            });
            await page.getByRole('button', { name: 'Bắt đầu giải' }).click();
            const surface = page.locator(
              game === 'jigsaw' ? '.arena-puzzle' : game === 'memory' ? '.arena-memory' : '.arena-bricks',
            );
            await surface.waitFor({ state: 'visible' });
            const readyMs = await page.evaluate(start => performance.timeOrigin + performance.now() - start, started);
            // Measure actual DOM/canvas changes on animation frames after input,
            // excluding Playwright transport and the initial asset load.
            const metrics = await page.evaluate(async (game) => {
              const frames: number[] = [],
                responses: number[] = [];
              let previous = 0,
                running = true;
              function frame(t: number) {
                if (previous) frames.push(t - previous);
                previous = t;
                if (running) requestAnimationFrame(frame);
              }
              requestAnimationFrame(frame);
              const nextFrame = () =>
                new Promise<void>((resolve) =>
                  requestAnimationFrame(() => resolve()),
                );
              const buttons = (selector: string) =>
                Array.from(document.querySelectorAll<HTMLButtonElement>(selector));
              for (let i = 0; i < 24; i++) {
                let change: () => boolean, button: HTMLButtonElement;
                if (game === 'jigsaw') {
                  const piece = buttons('.arena-tray button')[0];
                  piece.click();
                  await nextFrame();
                  button = buttons('.arena-puzzle [data-cell]')[i];
                  change = () => !!document.querySelector('.arena-puzzle [data-filled][data-piece="' + piece.dataset.piece + '"]');
                } else if (game === 'memory') {
                  while (!document.querySelector('.arena-memory button:not(:disabled)')) await nextFrame();
                  const choices = buttons('.arena-memory button:not(:disabled)');
                  button = choices[i % choices.length];
                  change = () => button.classList.contains('revealed') || button.classList.contains('matched');
                } else {
                  const canvas =
                    document.querySelector<HTMLCanvasElement>('.arena-bricks')!;
                  const before = canvas.toDataURL();
                  button = buttons('.arena-controls button')[i % 2];
                  change = () => canvas.toDataURL() !== before;
                }
                const start = performance.now();
                button.click();
                do {
                  await nextFrame();
                } while (!change() && performance.now() - start < 1000);
                if (!change()) throw Error('Input did not change the board');
                responses.push(performance.now() - start);
                if (i === 0) window.dispatchEvent(new Event('first-board-response'));
                await new Promise((resolve) => setTimeout(resolve, 90));
              }
              running = false;
              const percentile = (arr: number[]) =>
                arr.sort((a, b) => a - b)[Math.ceil(arr.length * 0.95) - 1];
              return {
                startupWorstFrame: (performance.getEntriesByName('arena-startup-frame')[0] as PerformanceMark).detail,
                worstFrame: Math.max(...frames),
                frames: frames.length,
                inputs: responses.length,
                frameP95: percentile(frames),
                inputP95: percentile(responses),
              };
            }, game);
            if (roleArt && game === 'bricks') await expect(page.locator('.arena-next image')).toHaveCount(12);
            if (roleArt && game === 'memory') {
              const card = page.locator('.arena-memory button:not(:disabled)').first();
              await card.click();
              await expect(page.locator('.arena-card-front image').first()).toBeAttached();
            }
            const atlasBytes = await page.evaluate(() => performance.getEntriesByType('resource')
              .filter(entry => entry.name.includes('arena-role-tiles'))
              .reduce((total, entry) => total + (entry as PerformanceResourceTiming).transferSize, 0));
            const result = { roleArt, visit, readyMs, atlasRequests: atlasRequests.length, atlasBytes, ...metrics };
            await info.attach('emulated-mobile-metrics-' + visit, {
              body: JSON.stringify(result),
              contentType: 'application/json',
            });
            console.log(game, result);
            if (!roleArt) expect(atlasRequests).toHaveLength(0);
            else expect(atlasRequests.length).toBeGreaterThan(0);
            expect(errors).toEqual([]);
            expect(metrics.inputP95).toBeLessThan(100);
            expect(metrics.frameP95).toBeLessThan(33);
            if (visit === 'cold' && game !== 'jigsaw') {
              page.once('dialog', dialog => dialog.accept());
              await page.getByRole('button', {name:'Chốt vòng ngay'}).click();
              await page.getByRole('button', {name:'Chơi giải mới trong phòng'}).click();
              await page.getByRole('button', {name:'Bắt đầu giải'}).waitFor();
              await page.reload();
              await page.getByRole('button', {name:'Bắt đầu giải'}).waitFor();
            }
          }
        } finally {
          intervals.forEach(clearInterval);
          peers.forEach((ws) => ws.close());
        }
      },
    );
  }
}
