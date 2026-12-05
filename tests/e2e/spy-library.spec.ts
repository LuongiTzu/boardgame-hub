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
  await expect(library.getByText('Sẽ quay trong 12 cặp theo chủ đề và mức độ đã chọn.',{exact:true})).toBeVisible();
  await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho',exact:true}).click();
  await page.getByLabel('Chủ đề trong kho').selectOption('all');
  await page.getByLabel('Mức độ trong kho').selectOption('all');
  await expect(page.locator('.spy-library-table tbody tr')).toHaveCount(20);
  await page.getByLabel('Chủ đề trong kho').selectOption('food');
  await page.getByLabel('Mức độ trong kho').selectOption('easy');
  await expect(page.locator('.spy-library-table tbody tr')).toHaveCount(12);
  await page.getByRole('dialog',{name:'Chọn cặp từ trong kho'}).screenshot({path:'test-results/spy-word-picker-mobile.png'});
  await page.getByRole('button',{name:'Dùng cặp Phở và Bún bò',exact:true}).click();
  await expect(page.getByLabel('Cách chọn từ')).toHaveValue('custom');
  await page.getByLabel('Từ của Dân thường',{exact:true}).fill('Xôi gà');await page.getByLabel('Từ của Gián điệp',{exact:true}).fill('Cơm gà');
  await page.getByRole('button',{name:'Lưu cặp tự nhập vào kho'}).click();await expect(page.getByText('Đã lưu 1 cặp vào kho riêng trên thiết bị.')).toBeVisible();
  await page.reload();await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho'}).click();
  await expect(page.getByRole('dialog',{name:'Chọn cặp từ trong kho'})).toContainText('Xôi gà');
  await page.getByRole('button',{name:'Đóng kho từ'}).click();
  await page.getByLabel('Cách chọn từ').selectOption('gemini');
  await page.getByLabel('Mô tả chủ đề').fill('món ăn từ đậu');
  await expect(page.getByLabel('Gemini API key',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Model Gemini',{exact:true})).toHaveCount(0);
  await page.route('**/api/spy/words',async route=>{
    expect(route.request().headers()['x-gemini-key']).toBeUndefined();
    expect(route.request().postDataJSON()).not.toHaveProperty('model');
    expect(route.request().postDataJSON()).toMatchObject({topic:'food',level:'easy',count:5,extra:'món ăn từ đậu'});
    await route.fulfill({json:{pairs:[{id:'test-pair',first:'Chè đậu xanh',second:'Chè đậu đỏ',common:'Món chè từ đậu, ngọt và có thể ăn lạnh.',difference:'Khác loại đậu và màu sắc.',topic:'food',level:'easy',source:'gemini'}]}});
  });
  await page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'}).click();
  await expect(page.locator('.spy-generated')).toContainText('Chè đậu xanh');
  expect(JSON.stringify((await settings(page)).find(row=>row.key==='spy-word-library-v1'))).not.toContain('Chè đậu xanh');
  await page.getByRole('button',{name:'Lưu vào kho',exact:true}).click();await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho'}).click();await expect(page.getByRole('dialog',{name:'Chọn cặp từ trong kho'})).toContainText('Chè đậu xanh');await page.getByRole('button',{name:'Đóng kho từ'}).click();
  await page.getByLabel('Cách chọn từ').selectOption('gemini');await page.getByRole('button',{name:'Dùng cho ván này',exact:true}).click();await expect(page.getByLabel('Từ của Dân thường',{exact:true})).toHaveValue('Chè đậu xanh');
  await page.setViewportSize({width:320,height:720});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await library.screenshot({path:'test-results/spy-library-mobile.png'});
  await page.evaluate(()=>new Promise<void>(resolve=>{
    const req=indexedDB.open('boardgamewithlu');req.onsuccess=()=>{const db=req.result,tx=db.transaction('settings','readwrite');
      tx.objectStore('settings').put({key:'spy-gemini-settings-v1',value:{apiKey:'legacy-test-key'}});
      tx.oncomplete=()=>{db.close();resolve();};};
  }));
  await page.reload();await page.getByLabel('Cách chọn từ').selectOption('gemini');
  await page.getByLabel('Mô tả chủ đề').fill('món ăn từ đậu');
  await expect.poll(async()=>(await settings(page)).some(row=>row.key==='spy-gemini-settings-v1')).toBe(false);
  await page.unroute('**/api/spy/words');await page.route('**/api/spy/words',route=>route.fulfill({status:429,json:{error:'Gemini đã hết quota.'}}));
  await page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'}).click();await expect(page.getByRole('alert')).toContainText('hết quota');
  await page.context().setOffline(true);await expect(page.getByRole('button',{name:'Tạo cặp từ bằng Gemini'})).toBeDisabled();await page.context().setOffline(false);
  await page.getByRole('button',{name:'Thư viện game',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/spy-theme/);
});

test('play now validates the setup and starts with the edited pair without saving it to the library',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?game=spy&mode=moderator');
  await page.getByLabel('Cách chọn từ').selectOption('custom');
  const play=page.getByRole('button',{name:'Chơi ngay',exact:true});
  await expect(play).toBeDisabled();
  await page.getByLabel('Số người chơi',{exact:true}).selectOption('4');
  for(const name of ['An','Bình','Chi','Dung']){
    await page.getByLabel('Tên người chơi',{exact:true}).fill(name);
    await page.getByRole('button',{name:'Thêm vào danh sách'}).click();
  }
  await page.getByLabel('Từ của Dân thường',{exact:true}).fill('Bánh tét');
  await page.getByLabel('Từ của Gián điệp',{exact:true}).fill('Bánh tét');
  await expect(play).toBeDisabled();
  await page.getByLabel('Từ của Gián điệp',{exact:true}).fill('Bánh chưng');
  await expect(play).toBeEnabled();
  await play.click();
  await expect(page.getByRole('button',{name:'Quay chia vai',exact:true})).toBeVisible();
  await expect(page.getByText('Đã lưu trên thiết bị',{exact:true})).toBeVisible();
  const saved=await settings(page);
  const session=saved.find(row=>row.key==='spy-moderator-v1')!.value as SpySession;
  expect(session.game?.setup).toMatchObject({wordMode:'custom',civilianWord:'Bánh tét',spyWord:'Bánh chưng'});
  expect(saved.find(row=>row.key==='spy-word-library-v1')).toBeUndefined();
});

