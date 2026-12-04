import { test, expect, type Page } from '@playwright/test';
import { defaultSpySetup, suggestSpyCounts } from '../../shared/games/spy-setup';
import { beginSpyVote, createSpyGame, drawSpyFirst, drawSpyRoles, drawSpyWords, finishSpySpeaker, startSpyClues, viewSpyCard, type SpySession } from '../../shared/games/spy-moderator';

async function openSpy(page:Page){await page.goto('/?game=spy&mode=moderator');await expect(page.getByLabel('Tên quản trò',{exact:true})).toBeVisible();}
async function readSession(page:Page):Promise<SpySession>{
  return page.evaluate(()=>new Promise<SpySession>((resolve,reject)=>{
    const req=indexedDB.open('boardgamewithlu');req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result;const tx=db.transaction('settings');const get=tx.objectStore('settings').get('spy-moderator-v1');get.onsuccess=()=>resolve(get.result.value);tx.oncomplete=()=>db.close();tx.onerror=()=>reject(tx.error);};
  }));
}
async function seed(page:Page,state:SpySession){
  await page.evaluate(state=>new Promise<void>((resolve,reject)=>{
    const req=indexedDB.open('boardgamewithlu');req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction('settings','readwrite');tx.objectStore('settings').put({key:'spy-moderator-v1',value:state});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }),state);await page.reload();
}

test('existing host names and notes migrate into the playable setup, with animated draws and cards closed on reload',async({page})=>{
  await page.setViewportSize({width:390,height:844});await openSpy(page);
  await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
    const req=indexedDB.open('boardgamewithlu');req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction(['hostDrafts','settings'],'readwrite');tx.objectStore('settings').delete('spy-moderator-v1');tx.objectStore('hostDrafts').put({gameId:'spy',hostName:'lu',players:['a','b','c','d'],notes:'Ghi chú cũ của nhóm',updatedAt:Date.now()});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }));await page.reload();
  await expect(page.getByLabel('Tên quản trò',{exact:true})).toHaveValue('lu');
  await expect(page.getByLabel('Ghi chú của quản trò')).toHaveValue('Ghi chú cũ của nhóm');
  await expect(page.getByLabel('Số người chơi',{exact:true})).toHaveValue('4');
  await expect(page.locator('.spy-roster li')).toHaveCount(4);
  await page.getByRole('button',{name:'Chia vai & bắt đầu'}).click();
  await page.getByRole('button',{name:'Quay chia vai',exact:true}).click();
  await expect(page.locator('.spy-draw-animation')).toBeVisible();
  await expect(page.getByRole('button',{name:'Quay cặp từ',exact:true})).toBeDisabled();
  await expect(page.locator('.spy-draw-animation')).toHaveCount(0);
  await page.getByRole('button',{name:'Quay cặp từ',exact:true}).click();
  await expect(page.locator('.spy-draw-animation')).toHaveCount(0);
  const words = await page.locator('.spy-word-preview strong').allTextContents();
  await page.getByRole('button',{name:'Quay lại cặp khác',exact:true}).click();
  await expect(page.locator('.spy-draw-animation')).toHaveCount(0);
  expect((await page.locator('.spy-word-preview strong').allTextContents()).sort()).not.toEqual(words.sort());
  await page.getByRole('button',{name:'Quay người nói đầu',exact:true}).click();
  await expect(page.locator('.spy-draw-animation')).toHaveCount(0);
  await page.locator('.spy-player-grid button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.spy-open-card')).toHaveCSS('animation-name','spy-card-open');
  await page.reload();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.spy-secret-word')).toHaveCount(0);
  await expect(page.locator('.spy-player-grid button').first()).toContainText('Chưa xem');
});

