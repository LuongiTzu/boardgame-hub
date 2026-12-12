import { portraitUrl } from '../../shared/games/werewolf-portraits';
import { test, expect } from '@playwright/test';
import { allRoles, createModeratorGame, roleOrder, roleLabel, suggestRoles, type MRole, type ModeratorGame } from '../../shared/games/werewolf-moderator';

test('all roles reveal inside the chosen holder tile, including legacy assignment and reduced motion', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Chọn Ma Sói',exact:true}).click();
  await page.getByRole('button',{name:'Chọn chế độ quản trò',exact:true}).click();
  await expect(page.getByText('Đã sẵn sàng',{exact:true})).toBeVisible();
  const counts=Object.fromEntries(allRoles.map(role=>[role,1])) as Record<MRole,number>;
  const original=createModeratorGame(allRoles.map((_,i)=>`Người ${i+1}`),counts);
  const seed=async(game:ModeratorGame)=>{
    await page.evaluate(async game=>new Promise<void>((resolve,reject)=>{
      const request=indexedDB.open('boardgamewithlu');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('moderatorRuns','readwrite');
        tx.objectStore('moderatorRuns').put({id:'werewolf',game,undo:[]});
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>{db.close();reject(tx.error);};
      };
    }),game);
    await page.reload();
  };
  for(const role of roleOrder) {
    await seed({...original,slot:roleOrder.indexOf(role),firstNightCombined:true});
    const actors=page.locator('.mod-step-block').first();
    const holder=actors.getByRole('button',{name:'Người 1',exact:true});
    expect(await holder.locator('span').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(32);
    await holder.click();
    expect(await holder.locator('span').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(32);
    const effect=holder.locator(`[data-assignment-role="${role}"]`);
    await expect(effect).toBeVisible();
    await expect(holder).toHaveCSS('overflow','hidden');
    await expect(effect.locator('.identity-portrait')).toHaveAttribute('src',portraitUrl(role));
    await expect.poll(()=>effect.locator('img.identity-portrait').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
    await expect(actors.locator('.target-fx')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:roleLabel[role],exact:true})).toBeVisible();
    await expect.poll(()=>effect.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.playState==='running'))).toBe(false);
    if(['witch','cupid','seer'].includes(role))await holder.screenshot({path:`test-results/assignment-${role}.png`});
    await holder.click();
    await expect(actors.locator('.role-assignment-fx')).toHaveCount(0);
    await holder.focus();await page.keyboard.press('Space');
    await expect(effect).toBeVisible();
    // Choosing a different single holder replaces the role reveal, not the turn.
    await actors.getByRole('button',{name:'Người 2',exact:true}).click();
    await expect(effect).toHaveCount(0);
    await expect(actors.locator('.role-assignment-fx')).toHaveCount(1);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:320,height:720});
  await seed({...original,slot:roleOrder.indexOf('guard'),firstNightCombined:false});
  const holder=page.locator('.mod-targets').getByRole('button',{name:'Người 1',exact:true});
  await holder.click();
  const effect=holder.locator('[data-assignment-role="guard"]');
  await expect(effect).toBeVisible();
  await expect(effect.locator('canvas')).toHaveAttribute('data-playback','static');
  expect(await effect.evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Ghi vai & gọi tiếp',exact:true}).click();
  await expect(page.locator('[data-assignment-role="guard"]')).toHaveCount(0);
});

test('dead roles are called without opening an action', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Chọn Ma Sói',exact:true}).click();
  await page.getByRole('button',{name:'Chọn chế độ quản trò',exact:true}).click();
  await expect(page.getByText('Đã sẵn sàng',{exact:true})).toBeVisible();
  const game=createModeratorGame(Array.from({length:9},(_,i)=>`Người ${i+1}`),suggestRoles(9));
  const roles: MRole[]=['seer','wolf','wolf','guard','witch','villager','villager','villager','villager'];
  game.players.forEach((player,index)=>{player.role=roles[index];});
  game.players[0].alive=false;
  game.stage='night';game.day=2;game.slot=roleOrder.indexOf('seer');
  await page.evaluate(async game=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('boardgamewithlu');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('moderatorRuns','readwrite');
      tx.objectStore('moderatorRuns').put({id:'werewolf',game,undo:[]});
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>{db.close();reject(tx.error);};
    };
  }),game);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Tiên tri',exact:true})).toBeVisible();
  await expect(page.locator('.mod-turn-card')).toHaveClass(/mod-turn-dead/);
  await expect(page.getByText('ĐÃ CHẾT',{exact:true})).toBeVisible();
  await expect(page.getByText('Người 1 đã chết',{exact:true})).toBeVisible();
  await expect(page.getByText(/Không thể dùng kỹ năng/)).toBeVisible();
  await expect(page.locator('.mod-targets')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Xác nhận SOI'})).toHaveCount(0);
  await page.getByRole('button',{name:'Gọi vai tiếp theo'}).click();
  await expect(page.getByRole('heading',{name:'Đêm qua không ai chết'})).toBeVisible();
});
