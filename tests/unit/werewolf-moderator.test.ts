import { describe, expect, it } from 'vitest';
import { activeSlot, assignRole, beginVote, createModeratorGame, faction, firstNightStep, hang, livingRoleActors, nightAction, nextSlot, roleOrder, slotRole, suggestRoles, validateSetup, voteResult, winner, type MRole, type ModeratorGame } from '../../shared/games/werewolf-moderator';

const names=(n:number)=>Array.from({length:n},(_,i)=>`Người ${i+1}`);
function setup(n=9,extra:Partial<Record<MRole,number>>={}){
  const c=suggestRoles(n);Object.assign(c,extra);c.villager=n-Object.values(c).reduce((a,b)=>a+b,0)+c.villager;
  return createModeratorGame(names(n),c);
}
function assignAll(g:ModeratorGame){
  g.firstNightCombined=false; // Existing saved runs retain their original two-pass first night.
  let index=0;
  while(g.stage==='assign'){
    const role=slotRole(g)!;const ids=g.players.slice(index,index+g.counts[role]).map(p=>p.id);
    index+=g.counts[role];g=nextSlot(assignRole(g,role,ids));
  }
  return g;
}
function skipTo(g:ModeratorGame,role:MRole){while(g.stage==='night'&&slotRole(g)!==role)g=nextSlot(g);return g;}
describe('Ma Sói một quản trò',()=>{
  it('keeps calling a dead role without allowing it to act',()=>{
    let g=assignAll(setup(9));
    g.day=2;
    const seer=g.players.find(p=>p.role==='seer')!;
    seer.alive=false;
    g=skipTo(g,'seer');
    expect(g.stage).toBe('night');
    expect(activeSlot(g,'seer')).toBe(true);
    expect(slotRole(g)).toBe('seer');
    expect(livingRoleActors(g,'seer')).toEqual([]);
    expect(()=>nightAction(g,{targets:[g.players[0].id]})).toThrow('không còn sống');
    expect(nextSlot(g).stage).toBe('day');
  });
  it('counts every non-wolf survivor and waits for witch potions or a living hunter',()=>{
    const g=assignAll(setup(9));
    g.players=['wolf','wolf','wolf','villager','villager','villager','fool'].map((role,i)=>({id:String(i),name:`P${i}`,role:role as MRole,alive:true,lives:1,converted:false}));
    expect(winner(g)).toBeUndefined();
    g.players[6].alive=false;expect(winner(g)).toBe('Phe Sói');
    g.players[3].role='witch';expect(winner(g)).toBeUndefined();
    g.used.save=true;expect(winner(g)).toBeUndefined();
    g.used.save=false;g.used.poison=true;expect(winner(g)).toBeUndefined();
    g.used.save=true;expect(winner(g)).toBe('Phe Sói');
    g.players[3].role='hunter';g.hunterTarget='0';expect(winner(g)).toBeUndefined();
    g.players[3].alive=false;expect(winner(g)).toBe('Phe Sói');
  });
  it('resolves hunter retaliation before declaring a winner',()=>{
    let g=assignAll(setup(9));g.day=2;
    g.players=[{id:'wolf',name:'Sói',role:'wolf',alive:true,lives:1,converted:false},{id:'hunter',name:'Thợ săn',role:'hunter',alive:true,lives:1,converted:false}];
    g.stage='night';g.slot=16;g.wolfTarget='hunter';g.hunterTarget='wolf';
    expect(winner(g)).toBeUndefined();
    g=nextSlot(g);
    expect(g.players.every(p=>!p.alive)).toBe(true);expect(g.winner).toBe('Phe Dân');
    expect(g.deathsLastNight.sort()).toEqual(['hunter','wolf']);
  });
  it('rejects hunter self-targeting in the combined first night and later nights', () => {
    let first = setup(9, { hunter: 1 });
    while (slotRole(first) !== 'hunter') {
      const role = slotRole(first)!;
      const holders = first.players.filter(p => !p.role).slice(0, first.counts[role]).map(p => p.id);
      first = firstNightStep(first, holders, role === 'wolf' ? { targets: [first.players.at(-1)!.id] } : undefined);
    }
    const holder = first.players.find(p => !p.role)!;
    expect(() => firstNightStep(first, [holder.id], { targets: [holder.id] })).toThrow('chính mình');
    expect(first.players.find(p => p.id === holder.id)?.role).toBeUndefined();

    let later = assignAll(setup(9, { hunter: 1 }));
    later.day = 2;
    later = skipTo(later, 'hunter');
    const hunter = later.players.find(p => p.role === 'hunter')!;
    expect(() => nightAction(later, { targets: [hunter.id] })).toThrow('chính mình');
  });
  it('still pulls another selected player when the hunter is killed at night', () => {
    let game = skipTo(assignAll(setup(9, { hunter: 1 })), 'hunter');
    const hunter = game.players.find(p => p.role === 'hunter')!;
    const target = game.players.find(p => p.role === 'villager')!;
    game.wolfTarget = hunter.id;
    game = nextSlot(nightAction(game, { targets: [target.id] }));
    while (game.stage === 'night') game = nextSlot(game);
    expect(game.players.find(p => p.id === hunter.id)?.alive).toBe(false);
    expect(game.players.find(p => p.id === target.id)?.alive).toBe(false);
    expect(game.deathsLastNight).toEqual([hunter.id, target.id]);
    expect(game.effects?.find(e => e.kind === 'drag')?.targets.map(p => p.id)).toEqual([hunter.id, target.id]);
  });
  it('suggests valid roles for every supported player count',()=>{
    for(let n=4;n<=20;n++)expect(validateSetup(names(n),suggestRoles(n))).toEqual([]);
  });
  it('records physical-card roles on the first night and fills the rest as villagers',()=>{
    const g=assignAll(setup());expect(g.stage).toBe('night');expect(g.players.every(p=>p.role)).toBe(true);
    expect(g.players.filter(p=>p.role==='villager')).toHaveLength(g.counts.villager);
  });
  it('records roles and resolves actions in one pass on a new first night',()=>{
    let g=setup(4);const [wolf,seer,victim]=g.players;
    expect(g.firstNightCombined).toBe(true);
    expect(slotRole(g)).toBe('wolf');
    g=firstNightStep(g,[wolf.id],{targets:[victim.id]});
    expect(slotRole(g)).toBe('seer');
    expect(g.players.find(p=>p.id===victim.id)?.alive).toBe(true);
    g=firstNightStep(g,[seer.id],{targets:[wolf.id]});
    expect(g.stage).toBe('day');
    expect(g.players.find(p=>p.id===victim.id)?.alive).toBe(false);
    expect(g.discoveries.some(text=>text.includes('Sói'))).toBe(true);
    expect(g.players.filter(p=>p.role==='villager')).toHaveLength(2);
  });
  it('defers first-night poison until all physical roles have been recorded',()=>{
    let g=setup(9);let assigned=0;
    while(g.stage==='assign'){
      const role=slotRole(g)!;const holders=g.players.slice(assigned,assigned+g.counts[role]).map(p=>p.id);
      assigned+=g.counts[role];
      if(role==='wolf')g=firstNightStep(g,holders,{targets:[g.players[5].id]});
      else if(role==='witch'){
        g=firstNightStep(g,holders,{kind:'poison',targets:[g.players[6].id]});
        expect(g.players[6].alive).toBe(true);
      }else g=firstNightStep(g,holders);
    }
    expect(g.stage).toBe('day');
    expect(g.players[5].alive).toBe(false);
    expect(g.players[6].alive).toBe(false);
    expect(g.used.poison).toBe(true);
  });
  it('changes half-wolf on the first bite without a night death',()=>{
    let g=assignAll(setup(9,{halfWolf:1}));const half=g.players.find(p=>p.role==='halfWolf')!;
    g=skipTo(g,'wolf');g=nextSlot(nightAction(g,{targets:[half.id]}));
    while(g.stage==='night')g=nextSlot(g);
    expect(g.players.find(p=>p.id===half.id)?.converted).toBe(true);
    expect(g.effects?.filter(e=>e.kind==='convert')).toHaveLength(1);
    expect(g.effects?.some(e=>e.kind==='death'&&e.targets.some(p=>p.id===half.id))).toBe(false);
    expect(g.players.find(p=>p.id===half.id)?.alive).toBe(true);
    expect(faction(g,half)).toBe('village');
    expect(faction(g,g.players.find(p=>p.id===half.id)!)).toBe('wolf');
  });
  it('converts a guarded half-wolf without killing them',()=>{
    let g=assignAll(setup(9,{halfWolf:1}));const half=g.players.find(p=>p.role==='halfWolf')!;
    g=skipTo(g,'wolf');g=nextSlot(nightAction(g,{targets:[half.id]}));g=skipTo(g,'guard');
    g=nextSlot(nightAction(g,{targets:[half.id]}));while(g.stage==='night')g=nextSlot(g);
    expect(g.players.find(p=>p.id===half.id)?.converted).toBe(true);
    expect(g.players.find(p=>p.id===half.id)?.alive).toBe(true);
    expect(g.deathsLastNight).not.toContain(half.id);
    expect(g.effects?.some(e=>e.kind==='convert')).toBe(true);
    expect(g.effects?.find(e=>e.kind==='shield')?.targets[0].id).toBe(half.id);
  });
  it('converts a half-wolf even when the witch saves the bite',()=>{
    let g=assignAll(setup(9,{halfWolf:1}));const half=g.players.find(p=>p.role==='halfWolf')!;
    g=skipTo(g,'wolf');g=nextSlot(nightAction(g,{targets:[half.id]}));g=skipTo(g,'witch');
    g=nextSlot(nightAction(g,{kind:'save'}));
    expect(g.players.find(p=>p.id===half.id)?.converted).toBe(false);
    while(g.stage==='night')g=nextSlot(g);
    expect(g.players.find(p=>p.id===half.id)?.converted).toBe(true);
    expect(g.players.find(p=>p.id===half.id)?.alive).toBe(true);
    expect(g.deathsLastNight).not.toContain(half.id);
  });
  it('converts a saved half-wolf on the combined first night after roles are recorded',()=>{
    let g=setup(9,{halfWolf:1});
    const halfIndex=roleOrder.slice(0,roleOrder.indexOf('halfWolf')).reduce((total,role)=>total+g.counts[role],0);
    const half=g.players[halfIndex];
    let assigned=0;
    while(g.stage==='assign'){
      const role=slotRole(g)!;
      const holders=g.players.slice(assigned,assigned+g.counts[role]).map(p=>p.id);
      assigned+=g.counts[role];
      g=firstNightStep(g,holders,role==='wolf'?{targets:[half.id]}:role==='witch'?{kind:'save'}:undefined);
    }
    expect(g.players.find(p=>p.id===half.id)).toMatchObject({role:'halfWolf',alive:true,converted:true});
    expect(g.deathsLastNight).not.toContain(half.id);
  });
  it('applies curse to detection and distinguishes third party from village',()=>{
    let g=assignAll(setup(11,{arsonist:1}));const town=g.players.find(p=>p.role==='villager')!;
    g.cursed=town.id;expect(faction(g,town,true)).toBe('wolf');expect(faction(g,town)).toBe('village');
    expect(faction(g,g.players.find(p=>p.role==='arsonist')!)).toBe('third');
  });
  it('honors witch one-use limits and only one potion per night',()=>{
    let g=assignAll(setup());g=skipTo(g,'wolf');const victim=g.players.find(p=>p.role==='villager')!;
    g=nextSlot(nightAction(g,{targets:[victim.id]}));g=skipTo(g,'witch');
    g=nightAction(g,{kind:'save'});expect(g.wolfTarget).toBeUndefined();expect(g.used.save).toBe(true);
    expect(()=>nightAction(g,{kind:'save'})).toThrow('Không thể dùng');
  });
  it('consumes the rescue potion even without a bite and creates no phantom victim',()=>{
    const game=skipTo(assignAll(setup()),'witch');
    expect(game.wolfTarget).toBeUndefined();
    const used=nightAction(game,{kind:'save'});
    expect(used.used.save).toBe(true);
    expect(used.effects?.at(-1)?.targets).toEqual([]);
    expect(used.effects?.at(-1)?.title).toBe('ĐÃ DÙNG BÌNH CỨU');
    expect(()=>nightAction(used,{kind:'save'})).toThrow('Không thể dùng bình cứu');
    expect(game.used.save).toBe(false);
  });
  it('treats hanging as the moderator-confirmed result and fool as priority winner',()=>{
    let g=assignAll(setup(11));g.stage='day';g=beginVote(g);
    const fool=g.players.find(p=>p.role==='fool')!;
    const ended=hang(g,fool.id);expect(ended.winner).toBe('Thằng khờ');
    expect(hang(g,null).stage).toBe('night');
  });
  it('does not hang on tied leaders or when blank votes match or exceed the leader',()=>{
    let g=assignAll(setup(9));g.stage='day';g=beginVote(g);
    const [a,b]=g.players;
    expect(voteResult(g,{[a.id]:3,[b.id]:3},0)).toBeNull();
    expect(voteResult(g,{[a.id]:3,[b.id]:2},4)).toBeNull();
    expect(voteResult(g,{[a.id]:3,[b.id]:2},3)).toBeNull();
    expect(voteResult(g,{[a.id]:3,[b.id]:2},2)).toBe(a.id);
    expect(()=>voteResult(g,{[a.id]:9},1)).toThrow('Số phiếu');
  });
  it('allows a daytime vote against the shaman protected player',()=>{
    let g=assignAll(setup(9,{shaman:1}));g.stage='day';g=beginVote(g);
    g.shamanTarget=g.players.find(p=>p.role==='villager')!.id;
    expect(hang(g,g.shamanTarget).players.find(p=>p.id===g.shamanTarget)?.alive).toBe(false);
  });
  it('requires exactly the configured names and one unique actor per special role',()=>{
    const c=suggestRoles(9);c.seer=2;c.villager--;expect(validateSetup(names(9),c)).toContain('Số lượng mỗi vai không hợp lệ.');
    expect(()=>createModeratorGame(names(9).fill('Trùng'),suggestRoles(9))).toThrow('Tên người chơi');
  });
  it('keeps third-party winner before wolf parity',()=>{
    const g=assignAll(setup(11));const fool=g.players.find(p=>p.role==='fool')!;
    for(const p of g.players)if(p.role==='villager')p.alive=false;
    fool.alive=false;expect(winner(g,fool.id)).toBe('Thằng khờ');
  });
  it('persists a cursed seer verdict before dawn and records no actual wolf role',()=>{
    let g=skipTo(assignAll(setup()),'seer');
    const target=g.players.find(p=>p.role==='villager')!;
    g.effects=[];g.cursed=target.id;g.wolfTarget=target.id;
    g=nextSlot(nightAction(g,{targets:[target.id]}));
    const restored=JSON.parse(JSON.stringify(g)) as ModeratorGame;
    expect(restored.effects?.[0]).toMatchObject({kind:'seer',title:'Đây là Sói',hold:true,targets:[{id:target.id,name:target.name}]});
    expect(restored.effects?.[0].revealedRole).toBeUndefined();
    expect(restored.effects?.[1].kind).toBe('death');
    expect(restored.deathsLastNight).toContain(target.id);
  });
  it('reveals detective comparison and only the selected dead player role',()=>{
    let g=assignAll(setup(13,{graveWolf:1,medium:1}));g.day=2;
    g=skipTo(g,'detective');g.effects=[];
    const wolf=g.players.find(p=>p.role==='wolf')!;
    const town=g.players.find(p=>p.role==='villager')!;
    const compared=nightAction(g,{targets:[wolf.id,town.id]});
    expect(compared.effects?.[0]).toMatchObject({kind:'compare',title:'KHÁC PHE',hold:true});
    town.alive=false;g.deathsLastNight=[town.id];
    g.slot=5; // Grave Wolf.
    const grave=nightAction(g,{targets:[town.id]});
    expect(grave.effects?.[0]).toMatchObject({kind:'reveal',revealedRole:'villager',hold:true,targets:[{id:town.id,name:town.name}]});
    g.day=3;g.slot=16;
    expect(nightAction(g,{targets:[town.id]}).effects?.[0]).toMatchObject({kind:'reveal',role:'medium',hold:true});
  });
  it('orders poison before hunter and lover deaths and tracks bounty progress',()=>{
    let g=skipTo(assignAll(setup(13,{hunter:1,cupid:1,bounty:1})),'witch');
    const hunter=g.players.find(p=>p.role==='hunter')!;
    const villagers=g.players.filter(p=>p.role==='villager');
    const [dragged,lover]=villagers;
    g.effects=[];g.hunterTarget=dragged.id;g.lovers=[dragged.id,lover.id];g.bountyTargets=[hunter.id,lover.id];
    g=nightAction(g,{kind:'poison',targets:[hunter.id]});
    expect(g.effects?.map(e=>e.kind)).toEqual(['poison','death','bountyProgress','drag','heartbreak','bountyProgress']);
    expect(g.effects?.at(-1)?.detail).toBe('2/2 mục tiêu');
    expect(g.deathsThisNight).toEqual([hunter.id,dragged.id,lover.id]);
  });
  it('shows life loss instead of death and never turns a saved bite into damage',()=>{
    let g=skipTo(assignAll(setup(11,{elder:1})),'witch');
    const elder=g.players.find(p=>p.role==='elder')!;
    g.effects=[];g.wolfTarget=elder.id;
    let saved=nextSlot(nightAction(g,{kind:'save'}));
    while(saved.stage==='night')saved=nextSlot(saved);
    expect(saved.effects?.map(e=>e.kind)).toEqual(['save']);
    expect(saved.players.find(p=>p.id===elder.id)?.lives).toBe(2);
    while(g.stage==='night')g=nextSlot(g);
    expect(g.effects?.map(e=>e.kind)).toEqual(['life']);
    expect(g.deathsLastNight).toEqual([]);
  });
  it('shows Fool victory only when hanged, and oil without a kill',()=>{
    let g=assignAll(setup(11,{arsonist:1}));g.effects=[];
    const fool=g.players.find(p=>p.role==='fool')!;
    g.stage='vote';
    expect(hang(g,fool.id).effects?.at(-1)).toMatchObject({kind:'win',role:'fool',hold:true});
    g.stage='night';g=skipTo(g,'arsonist');
    const oiled=nightAction(g,{targets:[fool.id]});
    expect(oiled.effects?.map(e=>e.kind)).toEqual(['oil']);
    expect(oiled.players.find(p=>p.id===fool.id)?.alive).toBe(true);
  });
});
