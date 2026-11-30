import { describe, expect, it } from 'vitest';
import { assignRole, beginVote, createModeratorGame, faction, firstNightStep, hang, nightAction, nextSlot, slotRole, suggestRoles, validateSetup, voteResult, winner, type MRole, type ModeratorGame } from '../../shared/games/werewolf-moderator';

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
    expect(g.players.find(p=>p.id===half.id)?.alive).toBe(true);
    expect(faction(g,half)).toBe('village');
    expect(faction(g,g.players.find(p=>p.id===half.id)!)).toBe('wolf');
  });
  it('does not convert a half-wolf when the guard blocks the bite',()=>{
    let g=assignAll(setup(9,{halfWolf:1}));const half=g.players.find(p=>p.role==='halfWolf')!;
    g=skipTo(g,'wolf');g=nextSlot(nightAction(g,{targets:[half.id]}));g=skipTo(g,'guard');
    g=nextSlot(nightAction(g,{targets:[half.id]}));while(g.stage==='night')g=nextSlot(g);
    expect(g.players.find(p=>p.id===half.id)?.converted).toBe(false);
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
  it('treats hanging as the moderator-confirmed result and fool as priority winner',()=>{
    let g=assignAll(setup(11));g.stage='day';g=beginVote(g);
    const fool=g.players.find(p=>p.role==='fool')!;
    const ended=hang(g,fool.id);expect(ended.winner).toBe('Thằng khờ');
    expect(hang(g,null).stage).toBe('night');
  });
  it('does not hang on tied leaders or a blank majority, but hangs on blank equality',()=>{
    let g=assignAll(setup(9));g.stage='day';g=beginVote(g);
    const [a,b]=g.players;
    expect(voteResult(g,{[a.id]:3,[b.id]:3},0)).toBeNull();
    expect(voteResult(g,{[a.id]:3,[b.id]:2},4)).toBeNull();
    expect(voteResult(g,{[a.id]:3,[b.id]:2},3)).toBe(a.id);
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
});
