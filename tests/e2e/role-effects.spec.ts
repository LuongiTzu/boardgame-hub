import { test, expect } from '@playwright/test';
import { assignRole, createModeratorGame, nextSlot, nightAction, roleOrder, slotRole, suggestRoles } from '../../shared/games/werewolf-moderator';

test('three wolves select a victim with an effect confined to that tile before confirmation', async ({ page }) => {
  await page.setViewportSize({ width:390,height:844 });
  await page.goto('/');
  await page.getByRole('button',{name:'Chọn Ma Sói',exact:true}).click();
  await page.getByRole('button',{name:'Chọn chế độ quản trò',exact:true}).click();
  await page.getByRole('button',{name:'Tiếp tục · Chọn vai'}).click();
  await page.getByRole('button',{name:'Thêm Sói thường',exact:true}).click();
  await page.getByRole('button',{name:'Tiếp tục · Nhập tên'}).click();
  for(const [i,name] of ['thang','ngan','toan','1đá','đá','2đa','33dsad','fdsf','fdfdsf'].entries())
    await page.locator('.mod-names input').nth(i).fill(name);
  await page.getByRole('button',{name:'Bắt đầu đêm 1'}).click();
  const actors=page.locator('.mod-step-block').nth(0);
  const targets=page.locator('.mod-step-block').nth(1);
  for(const name of ['toan','1đá','đá'])await actors.getByRole('button',{name,exact:true}).click();
  await expect(actors.locator('.selected')).toHaveCount(3);
  await expect(actors.locator('.target-fx')).toHaveCount(0);
  await expect(actors.locator('[data-assignment-role="wolf"]')).toHaveCount(3);
  await actors.getByRole('button',{name:'ngan',exact:true}).click();
  await expect(actors.locator('.role-assignment-fx')).toHaveCount(3);
  await expect(actors.getByRole('button',{name:'ngan',exact:true})).toHaveAttribute('aria-pressed','false');
  const wolfActor=actors.getByRole('button',{name:'toan',exact:true});
  await wolfActor.click();
  await expect(wolfActor.locator('.role-assignment-fx')).toHaveCount(0);
  await wolfActor.click();
  await expect(wolfActor.locator('.role-assignment-fx')).toHaveCount(1);
  await actors.screenshot({path:'test-results/assign-three-wolves-mobile.png'});
  const thang=targets.getByRole('button',{name:'thang',exact:true});
  const ngan=targets.getByRole('button',{name:'ngan',exact:true});
  await thang.click();
  await expect(thang.locator('.target-fx-wolf')).toBeVisible();
  const blood=thang.locator('[data-source-effect="BloodSplatter"]');
  await expect(blood).toBeVisible();
  await expect(blood.locator('.bg-red-600')).toHaveCount(12);
  await expect.poll(()=>blood.locator('.bg-red-600').evaluateAll(nodes=>nodes.some(el=>Number(getComputedStyle(el).opacity)>.1))).toBe(true);
  await targets.screenshot({path:'test-results/wolf-particles-mobile.png'});
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Sói thường',exact:true})).toBeVisible();
  await expect(thang).toHaveCSS('overflow','hidden');
  expect(await thang.evaluate(el=>{
    const a=el.getBoundingClientRect(), b=el.querySelector('.target-fx')!.getBoundingClientRect();
    return Math.abs(a.width-b.width)<=3 && Math.abs(a.height-b.height)<=3;
  })).toBe(true);
  await expect(thang.locator('.target-fx-art')).toHaveCSS('mask-image',/claw-slashes.svg/);
  await expect.poll(()=>thang.locator('.target-fx-art').evaluate(el=>getComputedStyle(el).clipPath)).toBe('inset(0px)');
  await expect.poll(()=>blood.locator('.bg-red-600').evaluateAll(nodes=>nodes.every(el=>Number(getComputedStyle(el).opacity)<.01))).toBe(true);
  await targets.screenshot({path:'test-results/wolf-tile-effect-mobile.png'});
  await ngan.click();
  await expect(thang.locator('.target-fx')).toHaveCount(0);
  await expect(ngan.locator('.target-fx')).toHaveCount(1);
  await ngan.click();
  await expect(targets.locator('.target-fx')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Xác nhận GIẾT',exact:true})).toBeDisabled();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:320,height:720});
  await thang.click();
  await expect(thang.locator('.nakama-tile-vfx')).toHaveCount(0);
  expect(await thang.locator('.target-fx').evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Xác nhận GIẾT',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Bảo vệ',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The next role gets its own effect, without replaying the bite on reload.
  await actors.getByRole('button',{name:'ngan',exact:true}).click();
  await thang.click();
  await expect(thang.locator('.target-fx-guard')).toBeVisible();
  const shield=thang.locator('[data-atlas="light_shield_01"]');
  await expect(shield).toHaveAttribute('data-loaded','true');
  await expect(shield).toHaveAttribute('data-playback','static');
  expect(await shield.evaluate((el:HTMLCanvasElement)=>el.getContext('2d')!.getImageData(0,0,el.width,el.height).data.some((value,index)=>index%4===3&&value>0))).toBe(true);
  await targets.screenshot({path:'test-results/texture-shield-mobile.png'});
  await expect(thang.locator('.target-fx-wolf')).toHaveCount(0);
  await page.getByRole('button',{name:'Xác nhận BẢO VỆ',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Phù thủy',exact:true})).toBeVisible();
  await actors.getByRole('button',{name:'fdsf',exact:true}).click();
  await expect(targets.getByRole('button',{name:'thang',exact:true}).locator('.target-fx-save')).toBeVisible();
  await page.getByRole('button',{name:/Bình độc/}).click();
  await expect(page.locator('.target-fx-save')).toHaveCount(0);
  await thang.click();
  await expect(thang.locator('.target-fx-poison')).toBeVisible();
  // Existing role badges must not take a second slot beside the effect and squeeze short names.
  await expect(ngan.locator('.role-mark')).toHaveCSS('position','absolute');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await thang.click();
  await thang.click();
  const poison=thang.locator('[data-texture="smoke"]');
  await expect(poison).toBeVisible();
  await expect(poison).toHaveClass(/texture-ready/);
  await expect(poison.locator('img').first()).toHaveAttribute('src',/smoke.webp/);
  await poison.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=650;}));
  await targets.screenshot({path:'test-results/poison-mist-mobile.png'});
  await poison.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.play()));
  await expect.poll(()=>poison.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.playState==='running'))).toBe(false);
  await expect(page.getByRole('heading',{name:'Phù thủy',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(thang.locator('.nakama-tile-vfx')).toHaveCount(0);
});

test('flare texture stays in the dead target tile and reveals only after confirmation', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Chọn Ma Sói',exact:true}).click();
  await page.getByRole('button',{name:'Chọn chế độ quản trò',exact:true}).click();
  await expect(page.getByText('Đã sẵn sàng',{exact:true})).toBeVisible();
  const counts=suggestRoles(9);counts.medium=1;counts.villager--;
  let game=createModeratorGame(Array.from({length:9},(_,i)=>`Người ${i+1}`),counts);
  game.firstNightCombined=false;
  while(game.stage==='assign') {
    const role=slotRole(game)!;
    game=nextSlot(assignRole(game,role,game.players.filter(p=>!p.role).slice(0,game.counts[role]).map(p=>p.id)));
  }
  const dead=game.players.find(p=>p.role==='villager')!;dead.alive=false;
  game.day=3;game.slot=roleOrder.indexOf('medium');game.effects=[];
  await page.evaluate(async game=>{
    await new Promise<void>((resolve,reject)=>{
      const request=indexedDB.open('boardgamewithlu');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('moderatorRuns','readwrite');
        tx.objectStore('moderatorRuns').put({id:'werewolf',game,undo:[]});
        tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};
      };
    });
  },game);
  await page.reload();
  const target=page.getByRole('button',{name:dead.name+' Đã chết',exact:true});
  await target.click();
  const soul=target.locator('[data-texture="spirit"]');
  await expect(soul).toBeVisible();
  await expect(soul).toHaveClass(/texture-ready/);
  await expect(soul.locator('img').first()).toHaveAttribute('src',/flare.webp/);
  await soul.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=500;}));
  await page.locator('.mod-targets').screenshot({path:'test-results/nakama-soul-mobile.png'});
  await soul.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.play()));
  await expect.poll(()=>soul.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.playState==='running'))).toBe(false);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button',{name:'Xác nhận GỌI HỒN',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Dân làng',exact:true})).toContainText(dead.name);
});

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
  // Existing saved games may contain the old full-screen automatic effect queue.
  game.effects!.unshift({id:'old-bite',kind:'bite',title:'BỊ SÓI CẮN',targets:[{id:town.id,name:town.name}]});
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
