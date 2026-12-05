import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import type { Session } from '../../src/lib/db';
import type { OnlineView, OnlineCommand } from '../../shared/online';

async function session(page: Page): Promise<Session> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('boardgamewithlu');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, query = db.transaction('sessions').objectStore('sessions').getAll();
      query.onsuccess = () => { db.close(); resolve(query.result[0]); };
    };
  }));
}
async function snapshot(page: Page, seat: Session): Promise<OnlineView> {
  const response = await page.request.get(`/api/rooms/${seat.code}`, { headers: { Authorization: `Bearer ${seat.token}` } });
  expect(response.status()).toBe(200);
  return (await response.json()).room;
}
async function act(page: Page, seat: Session, input: Omit<OnlineCommand, 'id' | 'phaseId'>) {
  const view = await snapshot(page, seat);
  const response = await page.request.post(`/api/rooms/${seat.code}/command`, {
    headers: { Authorization: `Bearer ${seat.token}` }, data: { ...input, id: crypto.randomUUID(), phaseId: view.phaseId },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).room as OnlineView;
}

test('werewolf effects: morning art, floating votes and transparent wolf victory video',async({browser})=>{
  const contexts:BrowserContext[]=[];
  const make=async(name:string,code?:string)=>{
    const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference'});contexts.push(context);
    const page=await context.newPage();await page.goto(`/?game=werewolf&mode=multiplayer${code?`&room=${code}`:''}`);
    await page.getByLabel('Tên của bạn').fill(name);
    await page.getByRole('button',{name:code?'Vào phòng':/^Tạo phòng /,exact:!!code}).click();
    await expect(page.getByText('Đã kết nối',{exact:true})).toBeVisible();
    return {page,seat:await session(page)};
  };
  try{
    const host=await make('Host'),seats=[];
    for(const name of ['An','Bình','Chi','Dũng'])seats.push(await make(name,host.seat.code));
    let state=await act(host.page,host.seat,{type:'start'});
    for(const p of seats)await act(host.page,host.seat,{type:'seen',actorId:p.seat.playerId});
    state=await act(host.page,host.seat,{type:'next'});
    const wolf=state.hostWolf!.players.find(p=>p.role==='wolf')!,civilians=state.hostWolf!.players.filter(p=>p.role==='villager');
    await act(host.page,host.seat,{type:'action',actorId:wolf.id,targets:[civilians[0].id]});
    await act(host.page,host.seat,{type:'next'});
    state=await act(host.page,host.seat,{type:'next'});expect(state.phase).toBe('day');
    await expect(host.page.locator('.online-day-art')).toHaveCSS('background-image',/meme.*5/);
    state=await act(host.page,host.seat,{type:'next'});
    for(const player of state.players.filter(p=>!p.host&&p.alive))await act(host.page,host.seat,{type:'action',actorId:player.id,targets:[civilians[1].id]});
    await expect(host.page.locator('.meme-float')).toHaveCount(2);
    await expect(host.page.locator('.meme-stream')).toHaveCSS('pointer-events','none');
    await host.page.bringToFront();
    state=await act(host.page,host.seat,{type:'next'});expect(state.winner).toBe('Phe Sói');
    const canvas=host.page.locator('.wolf-victory canvas');
    await expect(canvas).toBeVisible();
    await expect(host.page.locator('.online-victory .wolf-victory')).toBeVisible();
    await expect.poll(()=>canvas.evaluate(el=>{
      const c=el as HTMLCanvasElement,pixels=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
      let transparent=0,opaque=0,green=0;
      for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]===0)transparent++;if(pixels[i+3]>200){opaque++;if(pixels[i+1]>Math.max(pixels[i],pixels[i+2])+40)green++;}}
      const video=document.querySelector('.wolf-victory video') as HTMLVideoElement|null;
      return {hasTransparent:transparent>1000,hasOpaque:opaque>100,green,entered:(video?.currentTime??0)>1.2};
    })).toMatchObject({hasTransparent:true,hasOpaque:true,green:0,entered:true});
    await host.page.screenshot({path:'test-results/wolf-victory-transparent.png'});
    await host.page.reload();await expect(host.page.getByText('Đã kết nối',{exact:true})).toBeVisible();
    await expect(host.page.locator('.wolf-victory')).toHaveCount(0);
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});

