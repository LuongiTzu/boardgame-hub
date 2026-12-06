export const roleOrder = ['cupid','bounty','shaman','nightmare','elderWolf','graveWolf','wolf','elder','guard','hunter','witch','fool','halfWolf','arsonist','seer','detective','medium'] as const;
export type MRole = typeof roleOrder[number] | 'villager';
export const roleLabel: Record<MRole,string> = {cupid:'Cupid',bounty:'Thợ săn tiền thưởng',shaman:'Thầy pháp',nightmare:'Sói ác mộng',elderWolf:'Sói cụ',graveWolf:'Sói huyệt',wolf:'Sói thường',guard:'Bảo vệ',hunter:'Thợ săn',witch:'Phù thủy',fool:'Thằng khờ',halfWolf:'Bán sói',arsonist:'Kẻ tẩm dầu',seer:'Tiên tri',detective:'Thám tử',medium:'Kẻ gọi hồn',villager:'Dân làng',elder:'Già làng'};
export const allRoles: MRole[] = [...roleOrder,'villager'];
export const wolfRoles: MRole[] = ['wolf','elderWolf','nightmare','graveWolf'];
export const thirdRoles: MRole[] = ['fool','bounty','arsonist','cupid'];
export type MPlayer = {id:string;name:string;role?:MRole;alive:boolean;lives:number;converted:boolean};
export type MStage = 'assign'|'night'|'day'|'vote'|'ended';
export type EffectKind = 'assign'|'bite'|'curse'|'block'|'reveal'|'protect'|'shield'|'aim'|'drag'|'save'|'poison'|'seer'|'convert'|'life'|'seal'|'compare'|'mark'|'bountyProgress'|'oil'|'pair'|'heartbreak'|'death'|'hang'|'win'|'immune';
export type ModeratorEffect = {
  id: string; kind: EffectKind; title: string;
  targets: { id: string; name: string }[];
  role?: MRole; revealedRole?: MRole; detail?: string; hold?: boolean;
};
export type ModeratorGame = {
  effects?: ModeratorEffect[];
  seerReveal?: { name: string; wolf: boolean };
  id:string; stage:MStage; day:number; slot:number; players:MPlayer[]; counts:Record<MRole,number>; firstNightCombined?:boolean;
  actions:Record<string,unknown>; used:{nightmare:number;grave:boolean;save:boolean;poison:boolean};
  guarded?:string; previousGuard?:string; hunterTarget?:string; lovers?:[string,string]; bountyTargets:string[];
  oiled:string[]; blocked?:string; shamanTarget?:string; cursed?:string; wolfTarget?:string; savedBiteTarget?:string;
  deathsLastNight:string[]; deathsThisNight:string[]; discoveries:string[]; winner?:string;
  timer:{duration:number;deadline?:number;remaining:number;rang:boolean}; log:string[]; updatedAt:number;
};
const emptyCounts=()=>Object.fromEntries(allRoles.map(r=>[r,0])) as Record<MRole,number>;
export function suggestRoles(n:number):Record<MRole,number>{
  const c=emptyCounts(); const wolves=n<=6?1:n<=10?2:n<=14?3:4;
  c.wolf=wolves; c.seer=1; if(n>=6)c.guard=1;if(n>=7)c.witch=1;
  if(n>=11){c.wolf--;c.elderWolf=1;c.hunter=1;c.fool=1;}
  if(n>=13){c.detective=1;}
  c.villager=n-Object.values(c).reduce((a,b)=>a+b,0);return c;
}
export function validateSetup(names:string[],counts:Record<MRole,number>):string[]{
  const errors:string[]=[];
  if(names.length<4||names.length>20)errors.push('Cần 4–20 người chơi.');
  if(new Set(names.map(x=>x.trim().toLocaleLowerCase('vi'))).size!==names.length||names.some(x=>!x.trim()))errors.push('Tên người chơi phải khác nhau và không để trống.');
  if(allRoles.some(r=>!Number.isInteger(counts[r])||counts[r]<0||(!['wolf','villager'].includes(r)&&counts[r]>1)))errors.push('Số lượng mỗi vai không hợp lệ.');
  if(Object.values(counts).reduce((a,b)=>a+b,0)!==names.length)errors.push('Tổng số vai phải bằng số người chơi.');
  const wolves=wolfRoles.reduce((n,r)=>n+counts[r],0);
  if(counts.wolf<1||wolves>=names.length/2)errors.push('Cần ít nhất một Sói thường và tổng số Sói phải ít hơn nửa số người chơi.');
  return errors;
}
export function balanceWarnings(n:number,c:Record<MRole,number>):string[]{
  const out:string[]=[];const wolves=wolfRoles.reduce((x,r)=>x+c[r],0),third=thirdRoles.reduce((x,r)=>x+c[r],0);
  if(wolves>Math.ceil(n/4))out.push('Số Sói cao, ván có thể kết thúc rất nhanh.');
  if(third>Math.max(1,Math.floor(n/6)))out.push('Nhiều vai phe thứ ba có thể làm ván khó cân bằng.');
  if(c.villager===0)out.push('Không có Dân làng thường; nhiều kỹ năng có thể khiến đêm phức tạp.');
  return out;
}
export function createModeratorGame(names:string[],counts:Record<MRole,number>,now=Date.now()):ModeratorGame{
  const errors=validateSetup(names,counts);if(errors.length)throw Error(errors.join(' '));
  return {id:crypto.randomUUID(),stage:'assign',day:1,slot:Math.max(0,roleOrder.findIndex(r=>counts[r]>0)),players:names.map(name=>({id:crypto.randomUUID(),name:name.trim(),alive:true,lives:1,converted:false})),counts:{...counts},firstNightCombined:true,actions:{},used:{nightmare:0,grave:false,save:false,poison:false},bountyTargets:[],oiled:[],deathsLastNight:[],deathsThisNight:[],discoveries:[],timer:{duration:180,remaining:180000,rang:false},log:['Đêm 1: gọi vai, ghi người giữ vai và dùng kỹ năng trong cùng lượt.'],updatedAt:now};
}
export function faction(g:ModeratorGame,p:MPlayer,seen=false):'wolf'|'village'|'third'{
  if(seen&&g.cursed===p.id)return 'wolf';
  if(wolfRoles.includes(p.role!))return 'wolf';
  if(p.role==='halfWolf'&&p.converted)return 'wolf';
  if(thirdRoles.includes(p.role!)&&!(p.role==='cupid'&&g.lovers?.every(id=>!g.players.find(q=>q.id===id)?.alive)))return 'third';
  return 'village';
}
export function slotRole(g:ModeratorGame):MRole|undefined{return roleOrder[g.slot];}
export function activeSlot(g:ModeratorGame,r:MRole):boolean{
  if(g.day===1)return g.counts[r]>0;
  if(r==='cupid'||r==='bounty'||r==='fool'||r==='elder'||r==='halfWolf')return false;
  if(!g.counts[r])return false;
  if(r==='shaman'||r==='detective')return g.day%2===0;
  if(r==='nightmare')return g.day>=2&&g.used.nightmare<2;
  if(r==='medium')return g.day===3;
  if(r==='graveWolf')return !g.used.grave&&g.deathsLastNight.length>0;
  if(r==='witch')return !g.used.save||!g.used.poison;
  return true;
}
export function livingRoleActors(g:ModeratorGame,r:MRole):MPlayer[]{
  return g.players.filter(p=>p.alive&&(p.role===r||(r==='wolf'&&faction(g,p)==='wolf')));
}
function advance(g:ModeratorGame){while(g.slot<roleOrder.length&&!activeSlot(g,roleOrder[g.slot]))g.slot++;if(g.slot>=roleOrder.length){g.slot=0;resolveNight(g);}}
function player(g:ModeratorGame,id:string){const p=g.players.find(x=>x.id===id);if(!p)throw Error('Không tìm thấy người chơi.');return p;}
function effect(g: ModeratorGame, kind: EffectKind, ids: string[], title: string, options: Partial<Pick<ModeratorEffect, 'role'|'revealedRole'|'detail'|'hold'>> = {}) {
  (g.effects ??= []).push({ id: crypto.randomUUID(), kind, title, targets: ids.map(id => ({ id, name: player(g, id).name })), ...options });
}
function victoryEffect(g: ModeratorGame) {
  if (!g.winner) return;
  const role = allRoles.find(r => roleLabel[r] === g.winner);
  effect(g, 'win', [], `${g.winner} chiến thắng`, { role, hold: true });
}
function eligible(g:ModeratorGame,id:string,allowDead=false){const p=player(g,id);if(!allowDead&&!p.alive)throw Error('Người chơi đã chết.');if(!allowDead&&g.shamanTarget===id)throw Error('Người này được Thầy pháp bảo vệ trong đêm.');return p;}
function convertHalfWolf(g:ModeratorGame,id:string){const p=player(g,id);if(!p.alive||p.role!=='halfWolf'||p.converted)return;p.converted=true;g.log.push(`${p.name} đã chuyển sang phe Sói.`);effect(g,'convert',[id],'ĐÃ HÓA SÓI',{role:'halfWolf'});}
function kill(g:ModeratorGame,id:string,source:'wolf'|'other'|'vote',visited=new Set<string>(), cause?: { kind: 'drag'|'heartbreak'; from: string }){
  if(visited.has(id))return;visited.add(id);const p=player(g,id);if(!p.alive)return;
  if(g.stage==='night'&&source!=='vote'&&g.shamanTarget===id)return;
  if(source==='wolf'&&p.role==='halfWolf'&&!p.converted){
    if(g.guarded===id)effect(g,'shield',[id],'CHẶN ĐƯỢC SÓI CẮN');
    convertHalfWolf(g,id);return;
  }
  if(source==='wolf'&&(p.role==='arsonist'||p.role==='bounty'||g.guarded===id||g.shamanTarget===id)){
    effect(g, g.guarded===id?'shield':'immune', [id], g.guarded===id?'CHẶN ĐƯỢC SÓI CẮN':'KHÔNG BỊ SÓI GIẾT');return;
  }
  if(p.lives>1){p.lives--;g.log.push(`${p.name} mất một mạng.`);effect(g,'life',[id],`CÒN ${p.lives} MẠNG`,{role:'elder'});return;}
  p.alive=false;if(g.stage==='night'&&source!=='vote')g.deathsThisNight.push(id);g.log.push(`${p.name} đã chết.`);
  effect(g, cause?.kind ?? (source==='vote'?'hang':'death'), cause?[cause.from,id]:[id], cause?.kind==='drag'?'BỊ KÉO THEO':cause?.kind==='heartbreak'?'CHẾT THEO NGƯỜI YÊU':source==='vote'?'BỊ TREO CỔ':'ĐÃ CHẾT');
  if(g.bountyTargets.includes(id))effect(g,'bountyProgress',[id],'MỤC TIÊU ĐÃ CHẾT',{detail:`${g.bountyTargets.filter(target=>!player(g,target).alive).length}/${g.bountyTargets.length} mục tiêu`});
  if(p.role==='arsonist')g.log.push('Kẻ tẩm dầu đã chết — quản trò cần báo công khai.');
  if(source!=='vote'&&p.role==='hunter'&&g.hunterTarget)kill(g,g.hunterTarget,'other',visited,{kind:'drag',from:id});
  if(g.lovers?.includes(id))kill(g,g.lovers.find(x=>x!==id)!,'other',visited,{kind:'heartbreak',from:id});
}
export function canOpposeWolfParity(g:ModeratorGame):boolean {
  return g.players.some(p=>p.alive&&faction(g,p)!=='wolf'&&(
    (p.role==='witch'&&(!g.used.save||!g.used.poison))||p.role==='hunter'
  ));
}
export function winner(g:ModeratorGame,lynched?:string):string|undefined{
  if(lynched&&player(g,lynched).role==='fool')return 'Thằng khờ';
  const arsonist=g.players.find(p=>p.role==='arsonist'&&p.alive);
  if(arsonist&&g.players.filter(p=>p.alive&&p.id!==arsonist.id).every(p=>g.oiled.includes(p.id)))return 'Kẻ tẩm dầu';
  const bounty=g.players.find(p=>p.role==='bounty'&&p.alive);
  if(bounty&&g.bountyTargets.length>0&&g.bountyTargets.every(id=>!player(g,id).alive))return 'Thợ săn tiền thưởng';
  if(g.lovers&&g.players.filter(p=>p.alive).length===2&&g.lovers.every(id=>player(g,id).alive))return 'Cupid';
  const alive=g.players.filter(p=>p.alive),wolves=alive.filter(p=>faction(g,p)==='wolf').length,others=alive.length-wolves;
  if(wolves===0)return 'Phe Dân';
  if(wolves>=others&&!canOpposeWolfParity(g))return 'Phe Sói';return undefined;
}
function resolveNight(g:ModeratorGame){
  const firstNightPoison=g.actions.firstNightPoison;
  if(typeof firstNightPoison==='string'){kill(g,firstNightPoison,'other');delete g.actions.firstNightPoison;}
  if(g.savedBiteTarget){
    const saved=player(g,g.savedBiteTarget);
    if(saved.role==='halfWolf'&&saved.alive&&g.shamanTarget!==saved.id)convertHalfWolf(g,saved.id);
    delete g.savedBiteTarget;
  }
  if(g.wolfTarget)kill(g,g.wolfTarget,'wolf');
  g.deathsLastNight=[...g.deathsThisNight];g.deathsThisNight=[];
  g.log.push(`Sáng ngày ${g.day}: ${g.deathsLastNight.length?g.deathsLastNight.map(id=>player(g,id).name).join(', ')+' đã chết.':'Không ai chết.'}`);
  g.log.push(`Còn sống sau đêm ${g.day}: ${g.players.filter(p=>p.alive).map(p=>p.name).join(', ')}.`);
  const w=winner(g);if(w){g.winner=w;g.stage='ended';victoryEffect(g);}else {g.stage='day';g.timer={duration:180,remaining:180000,rang:false};}
}
export function assignRole(g:ModeratorGame,role:MRole,ids:string[]):ModeratorGame{
  if(g.stage!=='assign'||slotRole(g)!==role)throw Error('Chưa đến lượt gắn vai này.');
  if(ids.length!==g.counts[role]||new Set(ids).size!==ids.length)throw Error(`Cần chọn đúng ${g.counts[role]} người cho ${roleLabel[role]}.`);
  const n=structuredClone(g);for(const id of ids){const p=player(n,id);if(p.role&&p.role!==role)throw Error(`${p.name} đã có vai khác.`);p.role=role;if(role==='elder')p.lives=2;}
  effect(n,'assign',ids,roleLabel[role],{role});
  n.updatedAt=Date.now();return n;
}
export function nextSlot(g:ModeratorGame):ModeratorGame{
  if(!['assign','night'].includes(g.stage))throw Error('Không ở lượt ban đêm.');
  const n=structuredClone(g),role=slotRole(n)!;
  if(n.stage==='assign'&&n.players.filter(p=>p.role===role).length!==n.counts[role])throw Error(`Chưa nhập đủ người giữ vai ${roleLabel[role]}.`);
  n.slot++;if(n.stage==='assign')while(n.slot<roleOrder.length&&n.counts[roleOrder[n.slot]]===0)n.slot++;
  if(n.slot===roleOrder.length&&n.stage==='assign'){
    const remaining=n.players.filter(p=>!p.role);if(remaining.length!==n.counts.villager)throw Error('Số người chưa gắn vai không khớp cấu hình.');
    for(const p of remaining)p.role='villager';
    if(remaining.length)effect(n,'assign',remaining.map(p=>p.id),'DÂN LÀNG',{role:'villager'});
    if(n.firstNightCombined){n.stage='night';resolveNight(n);}else{n.stage='night';n.slot=0;advance(n);}
  }else if(n.stage==='night')advance(n);
  n.updatedAt=Date.now();return n;
}
export function nightAction(g:ModeratorGame,input:{targets?:string[];kind?:string}):ModeratorGame{
  if(g.stage!=='night')throw Error('Chưa đến lượt hành động.');
  const n=structuredClone(g),role=slotRole(n)!;
  const effectStart=n.effects?.length??0;
  const actor=livingRoleActors(n,role).find(p=>n.blocked!==p.id);
  if(!actor)throw Error('Vai này không còn sống.');
  const ids=input.targets??[];if(new Set(ids).size!==ids.length)throw Error('Không thể chọn trùng người.');
  const need=(count:number)=>{if(ids.length!==count)throw Error(`Cần chọn ${count} người.`);ids.forEach(id=>eligible(n,id));};
  if(role==='nightmare'&&n.day<2)throw Error('Sói ác mộng chỉ dùng từ đêm 2.');
  if((role==='shaman'||role==='detective')&&n.day%2!==0)throw Error('Vai này chỉ dùng kỹ năng vào đêm chẵn.');
  if(role==='medium'&&n.day!==3)throw Error('Kẻ gọi hồn chỉ dùng kỹ năng đêm 3.');
  switch(role){
    case 'cupid':need(2);n.lovers=[ids[0],ids[1]];break;
    case 'bounty':need(n.players.length<=8?2:n.players.length<=14?3:4);if(ids.includes(actor.id))throw Error('Không chọn chính mình.');n.bountyTargets=ids;break;
    case 'shaman':need(1);if(ids[0]===actor.id)throw Error('Không chọn chính mình.');n.shamanTarget=ids[0];break;
    case 'nightmare':need(1);n.blocked=ids[0];n.used.nightmare++;break;
    case 'elderWolf':need(1);n.cursed=ids[0];break;
    case 'graveWolf':if(ids.length!==1||!n.deathsLastNight.includes(ids[0]))throw Error('Chỉ chọn một người chết đêm trước.');n.discoveries.push(`Sói huyệt: ${player(n,ids[0]).name} là ${roleLabel[player(n,ids[0]).role!]}.`);n.used.grave=true;break;
    case 'wolf':need(1);if(faction(n,player(n,ids[0]))==='wolf')throw Error('Sói không chọn đồng đội.');n.wolfTarget=ids[0];break;
    case 'guard':need(1);if(ids[0]===n.previousGuard)throw Error('Không bảo vệ cùng người hai đêm liền.');n.guarded=ids[0];break;
    case 'hunter':
      need(1);
      if (ids[0] === actor.id) throw Error('Thợ săn không thể kéo theo chính mình.');
      n.hunterTarget = ids[0];
      break;
    case 'witch':{
      if(input.kind==='save'){if(n.used.save)throw Error('Không thể dùng bình cứu.');n.used.save=true;n.savedBiteTarget=n.wolfTarget;n.wolfTarget=undefined;}
      else if(input.kind==='poison'){if(n.used.poison)throw Error('Đã dùng bình độc.');need(1);n.used.poison=true;if(n.firstNightCombined&&n.day===1)n.actions.firstNightPoison=ids[0];else kill(n,ids[0],'other');}
      else throw Error('Chọn bình cứu hoặc bình độc.');break;
    }
    case 'arsonist':need(1);if(ids[0]===actor.id)throw Error('Không tẩm dầu bản thân.');if(!n.oiled.includes(ids[0]))n.oiled.push(ids[0]);break;
    case 'seer':need(1);n.discoveries.push(`Tiên tri: ${player(n,ids[0]).name} ${faction(n,player(n,ids[0]),true)==='wolf'?'là Sói':'không phải Sói'}.`);break;
    case 'detective':need(2);n.discoveries.push(`Thám tử: ${player(n,ids[0]).name} và ${player(n,ids[1]).name} ${faction(n,player(n,ids[0]),true)===faction(n,player(n,ids[1]),true)?'cùng phe':'khác phe'}.`);break;
    case 'medium':if(ids.length!==1||player(n,ids[0]).alive)throw Error('Chỉ gọi một người đã chết.');n.discoveries.push(`Kẻ gọi hồn: ${player(n,ids[0]).name} là ${roleLabel[player(n,ids[0]).role!]}.`);break;
    default:throw Error('Vai này không có hành động.');
  }
  actionEffect(n,role,ids,input.kind,g.wolfTarget);
  // Present the committed skill before any resulting deaths or chain reactions.
  const action=n.effects!.pop()!;
  n.effects!.splice(effectStart,0,action);
  const targetNames=ids.map(id=>player(n,id).name).join(', ');
  const actionText=role==='witch'?(input.kind==='save'?'dùng bình cứu':`dùng bình độc lên ${targetNames}`):
    role==='wolf'?`cắn ${targetNames}`:role==='guard'?`bảo vệ ${targetNames}`:role==='seer'?`soi ${targetNames}`:
    role==='hunter'?`nhắm ${targetNames}`:role==='cupid'?`ghép đôi ${targetNames}`:role==='detective'?`so sánh ${targetNames}`:
    role==='arsonist'?`tẩm dầu ${targetNames}`:role==='medium'?`gọi hồn ${targetNames}`:
    role==='nightmare'?`khóa ${targetNames}`:role==='elderWolf'?`yểm bùa ${targetNames}`:
    role==='shaman'?`phong ấn ${targetNames}`:role==='bounty'?`đánh dấu ${targetNames}`:role==='graveWolf'?`xem vai ${targetNames}`:`chọn ${targetNames}`;
  n.log.push(`Đêm ${n.day}: ${actor.name} (${roleLabel[actor.role!]}) ${actionText}.`);n.updatedAt=Date.now();return n;
}
function actionEffect(g: ModeratorGame, role: MRole, ids: string[], kind?: string, bitten?: string) {
  const simple: Partial<Record<MRole, [EffectKind,string]>> = {
    wolf:['bite','BỊ SÓI CẮN'],elderWolf:['curse','BỊ YỂM BÙA'],nightmare:['block','KHÓA KỸ NĂNG'],
    guard:['protect','ĐƯỢC BẢO VỆ'],hunter:['aim','MỤC TIÊU KÉO THEO'],shaman:['seal','BỊ PHONG ẤN'],
    bounty:['mark','ĐÁNH DẤU MỤC TIÊU'],arsonist:['oil','ĐÃ BỊ TẨM DẦU'],cupid:['pair','ĐÃ GHÉP ĐÔI'],
  };
  if(role==='seer')effect(g,'seer',ids,faction(g,player(g,ids[0]),true)==='wolf'?'Đây là Sói':'Đây không phải Sói',{role,hold:true});
  else if(role==='detective')effect(g,'compare',ids,faction(g,player(g,ids[0]),true)===faction(g,player(g,ids[1]),true)?'CÙNG PHE':'KHÁC PHE',{role,hold:true});
  else if(role==='graveWolf'||role==='medium')effect(g,'reveal',ids,roleLabel[player(g,ids[0]).role!],{role,revealedRole:player(g,ids[0]).role,hold:true});
  else if(role==='witch')effect(g,kind==='save'?'save':'poison',kind==='save'?(bitten?[bitten]:[]):ids,kind==='save'?(bitten?'ĐƯỢC CỨU':'ĐÃ DÙNG BÌNH CỨU'):'TRÚNG ĐỘC',{role});
  else {
    const entry=simple[role]!;
    effect(g,entry[0],ids,entry[1],{role,detail:role==='wolf'?'Chờ kết quả cuối đêm':role==='hunter'?'Chỉ kéo theo khi Thợ săn bị giết':role==='arsonist'?`${g.players.filter(p=>p.alive&&g.oiled.includes(p.id)).length}/${g.players.filter(p=>p.alive).length} người sống đã bị tẩm dầu`:undefined});
  }
}
export const firstNightActionRoles: readonly MRole[]=['cupid','bounty','elderWolf','wolf','guard','hunter','witch','arsonist','seer'];
export function firstNightStep(g:ModeratorGame,actorIds:string[],input?:{targets?:string[];kind?:string}):ModeratorGame{
  if(g.stage!=='assign'||!g.firstNightCombined)throw Error('Không ở lượt ghi vai và dùng kỹ năng đêm đầu.');
  const role=slotRole(g)!;
  if(['cupid','bounty','wolf'].includes(role)&&!input)throw Error(`${roleLabel[role]} cần thực hiện kỹ năng trong đêm đầu.`);
  if(input&&!firstNightActionRoles.includes(role))throw Error(`${roleLabel[role]} chưa dùng kỹ năng trong đêm đầu.`);
  let n=assignRole(g,role,actorIds);
  if(input){n.effects?.pop();n.stage='night';n=nightAction(n,input);n.stage='assign';}
  return nextSlot(n);
}
export function hang(g:ModeratorGame,id:string|null):ModeratorGame{
  if(g.stage!=='vote')throw Error('Chưa đến lượt biểu quyết.');const n=structuredClone(g);
  if(id){if(!player(n,id).alive)throw Error('Người chơi đã chết.');kill(n,id,'vote');n.log.push(`${player(n,id).name} ${player(n,id).alive?'bị treo nhưng vẫn sống':'bị treo cổ'}.`);}else n.log.push('Hủy treo cổ: không ai bị loại.');
  n.log.push(`Còn sống sau bỏ phiếu ngày ${n.day}: ${n.players.filter(p=>p.alive).map(p=>p.name).join(', ')}.`);
  const w=winner(n,id??undefined);if(w){n.stage='ended';n.winner=w;victoryEffect(n);}else{n.day++;n.stage='night';n.slot=0;n.cursed=undefined;n.blocked=undefined;n.shamanTarget=undefined;n.wolfTarget=undefined;n.previousGuard=n.guarded;n.guarded=undefined;advance(n);}
  n.updatedAt=Date.now();return n;
}
export function beginVote(g:ModeratorGame){if(g.stage!=='day')throw Error('Chưa đến lúc biểu quyết.');const n=structuredClone(g);n.stage='vote';n.updatedAt=Date.now();return n;}
export function voteResult(g:ModeratorGame,votes:Record<string,number>,blank:number):string|null{
  if(g.stage!=='vote')throw Error('Chưa đến lượt biểu quyết.');
  const alive=g.players.filter(p=>p.alive);
  const values=alive.map(p=>votes[p.id]??0);
  if(!Number.isInteger(blank)||blank<0||values.some(v=>!Number.isInteger(v)||v<0)||blank+values.reduce((a,b)=>a+b,0)>alive.length)throw Error('Số phiếu không hợp lệ hoặc vượt số người còn sống.');
  const top=Math.max(0,...values);
  if(top===0||blank>=top||values.filter(v=>v===top).length!==1)return null;
  return alive[values.indexOf(top)].id;
}
