import { spyRoleLabel, spySetupWordPool, validateSpySetup, type SpyRole, type SpySetup, type SpyRosterPlayer } from './spy-setup';

export type SpyPhase = 'draw-roles'|'draw-words'|'draw-first'|'deal'|'clues'|'discussion'|'vote'|'reveal'|'white-guess'|'ended';
export type SpyClock = {duration:number;remaining:number;deadline?:number;rang:boolean};
export const spyClock=(seconds:number):SpyClock=>({duration:seconds,remaining:seconds*1000,rang:false});
export type SpyPlayer = {id:string;name:string;role?:SpyRole;alive:boolean;viewed:boolean};
export type SpyResult = {winner:'civilian'|'infiltrators'|'white';reason:string;awards:{id:string;name:string;points:number}[]};
export type SpyGame = {
  id:string;setup:SpySetup;players:SpyPlayer[];phase:SpyPhase;words?:{civilian:string;spy:string};
  starter?:string;order:string[];spoken:string[];clueRound:number;cluesBeforeVote:number;voteRound:number;
  eliminations:{id:string;round:number;revealed:boolean}[];whiteQueue:string[];whiteGuesses:{id:string;answer:string;correct:boolean}[];
  clock:SpyClock;clockMode:'discussion'|'defense';log:string[];result?:SpyResult;
  clueNotes?:Record<string,Record<string,string>>;
  clueColumns?:1|2;
  flexibleOnline?:boolean;completedClueRounds?:number;eliminatedCount?:number;voteCount?:number;
};
export type SpySnapshot = {setup:SpySetup;roster:SpyRosterPlayer[];game?:SpyGame;results:{id:string;result:SpyResult}[]};
export type SpySession = SpySnapshot & {version:1;undo:SpySnapshot[]};

