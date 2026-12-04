import type { Page } from '@playwright/test';

export function configureTableDialogs(page:Page,automatic:boolean){
  let pending=false;
  page.on('dialog',dialog=>{
    if(automatic){void dialog.accept();return;}
    // Registering a listener prevents Playwright's default auto-dismiss.
    // In headed manual mode, the human answers using the browser's native dialog.
    pending=true;
    console.log(`Chờ bạn xác nhận trên cửa sổ trình duyệt: ${dialog.message()}`);
  });
  page.on('dialogclosed',()=>{pending=false;});
  page.on('close',()=>{pending=false;});
  return {isPending:()=>pending};
}
