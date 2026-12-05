import { test, expect, devices, type Page, type BrowserContext } from '@playwright/test';
import { onlineTask, type OnlineView } from '../../shared/online';
import type { Session } from '../../src/lib/db';
import { allRoles, roleLabel, type MRole } from '../../shared/games/werewolf-moderator';
import { spyRoleLabel, type SpyCounts, type SpyRole } from '../../shared/games/spy-setup';
import { configureTableDialogs } from './dialogs';

const automaticWolfRoles:Partial<Record<MRole,number>>={wolf:3,guard:1,seer:1,hunter:1,witch:1,fool:1,halfWolf:1,villager:1};
const automaticSpyRoles:SpyCounts={spy:1,white:1,civilian:4};
const playerNames=['An','Bình','Chi','Dũng','Hà','Minh','Lan','Nam','Phúc','Vy'];

type Seat={page:Page;session:Session};
type Turn={seat:Seat;action:'host'|'card'|'clue'|'guess'|'choice';key:string};
const delay=Math.max(0,Number(process.env.TABLE_DELAY_MS??1200));
if(!Number.isFinite(delay))throw Error('TABLE_DELAY_MS phải là số mili giây.');

async function readSession(page:Page):Promise<Session>{
  return page.evaluate(()=>new Promise<Session>((resolve,reject)=>{
    const request=indexedDB.open('boardgamewithlu');request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('sessions');
      const query=tx.objectStore('sessions').getAll();query.onerror=()=>reject(query.error);
      query.onsuccess=()=>{db.close();query.result.length?resolve(query.result[0]):reject(Error('Chưa có phiên phòng.'));};};
  }));
}
async function view(host:Seat):Promise<OnlineView>{
  const response=await host.page.request.get(`/api/rooms/${host.session.code}`,{headers:{Authorization:`Bearer ${host.session.token}`}});
  expect(response.ok()).toBe(true);return (await response.json()).room;
}
function nextTurn(state:OnlineView,host:Seat,seats:Seat[]):Turn{
  let id=host.session.playerId,action:Turn['action']='host';
  if(!state.paused){
    if(state.phase==='deal'){
      const unseen=state.players.find(p=>!p.host&&!p.seen);if(unseen){id=unseen.id;action='card';}
    }else if(state.phase==='white-guess'&&state.speaker){id=state.speaker;action='guess';}
    else if(state.phase==='clues'&&state.speaker&&!state.clueNotes?.[state.round]?.[state.speaker]){id=state.speaker;action='clue';}
    else if(['night','vote'].includes(state.phase)){
      // Once every actor submits, return to the host to close eyes and call the named next role.
      const pending=seats.find(s=>!state.choices?.[s.session.playerId]&&onlineTask({phase:state.phase,players:state.players,wolf:state.hostWolf,spy:state.hostSpy},s.session.playerId));
      if(pending){id=pending.session.playerId;action='choice';}
    }
  }
  const seat=id===host.session.playerId?host:seats.find(s=>s.session.playerId===id);
  if(!seat)throw Error(`Không có cửa sổ cho người chơi ${id}`);
  return {seat,action,key:`${state.phaseId}:${id}:${action}:${state.paused}`};
}
function targets(state:OnlineView,ids:string[],count:number,actingRole?:MRole):string[]{
  // Deliberately use the host's knowledge for a short, repeatable demonstration.
  const rank=(id:string)=>{
    if(state.gameId==='spy'){
      const role=state.hostSpy?.players.find(p=>p.id===id)?.role;
      return role==='white'?0:role==='spy'?1:2;
    }
    const role=state.hostWolf?.players.find(p=>p.id===id)?.role;
    if(actingRole==='guard')return role==='seer'?0:1;
    return state.phase==='vote'||['seer','hunter','witch'].includes(actingRole??'')?(role==='wolf'?0:1):(role==='villager'?0:1);
  };
  return [...ids].sort((a,b)=>rank(a)-rank(b)).slice(0,count);
}
async function perform(turn:Turn,state:OnlineView){
  const page=turn.seat.page;
  const click=async(name:string|RegExp)=>{await page.getByRole('button',{name,exact:typeof name==='string'}).click();};
  const result=page.getByRole('button',{name:'Đã xem · Đóng',exact:true});
  if(await result.isVisible())await result.click();
  if(turn.action==='card'){
    await click('Mở thẻ bí mật');await page.waitForTimeout(delay);await click('Úp thẻ');
  }else if(turn.action==='clue'){
    await page.getByLabel('Ghi lại gợi ý',{exact:true}).fill(`Gợi ý thử của ${turn.seat.session.name}, vòng ${state.round}`);
    await click('Lưu gợi ý');
  }else if(turn.action==='guess'){
    await page.getByLabel('Đoán từ của Dân',{exact:true}).fill('Đáp án thử sai');await click('Chốt câu trả lời');
  }else if(turn.action==='choice'){
    const task=onlineTask({phase:state.phase,players:state.players,wolf:state.hostWolf,spy:state.hostSpy},turn.seat.session.playerId)!;
    const picker=page.locator('.online-action');
    await expect(picker).toHaveCount(1);
    const potion=task.kinds?.includes('save')?'save':task.kinds?.includes('poison')?'poison':undefined;
    if((task.kinds&&!potion)||(potion!=='save'&&task.targets.length<task.count)){await picker.getByRole('button',{name:'Bỏ lượt / Phiếu trắng',exact:true}).click();return;}
    if(potion)await picker.getByLabel('Chọn bình thuốc').selectOption(potion);
    if(potion!=='save')for(const id of targets(state,task.targets,task.count,task.effectRole))await picker.getByRole('button',{name:state.players.find(p=>p.id===id)!.name,exact:true}).click();
    await picker.getByRole('button',{name:'Xác nhận lựa chọn',exact:true}).click();
  }else if(state.paused)await click('Tiếp tục ván');
  else if(state.phase==='lobby'){
    if(state.gameId==='spy')await click('Quay cặp từ');
    await click('Chia vai & bắt đầu');
  }else if(state.phase==='deal')await click('Bắt đầu lượt chơi');
  else if(state.phase==='clues')await page.getByTestId('advance-phase').click();
  else if(state.phase==='vote'&&state.gameId==='spy'){
    const selected=targets(state,state.players.filter(p=>!p.host&&p.alive).map(p=>p.id),state.quota);
    const panel=page.locator('section').filter({has:page.getByRole('heading',{name:`Chọn ${state.quota} người để loại`,exact:true})});
    for(const id of selected){const name=state.players.find(p=>p.id===id)!.name;await panel.locator(':scope > .mod-targets button').filter({hasText:`${name} ·`}).click();}
    await click('Chốt người bị loại');
  }else await page.getByTestId('advance-phase').click();
}