// Rejection sampling avoids favouring an index when the list length doesn't divide 2^32.
export function randomSpyIndex(length:number):number {
  if(!Number.isSafeInteger(length)||length<1||length>0xffffffff)throw Error('Danh sách quay không hợp lệ.');
  const limit=Math.floor(0x100000000/length)*length;
  let value:number;do {value=crypto.getRandomValues(new Uint32Array(1))[0];}while(value>=limit);
  return value%length;
}
type RandomIndex=(length:number)=>number;
function shuffle<T>(items:T[],random:RandomIndex):T[] {
  const out=[...items];for(let i=out.length-1;i>0;i--){const j=random(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;
}
function requirePhase(game:SpyGame,...phases:SpyPhase[]){if(!phases.includes(game.phase))throw Error('Thao tác không thuộc bước hiện tại.');}
const find=(game:SpyGame,id:string)=>{const player=game.players.find(p=>p.id===id);if(!player)throw Error('Không tìm thấy người chơi.');return player;};
export function createSpyGame(setup:SpySetup,roster:SpyRosterPlayer[]):SpyGame {
  const errors=validateSpySetup(setup,roster);if(errors.length)throw Error(errors.join(' '));
  const players=roster.filter(p=>p.active).map(p=>({id:p.id,name:p.name,alive:true,viewed:false}));
  if(new Set(players.map(p=>p.id)).size!==players.length)throw Error('Người chơi bị trùng mã.');
  return {id:crypto.randomUUID(),setup:structuredClone(setup),players,phase:'draw-roles',order:[],spoken:[],clueRound:1,
    cluesBeforeVote:players.length<=5?2:1,voteRound:1,eliminations:[],whiteQueue:[],whiteGuesses:[],
    clock:spyClock(setup.discussionSeconds),clockMode:'discussion',log:['Bắt đầu ván mới.']};
}
/** The moderator can open cards and record clues immediately after starting. */
export function startSpyModeratorGame(setup:SpySetup,roster:SpyRosterPlayer[],random:RandomIndex=randomSpyIndex):SpyGame {
  const game=createSpyGame(setup,roster);
  const withRoles=drawSpyRoles(game,random);
  const withWords=drawSpyWords(withRoles,random);
  const withStarter=drawSpyFirst(withWords,random);
  return {...withStarter,phase:'clues',clueColumns:1};
}
export function rerollSpyModeratorRoles(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'clues');
  const next=structuredClone(game);
  const pool=(['civilian','spy','white'] as const).flatMap(role=>Array<SpyRole>(next.setup.counts[role]).fill(role));
  let roles=shuffle(pool,random);
  for(let attempt=0;attempt<8&&roles.every((role,index)=>role===game.players[index].role);attempt++)roles=shuffle(pool,random);
  if(roles.every((role,index)=>role===game.players[index].role)){
    const other=roles.findIndex(role=>role!==roles[0]);
    [roles[0],roles[other]]=[roles[other],roles[0]];
  }
  next.id=crypto.randomUUID();
  next.players.forEach((player,index)=>{player.role=roles[index];player.viewed=false;player.alive=true;});
  next.clueNotes=undefined;next.clueRound=1;next.order=[];next.spoken=[];next.starter=undefined;
  next.eliminations=[];next.whiteQueue=[];next.whiteGuesses=[];next.result=undefined;
  next.log=['Quay lại vai cho ván mới.'];
  chooseOrder(next,random);
  return next;
}
export function finishSpyModeratorGame(game:SpyGame,winner:SpyResult['winner']):SpyGame {
  requirePhase(game,'clues');
  const next=structuredClone(game);
  const label=winner==='civilian'?'Dân thường':winner==='infiltrators'?'Gián điệp':'Kẻ Trắng';
  finish(next,winner,`Quản trò chốt phe ${label} thắng.`);
  return next;
}
export function drawSpyRoles(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'draw-roles');const n=structuredClone(game);
  const roles=shuffle((['civilian','spy','white'] as const).flatMap(role=>Array<SpyRole>(n.setup.counts[role]).fill(role)),random);
  n.players.forEach((p,index)=>p.role=roles[index]);n.phase='draw-words';return n;
}
export function rollSpyWordPreview(setup:SpySetup,random:RandomIndex=randomSpyIndex):{civilian:string;spy:string} {
  const pool=spySetupWordPool(setup);
  if(!pool.length)throw Error('Không có cặp từ trong bộ lọc đã chọn.');
  const signature=(a:string,b:string)=>[a.trim().toLocaleLowerCase('vi'),b.trim().toLocaleLowerCase('vi')].sort().join('\u0000');
  const previous=setup.wordPreview && signature(setup.wordPreview.civilian,setup.wordPreview.spy);
  const alternatives=pool.filter(pair=>signature(...pair)!==previous);
  const candidates=alternatives.length?alternatives:pool;
  const pair=candidates[random(candidates.length)];
  // Random orientation stops either word in a built-in pair always identifying the civilian faction.
  const swap=random(2)===1;
  return {civilian:pair[swap?1:0],spy:pair[swap?0:1]};
}
export function drawSpyWords(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'draw-words');const n=structuredClone(game);
  n.words=n.setup.wordMode==='custom'?{civilian:n.setup.civilianWord.trim(),spy:n.setup.spyWord.trim()}
    :n.setup.wordPreview?{...n.setup.wordPreview}:rollSpyWordPreview(n.setup,random);
  n.phase='draw-first';return n;
}
export function rerollSpyWords(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'draw-first');
  if(game.players.some(p=>p.viewed))throw Error('Đã có người xem thẻ, không thể đổi từ.');
  const n=structuredClone(game);
  n.words=rollSpyWordPreview({...n.setup,wordPreview:n.words},random);
  n.setup={...n.setup,wordMode:'random',wordPreview:n.words};return n;
}
function chooseOrder(game:SpyGame,random:RandomIndex){
  const alive=game.players.filter(p=>p.alive);
  const candidates=alive.filter(p=>game.clueRound>1||game.setup.allowWhiteFirst||p.role!=='white');
  const starter=candidates[random(candidates.length)];
  const index=alive.findIndex(p=>p.id===starter.id);
  game.starter=starter.id;game.order=[...alive.slice(index),...alive.slice(0,index)].map(p=>p.id);game.spoken=[];
}
export function drawSpyFirst(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'draw-first','clues');
  if(game.phase==='clues'&&game.spoken.length)throw Error('Vòng đã có người nói, không quay lại người đầu.');
  const n=structuredClone(game);chooseOrder(n,random);if(n.phase==='draw-first')n.phase='deal';return n;
}
export function startSpyOnlineGame(setup:SpySetup,roster:SpyRosterPlayer[],random:RandomIndex=randomSpyIndex):SpyGame {
  const game=createSpyGame(setup,roster);
  const withFirst=drawSpyFirst(drawSpyWords(drawSpyRoles(game,random),random),random);
  withFirst.flexibleOnline=true;withFirst.completedClueRounds=0;withFirst.eliminatedCount=0;withFirst.cluesBeforeVote=1;
  return withFirst;
}
export function viewSpyCard(game:SpyGame,id:string):SpyGame {
  requirePhase(game,'deal','clues');const n=structuredClone(game);find(n,id).viewed=true;return n;
}
export function startSpyClues(game:SpyGame):SpyGame {
  requirePhase(game,'deal');if(game.players.some(p=>!p.viewed))throw Error('Cần cho tất cả người chơi xem thẻ trước.');
  const n=structuredClone(game);n.phase='clues';return n;
}
function nextClueRound(game:SpyGame,random:RandomIndex){
  game.clueRound++;game.phase='clues';chooseOrder(game,random);game.clock=spyClock(game.setup.discussionSeconds);game.clockMode='discussion';
}
export function finishSpySpeaker(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'clues');const n=structuredClone(game),id=n.order[n.spoken.length];
  if(!id)throw Error('Vòng gợi ý đã kết thúc.');n.spoken.push(id);
  if(n.spoken.length===n.order.length){
    n.log.push(`Hoàn tất vòng gợi ý ${n.clueRound}.`);
    if(n.flexibleOnline){n.completedClueRounds=(n.completedClueRounds??0)+1;n.phase='discussion';n.clockMode='discussion';n.clock=spyClock(n.setup.discussionSeconds);}
    else if(n.cluesBeforeVote>1){n.cluesBeforeVote--;nextClueRound(n,random);}
    else{n.phase='discussion';n.clockMode='discussion';n.clock=spyClock(n.setup.discussionSeconds);}
  }
  return n;
}
export function beginSpyClueRound(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'discussion');
  if(!game.flexibleOnline)throw Error('Chỉ chế độ nhiều người chơi hỗ trợ chọn lượt gợi ý.');
  if(game.clueRound>=(game.setup.clueRoundLimit??3))throw Error('Đã đạt số lượt gợi ý tối đa.');
  const next=structuredClone(game);nextClueRound(next,random);return next;
}
export function noteSpyClue(game:SpyGame,id:string,round:number,text:string):SpyGame {
  find(game,id);
  if(!Number.isInteger(round)||round<1||round>(game.clueColumns??game.clueRound)||text.length>240)throw Error('Ghi chú vòng gợi ý không hợp lệ.');
  return {...game,clueNotes:{...game.clueNotes,[round]:{...game.clueNotes?.[round],[id]:text}}};
}
export function spyMaxEliminations(game:SpyGame):number {
  return game.setup.counts.spy+game.setup.counts.white+1;
}
export function spyVoteCapacity(game:SpyGame):number {
  if(!game.flexibleOnline)return spyVoteQuota(game);
  return Math.min(spyMaxEliminations(game)-(game.eliminatedCount??0),game.players.filter(player=>player.alive).length);
}
export function beginSpyVote(game:SpyGame,voteCount?:number):SpyGame {
  requirePhase(game,'discussion');const n=structuredClone(game);
  if(n.flexibleOnline){
    if((n.completedClueRounds??0)<1)throw Error('Cần hoàn tất ít nhất một lượt gợi ý trước khi bỏ phiếu.');
    const capacity=spyVoteCapacity(n);
    if(capacity<1)throw Error('Đã đạt giới hạn loại người.');
    const count=voteCount??1;
    if(!Number.isInteger(count)||count<1||count>capacity)throw Error(`Chọn số người cần loại từ 1 đến ${capacity}.`);
    n.voteCount=count;
  }
  n.phase='vote';n.clockMode='defense';n.clock=spyClock(n.setup.defenseSeconds);return n;
}
export function spyVoteQuota(game:SpyGame):number {
  if(game.flexibleOnline)return game.voteCount??1;
  return game.voteRound===1||game.players.length<=5?1:game.setup.counts.spy+game.setup.counts.white;
}
export function tieSpyVote(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'vote');const n=structuredClone(game);n.log.push(`Vote ${n.voteRound}: vẫn hòa sau biện hộ, không loại ai.`);
  if(n.flexibleOnline){n.phase='discussion';n.voteCount=undefined;n.clockMode='discussion';n.clock=spyClock(n.setup.discussionSeconds);return n;}
  n.cluesBeforeVote=1;nextClueRound(n,random);return n;
}
function finish(game:SpyGame,winner:SpyResult['winner'],reason:string){
  game.phase='ended';game.clock={...game.clock,deadline:undefined};
  game.result={winner,reason,awards:game.players.map(p=>({id:p.id,name:p.name,points:!game.setup.scoring?0:
    winner==='civilian'?(p.role==='civilian'?2:0):winner==='white'?(p.role==='white'?6:0):p.role==='spy'?6/game.setup.counts.spy:0}))};
  game.log.push(reason);
}
function afterReveals(game:SpyGame,random:RandomIndex){
  const remaining=game.players.filter(p=>p.alive&&p.role!=='civilian');
  if(!remaining.length){finish(game,'civilian','Dân thường đã loại hết Gián điệp và Kẻ Trắng.');return;}
  if(game.flexibleOnline){
    if((game.eliminatedCount??0)>=spyMaxEliminations(game)){
      game.eliminations.forEach(elimination=>elimination.revealed=true);
      finish(game,'infiltrators',`Đã loại tối đa ${spyMaxEliminations(game)} người nhưng vẫn còn Gián điệp hoặc Kẻ Trắng.`);
      return;
    }
    game.phase='discussion';game.voteCount=undefined;game.clockMode='discussion';game.clock=spyClock(game.setup.discussionSeconds);return;
  }
  if(game.voteRound===2){finish(game,'infiltrators',`Sau hai lượt loại, vẫn còn ${remaining.filter(p=>p.role==='spy').length} Gián điệp và ${remaining.filter(p=>p.role==='white').length} Kẻ Trắng sống sót.`);return;}
  game.voteRound=2;game.cluesBeforeVote=1;nextClueRound(game,random);
}
export function commitSpyVote(game:SpyGame,ids:string[],random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'vote');
  if(ids.length!==spyVoteQuota(game)||new Set(ids).size!==ids.length)throw Error(`Chọn đúng ${spyVoteQuota(game)} người khác nhau để loại.`);
  if(ids.some(id=>!find(game,id).alive))throw Error('Người đã bị loại không tham gia vote nữa.');
  if(game.flexibleOnline){
    const n=structuredClone(game);
    for(const id of ids){find(n,id).alive=false;n.eliminations.push({id,round:n.voteRound,revealed:false});}
    n.eliminatedCount=(n.eliminatedCount??0)+ids.length;n.voteRound++;
    n.log.push(`Bỏ phiếu: loại ${ids.map(id=>find(n,id).name).join(', ')} (vai được giữ kín).`);
    n.clock={...n.clock,deadline:undefined};n.phase='reveal';return n;
  }
  const n=structuredClone(game),delayed=n.players.length>5;
  const immediateWhite=delayed&&n.voteRound===1&&find(n,ids[0]).role==='white';
  for(const id of ids){find(n,id).alive=false;n.eliminations.push({id,round:n.voteRound,revealed:!delayed||immediateWhite});}
  n.log.push(`Vote ${n.voteRound}: loại ${ids.map(id=>find(n,id).name).join(', ')}${delayed&&n.voteRound===1&&!immediateWhite?' (giấu vai)':''}.`);
  n.clock={...n.clock,deadline:undefined};
  if(immediateWhite){
    n.whiteQueue=[ids[0]];n.phase='white-guess';n.clockMode='defense';n.clock=spyClock(n.setup.defenseSeconds);
    n.log.push(`${find(n,ids[0]).name} là Kẻ Trắng, được đoán từ ngay.`);
  }
  else if(delayed&&n.voteRound===1){n.voteRound=2;n.cluesBeforeVote=1;nextClueRound(n,random);}
  else {n.eliminations.forEach(e=>e.revealed=true);n.phase='reveal';}
  return n;
}
export function continueSpyReveal(game:SpyGame,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'reveal');const n=structuredClone(game);
  n.whiteQueue=n.eliminations.filter(e=>find(n,e.id).role==='white'&&!n.whiteGuesses.some(g=>g.id===e.id)).map(e=>e.id);
  if(n.flexibleOnline)for(const id of n.whiteQueue){const elimination=n.eliminations.find(entry=>entry.id===id);if(elimination)elimination.revealed=true;}
  if(n.whiteQueue.length){n.phase='white-guess';n.clockMode='defense';n.clock=spyClock(n.setup.defenseSeconds);}
  else afterReveals(n,random);
  return n;
}
const normalizeWord=(word:string)=>word.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
export function guessSpyWhite(game:SpyGame,answer:string,random:RandomIndex=randomSpyIndex):SpyGame {
  requirePhase(game,'white-guess');const n=structuredClone(game),id=n.whiteQueue.shift();
  if(!id||n.whiteGuesses.some(g=>g.id===id))throw Error('Người này đã dùng quyền đoán.');
  const correct=!!answer.trim()&&normalizeWord(answer)===normalizeWord(n.words!.civilian);
  n.whiteGuesses.push({id,answer,correct});n.log.push(`${find(n,id).name} đoán ${correct?'đúng':'sai'} từ của Dân thường.`);
  if(correct)finish(n,'white',`${find(n,id).name} đoán đúng từ “${n.words!.civilian}”, Kẻ Trắng thắng ngay.`);
  else if(n.whiteQueue.length)n.clock=spyClock(n.setup.defenseSeconds);
  else afterReveals(n,random);
  return n;
}
export const spyWinnerLabel:Record<SpyResult['winner'],string>={civilian:'Phe Dân thường',infiltrators:'Phe Gián điệp',white:'Phe Kẻ Trắng'};
export function spyWinnerName(game:SpyGame):string {
  if(!game.result)return '';
  return spyWinnerLabel[game.result.winner];
}
export function spyRecap(game:SpyGame):string {
  if(!game.result)return '';
  const excluded=game.eliminations.map(e=>{const p=find(game,e.id);return `${p.name} (${spyRoleLabel[p.role!]})`;});
  return `${game.result.reason} Ván có ${game.players.length} người, đã chơi ${game.clueRound} vòng gợi ý.${excluded.length?` Những người bị loại: ${excluded.join(', ')}.`:''}`;
}
/** Score and result history are updated together, once per round, including eliminated teammates. */
export function settleSpySession(session:SpySession):SpySession {
  const {game}=session;if(!game?.result||session.results.some(result=>result.id===game.id))return session;
  return {...session,roster:session.roster.map(p=>({...p,score:p.score+(game.result!.awards.find(a=>a.id===p.id)?.points??0)})),
    results:[...session.results,{id:game.id,result:game.result}].slice(-100)};
}