for(const width of [390,1280])test(`word library scrolls continuously and searches the whole catalog at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/?game=spy&mode=moderator');
  await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Chọn cặp từ trong kho'});
  const scroll=dialog.getByRole('region',{name:'Danh sách cặp từ'});
  const rows=dialog.locator('tbody tr');
  await page.getByLabel('Chủ đề trong kho').selectOption('food');
  await expect(rows).toHaveCount(20);
  for(const count of [40,55]){
    await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await expect(rows).toHaveCount(count);
  }
  await expect(rows.first()).toContainText('Phở');
  await expect(dialog.getByRole('status')).toContainText('55/55');
  await expect(dialog.getByRole('button',{name:'Xem thêm cặp từ'})).toHaveCount(0);
  await page.getByLabel('Chủ đề trong kho').selectOption('social');
  await expect(rows).toHaveCount(20);
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBe(0);
  await dialog.getByLabel('Tìm từ').fill('Tình trong mơ');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Tình trên mạng');
  await dialog.getByLabel('Tìm từ').fill('không có cặp từ này xyz');
  await expect(rows).toHaveCount(0);
  await expect(dialog.getByText('Không có cặp phù hợp. Đổi bộ lọc hoặc thêm cặp mới.')).toBeVisible();
  await dialog.getByLabel('Tìm từ').fill('Tình trong mơ');
  await dialog.getByRole('button',{name:'Dùng cặp Tình trong mơ và Tình trên mạng',exact:true}).click();
  await expect(page.getByLabel('Từ của Dân thường',{exact:true})).toHaveValue('Tình trong mơ');
  await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho',exact:true}).click();
  await dialog.getByLabel('Tìm từ').fill('');
  await expect(rows).toHaveCount(20);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.getByLabel('Cách chọn từ').selectOption('library');await page.getByRole('button',{name:'Chọn từ trong kho',exact:true}).click();
  await expect(rows).toHaveCount(20);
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