for (const gameId of ['werewolf', 'spy'] as const) {
  test(`${gameId}: five devices, private flip cards, player actions, host recovery and completed round`, async ({ browser }) => {
    const contexts: BrowserContext[] = [], errors: string[] = [];
    const makePage = async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      contexts.push(context); const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => void dialog.accept());
      return page;
    };
    try {
      let host = await makePage(); await host.goto(`/?game=${gameId}&mode=multiplayer`);
      await host.getByLabel('Tên của bạn').fill('Lu');
      await host.getByRole('button', { name: /^Tạo phòng / }).click();
      await expect(host.getByText('Đã kết nối', { exact: true })).toBeVisible();
      const owner = await session(host);
      expect(owner.protocol).toBe(2); expect(owner.gameId).toBe(gameId);
      if (gameId === 'spy') {
        await expect(host.getByRole('button', { name: 'Quay cặp từ', exact: true })).toBeVisible();
        await expect(host.getByRole('button', { name: 'Chia vai & bắt đầu' })).toBeDisabled();
      }
      const seats: { page: Page; seat: Session }[] = [];
      for (const name of ['An', 'Bình', 'Chi', 'Dũng']) {
        const page = await makePage(); await page.goto(`/?game=${gameId}&mode=multiplayer&room=${owner.code}`);
        await page.getByLabel('Tên của bạn').fill(name); await page.getByRole('button', { name: 'Vào phòng', exact: true }).click();
        await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible();
        seats.push({ page, seat: await session(page) });
      }
      let approvedWords: string[] = [];
      if (gameId === 'spy') {
        await expect(host.getByRole('button', { name: 'Chia vai & bắt đầu' })).toBeDisabled();
        await host.getByRole('button', { name: 'Quay cặp từ', exact: true }).click();
        const firstPair = await host.locator('.spy-word-preview strong').allTextContents();
        await host.getByRole('button', { name: 'Quay lại cặp khác', exact: true }).click();
        approvedWords = await host.locator('.spy-word-preview strong').allTextContents();
        expect([...approvedWords].sort()).not.toEqual([...firstPair].sort());
      }
      await host.getByRole('button', { name: 'Chia vai & bắt đầu' }).click();
      await expect(host.locator('.online-phase')).toContainText('Nhận thẻ');
      if (gameId === 'spy') expect((await snapshot(host, owner)).hostSpy?.words).toEqual({ civilian: approvedWords[0], spy: approvedWords[1] });
      for (const { page } of seats) {
        const card = page.getByRole('button', { name: 'Mở thẻ bí mật' });
        await expect(card).toHaveAttribute('aria-pressed', 'false');
        if (page === seats[0].page) {
          await card.scrollIntoViewIfNeeded();
          const bounds = (await card.boundingBox())!;
          await page.mouse.move(bounds.x + 30, bounds.y + 160);
          await page.mouse.down();
          await page.mouse.move(bounds.x + 240, bounds.y + 160, { steps: 12 });
          await page.mouse.up();
          await expect(page.getByRole('button', { name: 'Úp thẻ bí mật' })).toHaveAttribute('aria-pressed', 'true');
          await page.evaluate(() => window.dispatchEvent(new Event('blur')));
          await expect(card).toHaveAttribute('aria-pressed', 'false');
        } else await page.emulateMedia({ reducedMotion: 'reduce' });
        await card.focus(); await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Úp thẻ bí mật' })).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: 'Úp thẻ', exact: true }).click();
      }
      await expect(host.getByRole('button', { name: 'Bắt đầu lượt chơi' })).toBeEnabled();
      await host.getByRole('button', { name: 'Bắt đầu lượt chơi' }).click();
      let state = await snapshot(host, owner);
      const victim = seats.find(p => !state.players.find(q => q.id === p.seat.playerId)?.role?.includes('Sói'))!;
      const view = await snapshot(victim.page, victim.seat);
      expect(view.hostWolf).toBeUndefined(); expect(view.hostSpy).toBeUndefined(); expect(view.choices).toBeUndefined();
      expect(view.players.every(p => p.role === undefined && p.word === undefined)).toBe(true);
      await victim.page.screenshot({ path: `test-results/${gameId}-online-card.png`, fullPage: true });
      // Host disconnect pauses the server state; the same IndexedDB seat resumes it.
      const hostContext = host.context(); await host.close();
      await expect(victim.page.getByText('Ván đang tạm dừng vì quản trò mất kết nối.')).toBeVisible();
      host = await hostContext.newPage(); host.on('dialog', dialog => void dialog.accept()); await host.goto(`/?room=${owner.code}`);
      await expect(host.getByRole('button', { name: 'Tiếp tục ván', exact: true })).toBeEnabled();
      await host.getByRole('button', { name: 'Tiếp tục ván', exact: true }).click();
      if (gameId === 'werewolf') {
        state = await snapshot(host, owner);
        const wolf = seats.find(p => state.players.find(q => q.id === p.seat.playerId)?.role === 'Sói thường')!;
        await wolf.page.locator('.online-action').getByRole('button', { name: victim.seat.name, exact: true }).click();
        await expect(wolf.page.locator('.online-action .target.selected [data-effect="wolf"]')).toHaveCount(1);
        await expect(wolf.page.locator('.online-action .target:not(.selected) .target-fx')).toHaveCount(0);
        await wolf.page.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).click();
        await expect(wolf.page.getByText(/Đã ghi nhận/)).toBeVisible();
        await expect(wolf.page.getByText(/Phiếu đã gửi thành công. Đang chờ quản trò chốt lượt/)).toBeVisible();
        await expect(wolf.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true})).toBeDisabled();
        await expect(wolf.page.getByRole('button',{name:victim.seat.name,exact:true}).locator('.online-target-voters')).toHaveText(wolf.seat.name);
        const alternative=seats.find(p=>p.seat.playerId!==wolf.seat.playerId&&p.seat.playerId!==victim.seat.playerId)!;
        await wolf.page.locator('.online-action').getByRole('button',{name:alternative.seat.name,exact:true}).click();
        await expect(wolf.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true})).toBeEnabled();
        await wolf.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true}).click();
        await expect(wolf.page.getByRole('button',{name:victim.seat.name,exact:true}).locator('.online-target-voters')).toHaveCount(0);
        await expect(wolf.page.getByRole('button',{name:alternative.seat.name,exact:true}).locator('.online-target-voters')).toHaveText(wolf.seat.name);
        await wolf.page.locator('.online-action').getByRole('button',{name:victim.seat.name,exact:true}).click();
        await wolf.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true}).click();
        await expect(wolf.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true})).toBeDisabled();
        await expect(host.getByLabel('Tổng hợp lựa chọn').locator('li').filter({ hasText: victim.seat.name })).toContainText('1 phiếu');
        await wolf.page.reload(); await expect(wolf.page.getByText('Đã kết nối', { exact: true })).toBeVisible();
        expect((await snapshot(wolf.page, wolf.seat)).choice?.targets).toEqual([victim.seat.playerId]);
        state = await act(host, owner, { type: 'next' });
        const seer = seats.find(p => state.players.find(q => q.id === p.seat.playerId)?.role === 'Tiên tri')!;
        await seer.page.bringToFront();
        await seer.page.locator('.online-action').getByRole('button',{name:wolf.seat.name,exact:true}).click();
        await seer.page.getByRole('button',{name:'Xác nhận lựa chọn',exact:true}).click();
        const inspection=seer.page.locator('.online-private-result');
        await expect(inspection).toBeVisible();await expect(inspection).toContainText('là Sói');
        await seer.page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
        await expect(inspection).not.toBeVisible();
        await seer.page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
        await expect(inspection).toBeVisible();await expect(inspection).toContainText('là Sói');
        await inspection.getByRole('button',{name:'Đã xem · Đóng',exact:true}).click();
        await expect(seer.page.locator('.online-room')).toHaveAttribute('data-private-result-pending','false');
        expect((await snapshot(seer.page, seer.seat)).messages.join(' ')).toContain('là Sói');
        state = await snapshot(host, owner);
        expect(state.phase).toBe('night');
        await expect(host.getByTestId('advance-phase')).toHaveText('Tiên tri đã nhắm mắt · Công bố buổi sáng');
        await host.getByTestId('advance-phase').click();
        await expect(host.locator('.online-phase')).toContainText('Trời sáng');
        await expect(seer.page.locator('.online-private-result')).not.toBeVisible();
        await expect(seer.page.getByText('Kết quả riêng của bạn', {exact:true})).toHaveCount(0);
        await seer.page.getByRole('button',{name:'Thẻ của tôi',exact:true}).click();
        await seer.page.getByRole('button',{name:'Mở thẻ bí mật',exact:true}).click();
        await expect(seer.page.locator('.private-card-notes')).toContainText('là Sói');
        await seer.page.getByRole('button',{name:'Cất thẻ',exact:true}).click();
        state = await snapshot(host, owner);
        expect(state.phase).toBe('day'); expect(state.players.find(p => p.id === victim.seat.playerId)?.alive).toBe(false);
        await expect(wolf.page.getByRole('button', { name: '👻 Thả meme', exact: true })).toHaveCount(0);
        await victim.page.bringToFront();
        await victim.page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(victim.page.locator('.meme-eliminated')).toBeVisible();
        await victim.page.getByRole('button', { name: '👻 Thả meme', exact: true }).click();
        const picker = victim.page.getByRole('dialog', { name: 'Chọn meme để thả' });
        await expect(picker.locator('.meme-grid button')).toHaveCount(34);
        await victim.page.setViewportSize({ width: 320, height: 720 });
        await picker.getByRole('button', { name: 'Meme 10', exact: true }).click();
        await picker.screenshot({ path: 'test-results/werewolf-meme-picker-320.png' });
        expect(await victim.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await host.getByRole('checkbox', { name: 'Cho phép thả meme' }).click();
        await expect(host.getByRole('checkbox', { name: 'Cho phép thả meme' })).not.toBeChecked();
        await expect(picker).not.toBeVisible();
        await expect(victim.page.getByRole('button', { name: 'Quản trò đã tắt meme' })).toBeDisabled();
        await host.getByRole('checkbox', { name: 'Cho phép thả meme' }).click();
        await expect(host.getByRole('checkbox', { name: 'Cho phép thả meme' })).toBeChecked();
        await victim.page.getByRole('button', { name: '👻 Thả meme', exact: true }).click();
        await picker.getByRole('button', { name: 'Meme 10', exact: true }).click();
        await picker.getByRole('button', { name: 'Thả ảnh này', exact: true }).click();
        await expect(picker).not.toBeVisible();
        await expect(host.getByLabel('Meme vừa gửi')).toContainText(victim.seat.name);
        await expect(wolf.page.getByLabel('Meme vừa gửi')).toContainText(victim.seat.name);
        await expect(victim.page.getByRole('button', { name: /Thả tiếp sau/ })).toBeDisabled();
        await wolf.page.getByLabel('Meme vừa gửi').screenshot({ path: 'test-results/werewolf-meme-reaction.png' });
        expect((await snapshot(host, owner)).phaseId).toBe(state.phaseId);
        await expect(host.getByLabel('Meme vừa gửi')).toHaveCount(0, { timeout: 7000 });
        await victim.page.reload();
        await expect(victim.page.getByText('Đã kết nối', { exact: true })).toBeVisible();
        await expect(victim.page.getByLabel('Meme vừa gửi')).toHaveCount(0);
        await act(host, owner, { type: 'next' });
        for (const p of seats.filter(p => p.seat.playerId !== victim.seat.playerId)) await act(p.page, p.seat, { type: 'action', targets: [wolf.seat.playerId] });
        await expect(wolf.page.locator('.meme-waiting')).toBeVisible();
        state = await act(host, owner, { type: 'next' }); expect(state.phase).toBe('ended');
        for (const page of [host, wolf.page, victim.page]) {
          const outcome=page.getByRole('status',{name:'Kết quả treo cổ'});
          await expect(outcome).toContainText(`${wolf.seat.name} bị treo cổ`);
          await expect(outcome.locator('img')).toHaveAttribute('src','/meme/meme (19).jpg');
        }
        await host.getByRole('button',{name:'Hiện thông tin riêng của quản trò'}).click();
        await expect(host.locator('.online-roster li').filter({hasText:wolf.seat.name}).last()).toContainText('Đã chết');
        await host.locator('.online-history summary').click();
        await expect(host.locator('.online-history')).toContainText('Còn sống:');
        await expect(host.locator('.online-history')).toContainText(`${wolf.seat.name} (`);
        await expect(host.getByRole('status',{name:'Kết quả treo cổ'})).toHaveCount(0,{timeout:8000});
        await expect(host.locator('.meme-ended')).toBeVisible();
        await expect(wolf.page.locator('.meme-waiting')).toHaveCount(0);
        await expect(wolf.page.getByRole('button', { name: '👻 Thả meme', exact: true })).toBeEnabled();
        await act(host, owner, { type: 'meme', memeId: 'meme-30' });
        await act(wolf.page, wolf.seat, { type: 'meme', memeId: 'meme-1' });
        await expect(victim.page.locator('.meme-stream figure')).toHaveCount(2);
        await host.getByRole('checkbox', { name: 'Cho phép thả meme' }).click();
        await expect(host.getByRole('checkbox', { name: 'Cho phép thả meme' })).not.toBeChecked();
        await expect(victim.page.locator('.meme-stream figure')).toHaveCount(0);
      } else {
        state = await snapshot(host, owner);
        const last = state.hostSpy!.order.at(-1)!;
        const name = state.players.find(p => p.id === last)!.name;
        await host.getByLabel(`Gợi ý của ${name}`, { exact: true }).fill('Nhập trước cho người cuối');
        await host.getByRole('button', { name: `Lưu gợi ý của ${name}`, exact: true }).click();
        await expect(host.getByRole('button', { name: `Lưu gợi ý của ${name}`, exact: true })).toBeDisabled();
        await host.reload();
        await expect(host.getByText('Đã kết nối', { exact: true })).toBeVisible();
        if ((await snapshot(host, owner)).paused) await host.getByRole('button', { name: 'Tiếp tục ván', exact: true }).click();
        await expect(host.getByLabel(`Gợi ý của ${name}`, { exact: true })).toHaveValue('Nhập trước cho người cuối');
        expect((await snapshot(host, owner)).hostSpy!.spoken).toEqual([]);
        for (let index = 0; index < 8; index++) {
          state = await snapshot(host, owner);
          const speaker = seats.find(p => p.seat.playerId === state.speaker)!;
          await act(speaker.page, speaker.seat, { type: 'clue', text: `Gợi ý ${index}` });
        }
        state = await act(host, owner, { type: 'next' }); expect(state.phase).toBe('vote');
        const spy = state.hostSpy!.players.find(p => p.role === 'spy')!;
        for (const p of seats) await act(p.page, p.seat, { type: 'action', targets: [spy.id] });
        state = await act(host, owner, { type: 'next', targets: [spy.id] }); expect(state.phase).toBe('reveal');
        state = await act(host, owner, { type: 'next' }); expect(state.phase).toBe('ended');
      }
      expect(state.recap).toBeTruthy();
      // Recovery rotates both secrets and rejects the previous credential.
      const oldSeat = victim.seat;
      const recovered = await host.request.post(`/api/rooms/${owner.code}/recover`, { data: { recovery: oldSeat.recovery } });
      expect(recovered.status()).toBe(200); expect((await recovered.json()).playerId).toBe(oldSeat.playerId);
      expect((await host.request.get(`/api/rooms/${owner.code}`, { headers: { Authorization: `Bearer ${oldSeat.token}` } })).status()).toBe(401);
      expect(errors).toEqual([]);
      expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await Promise.all(contexts.map(context => context.close())); }
  });
}