for(const game of ['spy','werewolf'] as const)test(`${game}: bàn test nhiều người chơi`,async({browser,baseURL},info)=>{
  const automatic=info.project.name==='auto';if(automatic)test.setTimeout(300000);
  const playerCount=game==='werewolf'?10:6;
  const contexts:BrowserContext[]=[];
  const dialogs:ReturnType<typeof configureTableDialogs>[]=[];
  const open=async(name:string,code?:string):Promise<Page>=>{
    const context=await browser.newContext({...devices['Pixel 7'],baseURL});contexts.push(context);
    const page=await context.newPage();page.setDefaultTimeout(15000);
    dialogs.push(configureTableDialogs(page,automatic));
    await page.goto(`/?game=${game}&mode=multiplayer${code?`&room=${code}`:''}`);
    await page.evaluate(name=>{document.title=`${name} · Bàn test`;},name);
    return page;
  };
  const make=async(name:string,code?:string):Promise<Seat>=>{
    const page=await open(name,code);
    await page.getByLabel('Tên của bạn').fill(name);
    await page.getByRole('button',{name:code?'Vào phòng':/^Tạo phòng /,exact:!!code}).click();
    await expect(page.getByText('Đã kết nối',{exact:true})).toBeVisible();
    return {page,session:await readSession(page)};
  };
  try{
    const host=await make('Quản trò test'),seats:Seat[]=[];
    for(const name of playerNames.slice(0,playerCount))seats.push(await make(name,host.session.code));
    expect(seats.every(seat=>seat.session.code===host.session.code)).toBe(true);
    expect(new Set([host,...seats].map(seat=>seat.session.playerId)).size).toBe(playerCount+1);
    const lobby=await view(host);
    expect(lobby.me.host).toBe(true);
    expect(lobby.players.filter(p=>!p.host)).toHaveLength(playerCount);
    if(game==='werewolf'){
      await host.page.bringToFront();
      // Villagers are calculated by the host UI.
      for(const role of allRoles.filter(role=>role!=='villager')){
        await host.page.getByLabel(`Số ${roleLabel[role]}`,{exact:true}).fill(String(automaticWolfRoles[role]??0));
      }
      await expect(host.page.getByLabel('Số Dân làng',{exact:true})).toHaveValue('1');
      await expect(host.page.getByRole('button',{name:'Chia vai & bắt đầu',exact:true})).toBeEnabled();
    }
    if(automatic&&game==='spy'){
      await host.page.bringToFront();
      for(const role of Object.keys(automaticSpyRoles) as SpyRole[]){
        await host.page.locator('.online-counts').getByLabel(spyRoleLabel[role],{exact:true}).fill(String(automaticSpyRoles[role]));
      }
    }
    console.log(`Phòng ${host.session.code} · ${game} · 1 quản trò + ${playerCount} người chơi · ${automatic?'Tự động':'Tự thao tác; Ctrl+C để đóng bàn test'}`);
    let focused='',steps=0,previous:Seat|undefined;
    while(!host.page.isClosed()){
      // Native confirmations block page scripts; don't inspect or switch tabs until answered.
      if(!automatic&&dialogs.some(dialog=>dialog.isPending())){
        await new Promise(resolve=>setTimeout(resolve,400));continue;
      }
      // Keep a manual player's private information visible until they dismiss it.
      if(!automatic&&previous&&!previous.page.isClosed()&&(
        await previous.page.getByRole('button',{name:'Úp thẻ',exact:true}).isVisible()||
        await previous.page.getByRole('button',{name:'Đã xem · Đóng',exact:true}).isVisible())){
        await host.page.waitForTimeout(400);continue;
      }
      const state=await view(host);
      if(automatic&&game==='werewolf'&&state.hostWolf){
        for(const role of allRoles)expect(state.hostWolf.counts[role]).toBe(automaticWolfRoles[role]??0);
      }
      if(automatic&&game==='spy'&&state.hostSpy)expect(state.hostSpy.setup.counts).toEqual(automaticSpyRoles);
      const turn=nextTurn(state,host,seats);
      if(previous&&turn.key!==focused&&!previous.page.isClosed()){
        // The host's API snapshot can advance before the player's WebSocket/render.
        // Wait for their private result to render before bringing another window forward.
        const personal=await view(previous);
        const screen=previous.page.locator('.online-room');
        await expect(screen).toHaveAttribute('data-private-result-count',String(personal.messages.length));
        if(await screen.getAttribute('data-private-result-pending')==='true'){
          if(automatic){
            await previous.page.waitForTimeout(Math.max(delay,1200));
            await previous.page.getByRole('button',{name:'Đã xem · Đóng',exact:true}).click();
          }else{await host.page.waitForTimeout(400);continue;}
        }
      }
      if(turn.key!==focused){
        await turn.seat.page.bringToFront();
        console.log(`${state.phaseLabel} → ${turn.seat.session.name} (${turn.action})`);
        focused=turn.key;
        previous=turn.seat;
        const anchor=turn.action==='card'?turn.seat.page.getByRole('button',{name:'Mở thẻ bí mật'}):turn.seat.page.locator('.online-phase');
        await anchor.scrollIntoViewIfNeeded();
      }
      if(state.phase==='ended'){
        expect(state.recap).toBeTruthy();
        if(automatic){await host.page.waitForTimeout(delay);break;}
      }else if(automatic){
        if(++steps>200)throw Error('Ván chưa kết thúc sau 200 thao tác.');
        await turn.seat.page.waitForTimeout(delay);
        await perform(turn,state);
        await expect.poll(async()=>{const updated=await view(host);return updated.phaseId!==state.phaseId||updated.version!==state.version;}).toBe(true);
      }
      await host.page.waitForTimeout(400);
    }
  }finally{await Promise.all(contexts.map(context=>context.close()));}
});
