import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, RotateCcw, Shuffle, Users } from 'lucide-react';
import { db } from '../../lib/db';
import { Button } from '../ui/button';
import { SpySetup } from './SpySetup';
import { SpyWordCard } from './SpyWordCard';
import { addSpyPlayer, defaultSpySetup, spyRoleLabel, suggestSpyCounts } from '../../../shared/games/spy-setup';
import { finishSpyModeratorGame, noteSpyClue, rerollSpyModeratorRoles, settleSpySession, spyWinnerName, startSpyModeratorGame, viewSpyCard, type SpyResult, type SpySession } from '../../../shared/games/spy-moderator';
import './spy-moderator.css';

const storageKey='spy-moderator-v1';
function SpyDraw({label,options}:{label:string;options:string[]}) {
  const [index,setIndex]=useState(0);
  useEffect(()=>{const interval=setInterval(()=>setIndex(value=>value+1),85);return()=>clearInterval(interval);},[]);
  return <div className="spy-draw-animation" role="status"><Shuffle size={28}/><strong>{label}</strong><div className="spy-draw-value" aria-hidden="true">{options[index%options.length]}</div><span>Đang quay…</span></div>;
}
export function SpyModerator() {
  const [session,setSession]=useState<SpySession>();
  const current=useRef<SpySession | undefined>(undefined);
  const [status,setStatus]=useState('Đang tải…'),[error,setError]=useState('');
  const [card,setCard]=useState<string>();
  const [winner,setWinner]=useState<SpyResult['winner']>();
  const [drawStage,setDrawStage]=useState<'roles'|'roles-result'|'first'>();
  const queue=useRef(Promise.resolve());
  const mounted=useRef(true);
  const anchor=useRef<HTMLHeadingElement>(null);
  const commit=(next:SpySession,undo=false)=>{
    const previous=current.current;
    let value=settleSpySession(next);
    if(undo&&previous){const {undo:_,version:__,...snapshot}=previous;value={...value,undo:[...previous.undo,structuredClone(snapshot)].slice(-30)};}
    current.current=value;setSession(value);setError('');setStatus('Đang lưu…');
    queue.current=queue.current.catch(()=>{}).then(async()=>{await db.settings.put({key:storageKey,value});});
    void queue.current.then(()=>{if(mounted.current)setStatus('Đã lưu trên thiết bị');}).catch(()=>{if(mounted.current){setStatus('Chưa lưu');setError('Không lưu được ván. Hãy kiểm tra dung lượng thiết bị.');}});
  };
  useEffect(()=>{
    mounted.current=true;document.body.classList.add('spy-theme');
    void Promise.all([db.settings.get(storageKey),db.hostDrafts.get('spy')]).then(([saved,draft])=>{
      if(!mounted.current)return;
      let value:SpySession;
      if(saved){
        const data=saved.value as SpySession;
        if(data?.version!==1||!Array.isArray(data.roster)||!Array.isArray(data.undo))throw Error('Bản lưu Gián điệp không hợp lệ.');
        value=data.game&&data.game.phase!=='ended'&&(!data.game.words||data.game.players.some(player=>!player.role))
          ?{...data,game:undefined,undo:[]}:data;
        value={...value,setup:{...value.setup,scoring:true},game:value.game?.phase==='ended'?value.game:value.game?{...value.game,phase:'clues',clueColumns:value.game.clueColumns??1,setup:{...value.game.setup,scoring:true}}:undefined};
      }else{
        const setup=defaultSpySetup();let roster:SpySession['roster']=[];
        if(draft)for(const name of draft.players)roster=addSpyPlayer(roster,name);
        if(roster.length>=4){setup.count=Math.min(20,roster.length);setup.counts=suggestSpyCounts(setup.count);roster=roster.map((p,index)=>({...p,active:index<20}));}
        value={version:1,setup,roster,results:[],undo:[]};
      }
      current.current=value;setSession(value);setStatus(saved?'Đã khôi phục trên thiết bị':'Đã sẵn sàng');
    }).catch(cause=>{if(mounted.current)setError(cause instanceof Error?cause.message:'Không mở được dữ liệu đã lưu.');});
    return()=>{mounted.current=false;document.body.classList.remove('spy-theme');};
  },[]);
  const game=session?.game;
  useEffect(()=>{if(error)anchor.current?.scrollIntoView({behavior:'instant',block:'start'});},[error]);
  useEffect(()=>{
    if(!drawStage)return;
    const timer=setTimeout(()=>setDrawStage(stage=>stage==='roles'?'roles-result':stage==='roles-result'?'first':undefined),drawStage==='roles-result'?1700:1300);
    return()=>clearTimeout(timer);
  },[drawStage]);
  const add=(name:string)=>{
    try{const old=current.current!;commit({...old,roster:addSpyPlayer(old.roster,name)});return true;}
    catch(cause){setError(cause instanceof Error?cause.message:'Không thêm được người chơi.');return false;}
  };
  const prepareNext=()=>{
    const old=current.current!;commit({...old,setup:{...old.setup,wordPreview:undefined},game:undefined,undo:[]});setCard(undefined);setWinner(undefined);
  };
  const undo=()=>{
    const old=current.current!,snapshot=old.undo.at(-1);if(!snapshot)return;
    commit({...structuredClone(snapshot),version:1,undo:old.undo.slice(0,-1)});setCard(undefined);setWinner(undefined);
  };
  const rerollRoles=()=>{
    const old=current.current!,playing=old.game!;
    if((playing.players.some(player=>player.viewed)||Object.values(playing.clueNotes??{}).some(notes=>Object.values(notes).some(note=>note.trim())))&&!confirm('Quay lại vai sẽ xóa các thẻ đã xem và gợi ý đã ghi. Tiếp tục?'))return;
    try{commit({...old,game:rerollSpyModeratorRoles(playing),undo:[]});setCard(undefined);setWinner(undefined);setDrawStage(matchMedia('(prefers-reduced-motion: reduce)').matches?undefined:'roles');}
    catch(cause){setError(cause instanceof Error?cause.message:'Không quay lại vai được.');}
  };
  const openPlayer=game?.players.find(player=>player.id===card);
  const starter=game?.players.find(player=>player.id===game.starter);
  const clueColumns=game?.clueColumns??1;
  return <div className="spy-moderator">
    <div className="spy-heading"><h2 ref={anchor} tabIndex={-1}>{game?.phase==='ended'?'Kết quả ván chơi':'Bàn quản trò · Kẻ gián điệp'}</h2><span aria-live="polite">{status}</span></div>
    {error&&<p className="notice" role="alert">{error}</p>}
    {!session?<p>Đang mở dữ liệu…</p>:!game?<SpySetup setup={session.setup} roster={session.roster}
      onChange={setup=>commit({...current.current!,setup})} onRoster={roster=>commit({...current.current!,roster})} onAdd={add}
      onStart={prepared=>{try{const old=current.current!,setup=prepared??old.setup;commit({...old,setup,game:startSpyModeratorGame(setup,old.roster),undo:[]});setDrawStage(matchMedia('(prefers-reduced-motion: reduce)').matches?undefined:'roles');}catch(cause){setError(cause instanceof Error?cause.message:'Chưa bắt đầu được ván.');}}}/>:drawStage?<section className="spy-section" aria-label="Quay chia vai và chọn người nói đầu">{drawStage==='roles'?<SpyDraw key="roles" label="Đang chia vai ngẫu nhiên" options={game.players.map(player=>`${player.name} · ${spyRoleLabel[player.role!]}`)}/>:drawStage==='roles-result'?<div className="spy-draw-result"><h3>Kết quả chia vai</h3><ul className="spy-revealed">{game.players.map(player=><li key={player.id}><strong>{player.name}</strong><span>{spyRoleLabel[player.role!]}</span></li>)}</ul><Button variant="secondary" onClick={rerollRoles}><Shuffle size={18}/>Quay lại vai</Button></div>:<SpyDraw key="first" label="Đang chọn người nói đầu tiên" options={game.players.filter(player=>game.setup.allowWhiteFirst||player.role!=='white').map(player=>player.name)}/>}</section>:<>
      {game.phase!=='ended'?<>
        {starter&&<section className="spy-section spy-first-speaker"><span>Người nói đầu tiên</span><h3>{starter.name}</h3></section>}
        {game.setup.counts.white>0&&<section className="spy-section"><h3>Gợi ý mở đầu của quản trò</h3>{game.setup.openingHint?.trim()?<p className="spy-opening-hint">{game.setup.openingHint}</p>:<label>Gợi ý mở đầu<input maxLength={240} value={game.setup.openingHint??''} onChange={e=>{const old=current.current!;commit({...old,game:{...old.game!,setup:{...old.game!.setup,openingHint:e.target.value}}});}}/></label>}</section>}
        <Button variant="secondary" onClick={rerollRoles}><Shuffle size={18}/>Quay lại vai</Button>
        <section className="spy-section"><h3>Mở thẻ xem từ</h3><div className="spy-player-grid">{game.players.map(player=><button type="button" key={player.id} onClick={()=>setCard(player.id)}><strong>{player.name}</strong><small>{player.viewed?'Đã xem · Mở lại':'Chưa xem · Mở thẻ'}</small></button>)}</div></section>
        <section className="spy-section"><h3>Gợi ý đã nói</h3><div className="spy-actions" role="group" aria-label="Số lượt gợi ý">{([1,2] as const).map(count=><Button key={count} variant={clueColumns===count?'default':'secondary'} aria-pressed={clueColumns===count} onClick={()=>commit({...current.current!,game:{...game,clueColumns:count}},true)}>{count} lượt gợi ý</Button>)}</div>
          <div className="spy-clue-table" data-columns={clueColumns}>{game.players.map(player=><div className="spy-clue-row" key={player.id}><strong>{player.name}</strong>{Array.from({length:clueColumns},(_,index)=>{const round=index+1;return <label key={round}>Gợi ý {round} đã nói<input aria-label={`Gợi ý ${round} đã nói của ${player.name}`} maxLength={240} placeholder="Ghi gợi ý…" value={game.clueNotes?.[round]?.[player.id]??''} onChange={e=>{const old=current.current!;commit({...old,game:noteSpyClue(old.game!,player.id,round,e.target.value)});}}/></label>;})}</div>)}</div>
        </section>
        <section className="spy-section"><h3>Chốt kết thúc ván</h3><div className="spy-actions" role="group" aria-label="Phe thắng">{([['civilian','Dân thường'],['infiltrators','Gián điệp'],['white','Kẻ Trắng']] as const).map(([id,label])=><Button key={id} variant={winner===id?'default':'secondary'} aria-pressed={winner===id} disabled={id==='infiltrators'&&game.setup.counts.spy===0||id==='white'&&game.setup.counts.white===0} onClick={()=>setWinner(id)}>{label}</Button>)}</div><Button disabled={!winner} onClick={()=>{try{const old=current.current!;commit({...old,game:finishSpyModeratorGame(old.game!,winner!)},true);setWinner(undefined);}catch(cause){setError(cause instanceof Error?cause.message:'Không chốt được ván.');}}}>Chốt kết thúc ván</Button></section>
        {session.undo.length>0&&<Button variant="ghost" onClick={undo}><ArrowLeft size={18}/>Hoàn tác</Button>}
        <Button variant="ghost" onClick={()=>{if(confirm('Hủy ván này và về chuẩn bị?'))prepareNext();}}>Hủy ván · Về chuẩn bị</Button>
      </>:game.result&&<section className="spy-section"><h3 className="spy-victory">{spyWinnerName(game)} thắng</h3><p>Dân thường: <strong>{game.words?.civilian}</strong> · Gián điệp: <strong>{game.words?.spy}</strong></p>
        {game.setup.scoring&&<><h3>Điểm ván này</h3><ul className="spy-revealed">{game.result.awards.filter(player=>player.points>0).map(player=><li key={player.id}><span>{player.name}</span><strong>+{player.points}</strong></li>)}</ul></>}
        <Button onClick={prepareNext}><RotateCcw size={18}/>Chuẩn bị ván tiếp</Button></section>}
      <section className="spy-section"><details><summary>Thông tin riêng của quản trò</summary><ul className="spy-revealed spy-host-words">{game.players.map(player=><li key={player.id}><strong>{player.name}</strong><span>{player.role==='white'?'Không có từ khóa':player.role==='civilian'||player.role==='spy'?game.words?.[player.role]:'Chưa chia vai'}</span><span>{player.role?spyRoleLabel[player.role]:'Chưa chia vai'}</span></li>)}</ul></details></section>
    </>}
    {session?.setup.scoring&&<section className="spy-section"><h3><Users size={18}/> Bảng điểm của nhóm</h3><ol className="spy-scoreboard">{[...session.roster].sort((a,b)=>b.score-a.score).map(player=><li key={player.id}><span>{player.name}</span><strong>{player.score}</strong></li>)}</ol></section>}
    {game&&openPlayer&&<SpyWordCard key={openPlayer.id} game={game} player={openPlayer} onClose={seen=>{setCard(undefined);if(seen){const old=current.current!;commit({...old,game:viewSpyCard(old.game!,openPlayer.id)});}}}/>}
  </div>;
}