test('four-player moderator game opens private cards, requires two clue rounds and scores a completed game once offline',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await openSpy(page);
  await page.getByLabel('Số người chơi',{exact:true}).selectOption('4');
  for(const name of ['An','Bình','Chi','Dung']){await page.getByRole('textbox',{name:'Tên người chơi',exact:true}).fill(name);await page.getByRole('button',{name:'Thêm vào danh sách'}).click();}
  await page.getByLabel('Tích lũy điểm qua các ván').check();
  await page.getByLabel('Cách chọn từ').selectOption('custom');
  await page.getByRole('button',{name:'Tự nhập cặp từ'}).click();
  await page.getByLabel('Từ của Dân thường',{exact:true}).fill('Phở');await page.getByLabel('Từ của Gián điệp',{exact:true}).fill('Bún bò');
  await page.getByRole('button',{name:'Chia vai & bắt đầu'}).click();
  await page.getByRole('button',{name:'Quay chia vai',exact:true}).click();
  await page.getByRole('button',{name:'Dùng cặp từ đã chuẩn bị',exact:true}).click();
  await page.getByRole('button',{name:'Quay người nói đầu',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Mở thẻ bí mật',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Bắt đầu vòng gợi ý 1'})).toBeDisabled();
  for(const name of ['An','Bình','Chi','Dung']){
    await page.locator('.spy-player-grid button').filter({has:page.getByText(name,{exact:true})}).click();
    const dialog=page.getByRole('dialog',{name,exact:true});await expect(dialog).toBeVisible();
    await expect(dialog.locator('.spy-secret-word')).toHaveText(/^(Phở|Bún bò)$/);
    await expect(dialog).not.toContainText('Dân thường');await expect(dialog).not.toContainText('Gián điệp');
    if(name==='An')await dialog.screenshot({path:'test-results/spy-word-card-mobile.png'});
    await dialog.getByRole('button',{name:'Úp thẻ · Đã xem'}).click();
    await expect(page.locator('.spy-secret-word')).toHaveCount(0);
  }
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  const before=await readSession(page);const spy=before.game!.players.find(p=>p.role==='spy')!;
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await page.reload();
  await context.setOffline(true);await page.reload();
  await page.getByRole('button',{name:'Bắt đầu vòng gợi ý 1'}).click();
  for(let i=0;i<4;i++)await page.getByRole('button',{name:/^Đã nói ·/}).click();
  await expect(page.getByRole('heading',{name:'Lượt nói gợi ý'})).toBeVisible();
  await expect(page.getByText('VÒNG GỢI Ý 2 · TRƯỚC VOTE 1',{exact:true})).toBeVisible();
  for(let i=0;i<4;i++)await page.getByRole('button',{name:/^Đã nói ·/}).click();
  const timer=page.getByRole('region',{name:'Đồng hồ tranh luận'});
  await timer.getByRole('button',{name:'Bắt đầu',exact:true}).click();await expect(timer.getByText('Đang chạy',{exact:true})).toBeVisible();
  await page.reload();await expect(timer.getByText('Đang chạy',{exact:true})).toBeVisible();
  await timer.getByRole('button',{name:'Tạm dừng'}).click();await timer.getByRole('button',{name:'Reset',exact:true}).click();await expect(timer.getByRole('timer')).toHaveText('02:00');
  await page.getByRole('button',{name:'Kết thúc tranh luận · Vote 1'}).click();
  await page.locator('.spy-player-grid').getByRole('button',{name:spy.name,exact:true}).click();
  await page.getByRole('button',{name:'Chốt loại 1 người',exact:true}).click();
  await page.getByRole('button',{name:'Đã công bố · Tiếp tục'}).click();
  await expect(page.getByRole('heading',{name:'Phe Dân thường thắng',exact:true})).toBeVisible();
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  const scored=await readSession(page);expect(scored.roster.map(p=>p.score).sort()).toEqual([0,2,2,2]);
  await page.reload();expect((await readSession(page)).roster).toEqual(scored.roster);
  await page.setViewportSize({width:320,height:720});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/spy-result-mobile.png',fullPage:true});
  await page.getByRole('button',{name:'Hoàn tác bước vừa chốt'}).click();
  await expect(page.getByRole('heading',{name:'Công bố vai',exact:true})).toBeVisible();
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();expect((await readSession(page)).roster.every(p=>p.score===0)).toBe(true);
  await context.setOffline(false);
});

test('seven players let White guess immediately, resume after a miss, and preserve joiner scores across reload',async({page})=>{
  await page.setViewportSize({width:320,height:720});await page.emulateMedia({reducedMotion:'reduce'});await openSpy(page);
  const setup={...defaultSpySetup(),count:7,counts:suggestSpyCounts(7),scoring:true,wordMode:'custom' as const};
  const roster=Array.from({length:7},(_,i)=>({id:`p${i}`,name:`Người ${i+1}`,score:10+i,active:true}));
  let game=drawSpyFirst(drawSpyWords(drawSpyRoles(createSpyGame(setup,roster),()=>0),()=>0),()=>0);
  for(const player of game.players)game=viewSpyCard(game,player.id);game=startSpyClues(game);
  while(game.phase==='clues')game=finishSpySpeaker(game,()=>0);game=beginSpyVote(game);
  await seed(page,{version:1,setup,roster,game,results:[],undo:[]});
  const white=game.players.find(p=>p.role==='white')!,spies=game.players.filter(p=>p.role==='spy'),civilian=game.players.find(p=>p.role==='civilian')!;
  await page.locator('.spy-player-grid').getByRole('button',{name:white.name,exact:true}).click();await page.getByRole('button',{name:'Chốt loại 1 người · Giấu vai'}).click();
  await expect(page.getByRole('heading',{name:`${white.name} · Kẻ Trắng`,exact:true})).toBeVisible();
  await expect(page.getByText('Phở',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:`${white.name} · Kẻ Trắng`,exact:true})).toBeVisible();
  await page.getByLabel('Đáp án người chơi').fill('Sai');await page.getByRole('button',{name:'Chốt đáp án',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Lượt nói gợi ý'})).toBeVisible();
  await expect(page.locator('.spy-speaking-order')).not.toContainText(white.name);
  await expect(page.locator('.spy-private-notes')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Kẻ Trắng đoán từ'})).toHaveCount(0);
  await page.getByLabel('Tên người vào ván sau').fill('Bạn mới');await page.getByRole('button',{name:'Thêm',exact:true}).click();
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  const joined=await readSession(page);expect(joined.roster.at(-1)?.score).toBe(10);expect(joined.game!.players).toHaveLength(7);
  await page.reload();await expect(page.locator('.spy-private-notes')).toHaveCount(0);
  for(let i=0;i<6;i++)await page.getByRole('button',{name:/^Đã nói ·/}).click();
  await page.getByRole('button',{name:'Kết thúc tranh luận · Vote 2'}).click();
  for(const player of [...spies,civilian])await page.locator('.spy-player-grid').getByRole('button',{name:player.name,exact:true}).click();
  await page.getByRole('button',{name:'Chốt loại 3 người',exact:true}).click();
  await expect(page.locator('.spy-revealed')).toContainText(white.name);await expect(page.locator('.spy-revealed')).toContainText('Kẻ Trắng');
  await expect(page.getByText('Phở',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Đã công bố · Tiếp tục'}).click();
  await expect(page.getByRole('heading',{name:'Kẻ Trắng đoán từ',exact:true})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Phe Dân thường thắng',exact:true})).toBeVisible();
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  const ended=await readSession(page);expect(ended.roster.find(p=>p.id===white.id)?.score).toBe(roster.find(p=>p.id===white.id)!.score);
  expect(ended.game!.whiteGuesses).toHaveLength(1);
  expect(ended.roster.find(p=>p.name==='Bạn mới')?.score).toBe(10);
});
