import { test, expect, type Page } from '@playwright/test';
import { defaultSpySetup } from '../../shared/games/spy-setup';
import { createSpyGame, drawSpyFirst, drawSpyRoles, drawSpyWords, startSpyClues, viewSpyCard, type SpySession } from '../../shared/games/spy-moderator';

async function settings(page:Page){return page.evaluate(()=>new Promise<{key:string;value:unknown}[]>((resolve,reject)=>{
  const req=indexedDB.open('boardgamewithlu');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('settings'),get=tx.objectStore('settings').getAll();get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};
}));}

test('topic library, private words and Gemini preview work without exposing the key to game saves',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/?game=spy&mode=moderator');
  const library=page.getByRole('region',{name:'Kho cặp từ khóa'});
  await expect(library).toBeVisible();await expect(page.locator('body')).toHaveClass(/spy-theme/);
  await page.getByLabel('Chủ đề cặp từ').selectOption('food');await page.getByLabel('Mức độ cặp từ').selectOption('easy');
  await expect(library.getByText('Sẽ quay trong 2 cặp theo chủ đề và mức độ đã chọn.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Hiện từ khóa cho quản trò',exact:true}).click();
  await expect(page.locator('.spy-word-table tbody tr')).toHaveCount(2);
  await page.getByRole('button',{name:'Dùng cặp Phở và Bún bò',exact:true}).click();
  await expect(page.getByLabel('Cách chọn từ')).toHaveValue('custom');
  await page.getByLabel('Từ của Dân thường',{exact:true}).fill('Xôi gà');await page.getByLabel('Từ của Gián điệp',{exact:true}).fill('Cơm gà');
  await page.getByLabel('Điểm chung (tùy chọn)').fill('Đều có gạo và thịt gà.');await page.getByLabel('Khác biệt (tùy chọn)').fill('Gạo nếp hoặc gạo tẻ.');
  await page.getByRole('button',{name:'Lưu cặp tự nhập vào kho'}).click();await expect(page.getByText('Đã lưu 1 cặp vào kho riêng trên thiết bị.')).toBeVisible();
  await page.reload();await page.getByRole('button',{name:'Hiện từ khóa cho quản trò'}).click();
  await expect(page.locator('.spy-word-table tbody')).toContainText('Xôi gà');
  await page.locator('.spy-gemini summary').click();
  const fakeKey='test-only-key-not-a-real-credential';await page.getByLabel('Gemini API key',{exact:true}).fill(fakeKey);
  await expect(page.getByLabel('Gemini API key',{exact:true})).toHaveAttribute('type','password');
  await page.getByRole('button',{name:'Lưu cấu hình Gemini'}).click();
  expect(JSON.stringify(await settings(page))).not.toContain(fakeKey);
  await page.route('**/api/spy/words',async route=>{
    expect(route.request().headers()['x-gemini-key']).toBe(fakeKey);
    expect(route.request().postDataJSON()).toMatchObject({topic:'food',level:'easy',count:5});
    await route.fulfill({json:{pairs:[{id:'test-pair',first:'Chè đậu xanh',second:'Chè đậu đỏ',common:'Món chè từ đậu, ngọt và có thể ăn lạnh.',difference:'Khác loại đậu và màu sắc.',topic:'food',level:'easy',source:'gemini'}]}});
  });
  await page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'}).click();
  await expect(page.locator('.spy-generated')).toContainText('Chè đậu xanh');
  expect(JSON.stringify((await settings(page)).find(row=>row.key==='spy-word-library-v1'))).not.toContain('Chè đậu xanh');
  await page.getByRole('button',{name:'Lưu cặp này',exact:true}).click();await expect(page.locator('.spy-word-table tbody')).toContainText('Chè đậu xanh');
  await page.getByRole('button',{name:'Dùng cho ván này',exact:true}).click();await expect(page.getByLabel('Từ của Dân thường',{exact:true})).toHaveValue('Chè đậu xanh');
  await page.setViewportSize({width:320,height:720});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByLabel('Gemini API key',{exact:true}).fill('');await library.screenshot({path:'test-results/spy-library-mobile.png'});
  await page.getByLabel('Gemini API key',{exact:true}).fill(fakeKey);
  await page.getByLabel('Nhớ key trên thiết bị này').check();await page.getByRole('button',{name:'Lưu cấu hình Gemini'}).click();
  await expect.poll(async()=>JSON.stringify((await settings(page)).find(row=>row.key==='spy-gemini-settings-v1'))).toContain(fakeKey);
  await page.reload();await page.locator('.spy-gemini summary').click();await expect(page.getByLabel('Gemini API key',{exact:true})).toHaveValue(fakeKey);
  expect(JSON.stringify((await settings(page)).find(row=>row.key==='spy-moderator-v1'))).not.toContain(fakeKey);
  await page.getByRole('button',{name:'Quên key',exact:true}).click();await expect.poll(async()=>JSON.stringify(await settings(page))).not.toContain(fakeKey);
  await page.getByLabel('Gemini API key',{exact:true}).fill(fakeKey);
  await page.unroute('**/api/spy/words');await page.route('**/api/spy/words',route=>route.fulfill({status:429,json:{error:'Gemini đã hết quota.'}}));
  await page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'}).click();await expect(page.getByRole('alert')).toContainText('hết quota');
  await page.context().setOffline(true);await expect(page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'})).toBeDisabled();await page.context().setOffline(false);
  await page.getByRole('button',{name:'Thư viện game',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/spy-theme/);
});

test('clue notes persist by speaker and round, and remain available during discussion after reload',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/?game=spy&mode=moderator');
  await expect(page.getByLabel('Tên quản trò',{exact:true})).toBeVisible();
  const setup=defaultSpySetup(),roster=Array.from({length:7},(_,i)=>({id:`p${i}`,name:`Người ${i+1}`,active:true,score:0}));
  let game=drawSpyFirst(drawSpyWords(drawSpyRoles(createSpyGame(setup,roster),()=>0),()=>0),()=>0);
  for(const p of game.players)game=viewSpyCard(game,p.id);game=startSpyClues(game);
  const state:SpySession={version:1,setup,roster,game,results:[],undo:[]};
  await page.evaluate(state=>new Promise<void>((resolve,reject)=>{const req=indexedDB.open('boardgamewithlu');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('settings','readwrite');tx.objectStore('settings').put({key:'spy-moderator-v1',value:state});tx.oncomplete=()=>{db.close();resolve();};};}),state);await page.reload();
  const first=game.players.find(p=>p.id===game.order[0])!,second=game.players.find(p=>p.id===game.order[1])!;
  await page.getByLabel(`Gợi ý của ${first.name}`,{exact:true}).fill('Có mùi thơm');
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();await page.reload();
  await expect(page.getByLabel(`Gợi ý của ${first.name}`,{exact:true})).toHaveValue('Có mùi thơm');
  await expect(page.locator('.spy-host-keyword')).toHaveCount(0);
  await page.getByRole('button',{name:'Hiện thông tin riêng của quản trò'}).click();
  for(const player of game.players){
    const row=page.locator('.spy-host-words li').filter({has:page.getByText(player.name,{exact:true})});
    await expect(row.locator('.spy-host-keyword')).toHaveText(player.role==='white'?'Không có từ khóa':game.words![player.role!]);
  }
  await page.locator('.spy-host-words').screenshot({path:'test-results/spy-host-words-mobile.png'});
  await page.getByRole('button',{name:'Ẩn thông tin quản trò'}).click();
  await expect(page.locator('.spy-host-keyword')).toHaveCount(0);
  await page.getByRole('button',{name:/^Đã nói ·/}).click();await page.getByLabel(`Gợi ý của ${second.name}`,{exact:true}).fill('Hay dùng buổi sáng');
  await page.getByLabel(`Ghi chú vòng 1 của ${first.name}`,{exact:true}).fill('Mùi thơm đặc trưng');
  await page.locator('.spy-section').filter({has:page.locator('.spy-speaking-order')}).screenshot({path:'test-results/spy-clue-notes-mobile.png'});
  for(let i=1;i<7;i++)await page.getByRole('button',{name:/^Đã nói ·/}).click();
  await expect(page.getByRole('heading',{name:'Tranh luận',exact:true,level:2})).toBeVisible();
  await page.locator('.spy-clue-history summary').click();await expect(page.locator('.spy-clue-history')).toContainText('Mùi thơm đặc trưng');await expect(page.locator('.spy-clue-history')).toContainText('Hay dùng buổi sáng');
  await page.reload();await page.locator('.spy-clue-history summary').click();await expect(page.locator('.spy-clue-history')).toContainText('Mùi thơm đặc trưng');
});
