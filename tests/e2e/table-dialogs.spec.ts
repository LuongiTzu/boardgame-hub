import { test, expect } from '@playwright/test';
import { configureTableDialogs } from '../interactive/dialogs';

test('manual table keeps confirmations pending and respects both Cancel and OK',async({page})=>{
  const control=configureTableDialogs(page,false);
  await page.setContent(`<button onclick="if(confirm('Chốt theo phiếu đã gửi?')) document.querySelector('output').textContent='Đã chốt'">Chốt</button><output>Chưa chốt</output>`);
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  for(const accept of [false,true]){
    const click=page.getByRole('button',{name:'Chốt',exact:true}).click();
    await expect.poll(control.isPending).toBe(true);
    // Simulate the human's native browser response without adding a dialog listener.
    await cdp.send('Page.handleJavaScriptDialog',{accept});
    await click;
    await expect.poll(control.isPending).toBe(false);
    await expect(page.locator('output')).toHaveText(accept?'Đã chốt':'Chưa chốt');
  }
  await cdp.detach();
});

test('automatic table still accepts confirmations',async({page})=>{
  configureTableDialogs(page,true);
  await page.setContent(`<button onclick="if(confirm('Tiếp tục?')) document.querySelector('output').textContent='Đã chốt'">Chốt</button><output>Chưa chốt</output>`);
  await page.getByRole('button',{name:'Chốt',exact:true}).click();
  await expect(page.locator('output')).toHaveText('Đã chốt');
});
