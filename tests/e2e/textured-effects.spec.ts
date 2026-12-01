import { test, expect } from '@playwright/test';
import { assignRole, createModeratorGame, nextSlot, roleOrder, slotRole, suggestRoles, type MRole } from '../../shared/games/werewolf-moderator';

for (const [role, texture] of [['nightmare','fog'],['elderWolf','smoke'],['shaman','seal']] as const) {
  test(`${role} uses its texture inside the selected tile without committing a skill`, async ({ page, context }) => {
    await page.setViewportSize({width:390,height:844});
    await page.goto('/');
    await page.getByRole('button',{name:'Chọn Ma Sói',exact:true}).click();
    await page.getByRole('button',{name:'Chọn chế độ quản trò',exact:true}).click();
    await expect(page.getByText('Đã sẵn sàng',{exact:true})).toBeVisible();
    const counts=suggestRoles(9);counts[role as MRole]=1;counts.villager--;
    let game=createModeratorGame(Array.from({length:9},(_,i)=>`Người ${i+1}`),counts);
    game.firstNightCombined=false;
    while(game.stage==='assign'){
      const current=slotRole(game)!;
      game=nextSlot(assignRole(game,current,game.players.filter(p=>!p.role).slice(0,game.counts[current]).map(p=>p.id)));
    }
    game.day=2;game.slot=roleOrder.indexOf(role);game.effects=[];
    const [first,second]=game.players.filter(p=>p.role==='villager');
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
    const target=page.locator('.mod-targets').getByRole('button',{name:first.name,exact:true});
    await target.click();
    const effect=target.locator(`[data-texture="${texture}"]`);
    await expect(effect).toBeVisible();
    await expect(target).toHaveCSS('overflow','hidden');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if(texture==='seal') {
      const canvas=effect.locator('canvas');
      await expect(canvas).toHaveAttribute('data-loaded','true');
      await expect.poll(()=>canvas.getAttribute('data-frame')).not.toBe('0');
      await expect(canvas).toHaveAttribute('data-playback','complete');
      await expect(canvas).toHaveAttribute('data-frame','18');
      expect(await canvas.evaluate((el:HTMLCanvasElement)=>el.getContext('2d')!.getImageData(0,0,el.width,el.height).data.some((value,index)=>index%4===3&&value>0))).toBe(true);
    } else {
      await expect(effect).toHaveClass(/texture-ready/);
      expect(await effect.locator('img').first().evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(100);
      await effect.evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=750;}));
    }
    await page.locator('.mod-targets').screenshot({path:`test-results/texture-${texture}-mobile.png`});
    const other=page.locator('.mod-targets').getByRole('button',{name:second.name,exact:true});
    await other.click();
    await expect(effect).toHaveCount(0);
    await expect(other.locator(`[data-texture="${texture}"]`)).toBeVisible();
    await other.click();
    await expect(page.locator('.texture-effect')).toHaveCount(0);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:320,height:720});
    await target.focus();await page.keyboard.press('Space');
    await expect(effect).toBeVisible();
    if(texture==='seal')await expect(effect.locator('canvas')).toHaveAttribute('data-playback','static');
    expect(await effect.evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(texture==='seal') {
      await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
      // A first install controls the next navigation after the worker activates.
      await page.reload();
      await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
      await context.setOffline(true);
      try {
        await page.reload();
        await target.click();
        await expect(effect.locator('canvas')).toHaveAttribute('data-loaded','true');
        await expect(effect.locator('canvas')).toHaveAttribute('data-playback','static');
        const cachedImages=await page.evaluate(async()=>Promise.all([
          'textures/fog.webp','textures/smoke.webp','textures/flare.webp',
          'kanaworks/light_shield_01.webp','kanaworks/dark_aura_01.webp',
        ].map(async path=>{
          const response=await fetch(`/art/effects/${path}`);
          return response.ok && response.headers.get('content-type')==='image/webp' && (await response.blob()).size>1000;
        })));
        expect(cachedImages).toEqual([true,true,true,true,true]);
      } finally {await context.setOffline(false);}
    }
  });
}
