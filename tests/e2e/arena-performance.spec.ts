import { expect, test } from '@playwright/test';
test.use({ isMobile: true, hasTouch: true });

for (const game of ['jigsaw', 'bricks'] as const) {
  test(
    '20 concurrent seats with a mobile ' + game + ' board',
    async ({ page, request, baseURL }, info) => {
      const peers: WebSocket[] = [];
      const intervals: ReturnType<typeof setInterval>[] = [];
      const errors: string[] = [];
      try {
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
                  seq = m.room.players.find(
                    (p: { id: string }) => p.id === id,
                  ).seq;
                  inFlight = false;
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
        await page.getByRole('button', { name: 'Bắt đầu giải' }).click();
        const surface = page.locator(
          game === 'jigsaw' ? '.arena-puzzle' : '.arena-bricks',
        );
        await expect(surface).toBeVisible();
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
              buttons('.arena-tray button')[0].click();
              await nextFrame();
              button = buttons('.arena-puzzle button')[i];
              change = () => button.style.backgroundImage.includes('url');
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
            await new Promise((resolve) => setTimeout(resolve, 90));
          }
          running = false;
          const percentile = (arr: number[]) =>
            arr.sort((a, b) => a - b)[Math.ceil(arr.length * 0.95) - 1];
          return {
            frames: frames.length,
            inputs: responses.length,
            frameP95: percentile(frames),
            inputP95: percentile(responses),
          };
        }, game);
        await info.attach('emulated-mobile-metrics', {
          body: JSON.stringify(metrics),
          contentType: 'application/json',
        });
        console.log(game, metrics);
        expect(errors).toEqual([]);
        expect(metrics.inputP95).toBeLessThan(100);
        expect(metrics.frameP95).toBeLessThan(33);
      } finally {
        intervals.forEach(clearInterval);
        peers.forEach((ws) => ws.close());
      }
    },
  );
}
