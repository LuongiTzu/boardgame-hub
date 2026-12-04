import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, RotateCcw, Shuffle, Users } from 'lucide-react';
import { db } from '../../lib/db';
import { Button } from '../ui/button';
import { SpySetup } from './SpySetup';
import { SpyTimer } from './SpyTimer';
import { SpyWordCard } from './SpyWordCard';
import { SpyWordPreview } from './SpyWordPreview';
import { addSpyPlayer, defaultSpySetup, spyRoleLabel, suggestSpyCounts } from '../../../shared/games/spy-setup';
import {
  beginSpyVote, commitSpyVote, continueSpyReveal, createSpyGame, drawSpyFirst, drawSpyRoles, drawSpyWords, rerollSpyWords,
  finishSpySpeaker, guessSpyWhite, settleSpySession, spyClock, spyRecap, spyVoteQuota, spyWinnerName,
  startSpyClues, tieSpyVote, viewSpyCard, noteSpyClue, type SpyGame, type SpySession,
} from '../../../shared/games/spy-moderator';
import './spy-moderator.css';

const storageKey='spy-moderator-v1';
const phaseTitle:Record<SpyGame['phase'],string>={
  'draw-roles':'1 · Quay chia vai','draw-words':'2 · Quay từ khóa','draw-first':'3 · Quay người nói đầu',
  deal:'Mở thẻ bí mật',clues:'Lượt nói gợi ý',discussion:'Tranh luận',vote:'Chọn người bị loại',
  reveal:'Công bố vai', 'white-guess':'Kẻ Trắng đoán từ',ended:'Kết quả ván chơi',
};
function DrawAnimation({label,options}:{label:string;options:string[]}) {
  const [index,setIndex]=useState(0);
  useEffect(()=>{const timer=setInterval(()=>setIndex(value=>value+1),75);return()=>clearInterval(timer);},[]);
  return <div className="spy-draw-animation" role="status"><Shuffle size={28}/><strong>{label}</strong><div className="spy-draw-value" aria-hidden="true">{options[index%options.length]}</div><span>Đang quay…</span></div>;
}

export function SpyModerator() {
  const [session,setSession]=useState<SpySession>();
  const current=useRef<SpySession | undefined>(undefined);
  const [status,setStatus]=useState('Đang tải…'),[error,setError]=useState('');
  const [selected,setSelected]=useState<string[]>([]),[card,setCard]=useState<string>();
  const [showSecrets,setShowSecrets]=useState(false),[guess,setGuess]=useState(''),[joinName,setJoinName]=useState('');
  const [draw,setDraw]=useState('');
  const drawTimeout=useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue=useRef(Promise.resolve());
  const anchor=useRef<HTMLHeadingElement>(null);
  const mounted=useRef(true);
  const commit=(next:SpySession,undo=false)=>{
    const previous=current.current;
    let value=settleSpySession(next);
    if(undo&&previous){const {undo:_,version:__,...snapshot}=previous;value={...value,undo:[...previous.undo,structuredClone(snapshot)].slice(-30)};}
    current.current=value;setSession(value);setError('');setStatus('Đang lưu…');
    queue.current=queue.current.catch(()=>{}).then(async()=>{await db.settings.put({key:storageKey,value});});
    void queue.current.then(()=>{if(mounted.current)setStatus('Đã lưu trên thiết bị');}).catch(()=>{if(mounted.current){setStatus('Chưa lưu');setError('Không lưu được ván. Hãy kiểm tra dung lượng thiết bị.');}});
  };
  const action=(operation:(game:SpyGame)=>SpyGame)=>{
    if(draw)return;
    try {const old=current.current!;commit({...old,game:operation(old.game!)},true);setSelected([]);setShowSecrets(false);setGuess('');}
    catch(cause){setError(cause instanceof Error?cause.message:'Không xử lý được thao tác.');}
  };
  useEffect(()=>{
    mounted.current=true;
    document.body.classList.add('spy-theme');
    void Promise.all([db.settings.get(storageKey),db.hostDrafts.get('spy')]).then(([saved,draft])=>{
      if(!mounted.current)return;
      let value:SpySession;
      if(saved){
        const data=saved.value as SpySession;
        if(data?.version!==1||!Array.isArray(data.roster)||!Array.isArray(data.undo))throw Error('Bản lưu Gián điệp không hợp lệ.');
        value=data;
      }else{
        const setup=defaultSpySetup();let roster:SpySession['roster']=[];
        if(draft){setup.hostName=draft.hostName;setup.notes=draft.notes;for(const name of draft.players)roster=addSpyPlayer(roster,name);}
        if(roster.length>=4){setup.count=Math.min(20,roster.length);setup.counts=suggestSpyCounts(setup.count);roster=roster.map((p,index)=>({...p,active:index<20}));}
        value={version:1,setup,roster,results:[],undo:[]};
      }
      current.current=value;setSession(value);setStatus(saved?'Đã khôi phục trên thiết bị':'Đã sẵn sàng');
    }).catch(cause=>{if(mounted.current)setError(cause instanceof Error?cause.message:'Không mở được dữ liệu đã lưu.');});
    return()=>{mounted.current=false;clearTimeout(drawTimeout.current);document.body.classList.remove('spy-theme');};
  },[]);
  const game=session?.game;
  useEffect(()=>{if(error)anchor.current?.scrollIntoView({behavior:'instant',block:'start'});},[error]);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>anchor.current?.scrollIntoView({behavior:'instant',block:'start'}));
    return()=>cancelAnimationFrame(frame);
  },[game?.id,game?.phase,game?.clueRound,game?.voteRound,game?.whiteQueue[0]]);
  const spin=(label:string,operation:(game:SpyGame)=>SpyGame)=>{
    action(operation);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){setDraw(label);drawTimeout.current=setTimeout(()=>setDraw(''),850);}
  };
  const add=(name:string)=>{
    try{const old=current.current!;commit({...old,roster:addSpyPlayer(old.roster,name)});return true;}
    catch(cause){setError(cause instanceof Error?cause.message:'Không thêm được người chơi.');return false;}
  };
  const prepareNext=()=>{
    const old=current.current!;commit({...old,setup:{...old.setup,wordPreview:undefined},game:undefined,undo:[]});setSelected([]);setCard(undefined);setShowSecrets(false);setGuess('');
  };
  const undo=()=>{
    const old=current.current!,snapshot=old.undo.at(-1);if(!snapshot)return;
    commit({...structuredClone(snapshot),version:1,undo:old.undo.slice(0,-1)});setSelected([]);setCard(undefined);setShowSecrets(false);setGuess('');
  };
  const revealCard=(id:string)=>{setShowSecrets(false);setCard(id);};
  const openPlayer=game?.players.find(p=>p.id===card);
  const active=game?.players.filter(p=>p.alive)??[];
  const speaker=game?.players.find(p=>p.id===game.order[game.spoken.length]);
  const guesser=game?.players.find(p=>p.id===game.whiteQueue[0]);
  const previewNames=game?.players.map(p=>p.name).join(', ');
  return <div className="spy-moderator">
    <div className="spy-heading"><h2 ref={anchor} tabIndex={-1}>{game?phaseTitle[game.phase]:'Bàn quản trò · Kẻ gián điệp'}</h2><span aria-live="polite">{status}</span></div>
    {error&&<p className="notice" role="alert">{error}</p>}
    {!session?<p>Đang mở dữ liệu…</p>:!game?<SpySetup setup={session.setup} roster={session.roster}
      onChange={setup=>commit({...current.current!,setup})} onRoster={roster=>commit({...current.current!,roster})} onAdd={add}
      onStart={prepared=>{try{const old=current.current!,setup=prepared??old.setup;commit({...old,setup,game:createSpyGame(setup,old.roster),undo:[]});}catch(cause){setError(cause instanceof Error?cause.message:'Chưa bắt đầu được ván.');}}}/>:<>
      {draw&&<DrawAnimation label={draw} options={draw.includes('vai')?Object.values(spyRoleLabel):draw.includes('từ')?['Cặp từ 01','Cặp từ 02','Cặp từ 03','Cặp từ 04']:active.filter(p=>game.clueRound>1||game.setup.allowWhiteFirst||p.role!=='white').map(p=>p.name)}/>}
      <fieldset className="spy-play" disabled={!!draw}>
        {game.phase==='draw-roles'&&<section className="spy-section"><p>{game.players.length} người · {game.setup.counts.civilian} Dân · {game.setup.counts.spy} Gián điệp · {game.setup.counts.white} Trắng.</p><p className="small-note">{previewNames}</p><Button onClick={()=>spin('Chia vai ngẫu nhiên',drawSpyRoles)}><Shuffle size={18}/>Quay chia vai</Button></section>}
        {game.phase==='draw-words'&&<section className="spy-section"><p>Đã chia đủ vai. Mỗi người nhận một vai và chưa ai xem thẻ.</p><p>{game.setup.wordMode==='random'?'Quay một cặp từ tương đồng. Dân cùng một từ, Gián điệp cùng từ còn lại, Kẻ Trắng không có từ.':'Dùng đúng cặp từ và phe mà quản trò đã chuẩn bị.'}</p><Button onClick={()=>spin('Chọn từ khóa',drawSpyWords)}><Shuffle size={18}/>{game.setup.wordMode==='random'?'Quay cặp từ':'Dùng cặp từ đã chuẩn bị'}</Button></section>}
        {game.phase==='draw-first'&&<section className="spy-section"><h3>Cặp từ vừa chọn · Chỉ quản trò</h3>{game.words&&<SpyWordPreview words={game.words}/>}
          {game.setup.wordMode==='random'&&<Button variant="secondary" onClick={()=>spin('Đổi cặp từ',rerollSpyWords)}><Shuffle size={18}/>Quay lại cặp khác</Button>}
          <p>Duyệt cặp từ, rồi quay người bắt đầu để chuyển sang chia thẻ.</p>{!game.setup.allowWhiteFirst&&game.setup.counts.white>0&&<p className="small-note">Vòng đầu không chọn Kẻ Trắng nói trước.</p>}<Button onClick={()=>spin('Chọn người nói đầu',drawSpyFirst)}><Shuffle size={18}/>Quay người nói đầu</Button></section>}
        {game.phase==='deal'&&<section className="spy-section"><p><strong>{game.players.find(p=>p.id===game.starter)?.name}</strong> sẽ nói đầu tiên.</p><p>Bấm tên, đưa đúng người xem từ, rồi úp thẻ. Không đọc từ thành tiếng.</p>
          <div className="spy-player-grid">{game.players.map(p=><button type="button" key={p.id} onClick={()=>revealCard(p.id)}><strong>{p.name}</strong><small>{p.viewed?'Đã xem · Mở lại':'Chưa xem · Mở thẻ'}</small></button>)}</div>
          <p>{game.players.filter(p=>p.viewed).length}/{game.players.length} người đã xem.</p><Button disabled={game.players.some(p=>!p.viewed)} onClick={()=>action(startSpyClues)}>Bắt đầu vòng gợi ý 1</Button>
        </section>}
        {game.phase==='clues'&&<section className="spy-section"><p className="eyebrow">VÒNG GỢI Ý {game.clueRound} · TRƯỚC VOTE {game.voteRound}</p>
          <h3 className="spy-speaker">{speaker?.name}</h3><p>Đưa một gợi ý, không nói trực tiếp từ khóa.</p>
          {speaker&&<label className="spy-current-clue">Gợi ý của {speaker.name}<input aria-label={`Gợi ý của ${speaker.name}`} maxLength={240} placeholder="Ghi từ hoặc câu người này vừa nói…" value={game.clueNotes?.[game.clueRound]?.[speaker.id]??''} onChange={e=>{const old=current.current!;commit({...old,game:noteSpyClue(old.game!,speaker.id,game.clueRound,e.target.value)});}}/></label>}
          <p>{game.spoken.length}/{game.order.length} người đã nói.{game.cluesBeforeVote>1?' Còn thêm một vòng gợi ý trước khi vote.':''}</p>
          <Button onClick={()=>action(finishSpySpeaker)}>Đã nói · {game.spoken.length+1===game.order.length?'Kết thúc vòng':'Người tiếp theo'}</Button>
          {game.spoken.length===0&&<Button variant="ghost" onClick={()=>spin('Chọn lại người nói đầu',drawSpyFirst)}><Shuffle size={18}/>Quay lại người nói đầu</Button>}
          <p className="small-note">Ghi gợi ý cho bất kỳ ai trong danh sách bên dưới, theo thứ tự bạn muốn.</p>
          <ol className="spy-speaking-order">{game.order.map(id=>{const p=game.players.find(p=>p.id===id)!;return <li key={id} aria-current={speaker?.id===id?'step':undefined}><div><strong>{p.name}</strong><small>{game.spoken.includes(id)?'Đã nói':speaker?.id===id?'Đang nói':'Chờ lượt'}</small></div><input aria-label={`Ghi chú vòng ${game.clueRound} của ${p.name}`} maxLength={240} placeholder="Gợi ý đã nói…" value={game.clueNotes?.[game.clueRound]?.[id]??''} onChange={e=>{const old=current.current!;commit({...old,game:noteSpyClue(old.game!,id,game.clueRound,e.target.value)});}}/></li>;})}</ol>
          {game.eliminations.some(e=>!e.revealed)&&<p className="spy-secret-note">Người bị loại ở vote đầu đã ngừng chơi. Vai sẽ công bố sau vote thứ hai.</p>}
        </section>}
        {(game.phase==='discussion'||game.phase==='vote')&&<>
          <p>Vote {game.voteRound}: nhóm chọn {spyVoteQuota(game)} người để loại.{game.players.length>5&&game.voteRound===2?' Đây là số người chọn thêm, không tính người đã loại ở lượt đầu.':''}</p>
          <div className="spy-actions">{(['discussion','defense'] as const).map(mode=><Button key={mode} variant={game.clockMode===mode?'default':'secondary'} onClick={()=>commit({...current.current!,game:{...game,clockMode:mode,clock:spyClock(mode==='discussion'?game.setup.discussionSeconds:game.setup.defenseSeconds)}})}>{mode==='discussion'?'Đồng hồ tranh luận':'Đồng hồ biện hộ'}</Button>)}</div>
          <SpyTimer label={game.clockMode==='discussion'?'Tranh luận':'Biện hộ'} clock={game.clock} onChange={clock=>{const old=current.current!;if(old.game?.phase===game.phase)commit({...old,game:{...old.game!,clock}});}}/>
          {game.phase==='discussion'?<Button onClick={()=>action(beginSpyVote)}>Kết thúc tranh luận · Vote {game.voteRound}</Button>:<section className="spy-section">
            <p>Quản trò ghi nhận kết quả bỏ phiếu của nhóm.</p>
            <div className="spy-player-grid">{active.map(p=><button type="button" key={p.id} aria-pressed={selected.includes(p.id)} onClick={()=>setSelected(ids=>ids.includes(p.id)?ids.filter(id=>id!==p.id):spyVoteQuota(game)===1?[p.id]:ids.length<spyVoteQuota(game)?[...ids,p.id]:ids)}>{p.name}</button>)}</div>
            <p>Đã chọn {selected.length}/{spyVoteQuota(game)} người.</p><Button disabled={selected.length!==spyVoteQuota(game)} onClick={()=>action(g=>commitSpyVote(g,selected))}>Chốt loại {spyVoteQuota(game)} người{game.players.length>5&&game.voteRound===1?' · Giấu vai':''}</Button>
            <p className="small-note">Hòa phiếu: dùng đồng hồ biện hộ rồi bỏ phiếu lại giữa những người hòa. Nếu vẫn hòa, không loại ai và thêm một vòng gợi ý.</p>
            {game.players.length>5&&game.voteRound===1&&<p className="small-note">Nếu người bị loại là Kẻ Trắng, công bố vai và cho đoán từ ngay. Các vai khác vẫn được giữ kín.</p>}
            <Button variant="secondary" onClick={()=>action(tieSpyVote)}>Vẫn hòa · Thêm vòng gợi ý</Button>
          </section>}
        </>}
        {game.phase==='reveal'&&<section className="spy-section"><p>{game.players.length>5?'Đã chốt cả hai lượt. Giờ công bố vai của tất cả người bị loại.':'Công bố vai người vừa bị loại, giữ kín từ khóa.'}</p><ul className="spy-revealed">{game.eliminations.filter(e=>e.revealed).map(e=>{const p=game.players.find(p=>p.id===e.id)!;return <li key={p.id}><strong>{p.name}</strong><span>{spyRoleLabel[p.role!]} · Vote {e.round}</span></li>;})}</ul>
          {game.eliminations.some(e=>game.players.find(p=>p.id===e.id)?.role==='white'&&!game.whiteGuesses.some(guess=>guess.id===e.id))&&<p>Kẻ Trắng bị loại được đoán từ trước khi xác định phe thắng. Chưa công bố từ của Dân.</p>}
          <Button onClick={()=>action(continueSpyReveal)}>Đã công bố · Tiếp tục</Button></section>}
        {game.phase==='white-guess'&&<section className="spy-section"><h3>{guesser?.name} · Kẻ Trắng</h3><p>Một cơ hội đoán từ của Dân thường. Không nhận trợ giúp từ người khác.</p>
          <SpyTimer key={guesser?.id} label="Đoán từ" clock={game.clock} onChange={clock=>{const old=current.current!;if(old.game?.phase==='white-guess')commit({...old,game:{...old.game,clock}});}}/>
          <form onSubmit={e=>{e.preventDefault();if(guess.trim())action(g=>guessSpyWhite(g,guess));}}><label>Đáp án người chơi<input value={guess} maxLength={80} autoComplete="off" onChange={e=>setGuess(e.target.value)}/></label><Button disabled={!guess.trim()}>Chốt đáp án</Button></form>
          <Button variant="ghost" onClick={()=>action(g=>guessSpyWhite(g,''))}>Không đoán · Tính sai</Button>
        </section>}
        {game.phase==='ended'&&game.result&&<section className="spy-section"><h3 className="spy-victory">{spyWinnerName(game)} thắng</h3><p className="mod-game-recap">{spyRecap(game)}</p>
          <p>Dân thường: <strong>{game.words?.civilian}</strong> · Gián điệp: <strong>{game.words?.spy}</strong></p>
          {game.setup.scoring&&<><h3>Điểm ván này</h3><ul className="spy-revealed">{game.result.awards.map(p=><li key={p.id}><span>{p.name}</span><strong>+{p.points}</strong></li>)}</ul><p className="small-note">Đã cộng cho cả phe thắng, kể cả người bị loại. Tải lại trang không cộng lần nữa.</p></>}
          <Button onClick={prepareNext}><RotateCcw size={18}/>Chuẩn bị ván tiếp</Button></section>}
        {session.undo.length>0&&<Button variant="ghost" onClick={undo}><ArrowLeft size={18}/>Hoàn tác bước vừa chốt</Button>}
        {game.phase!=='ended'&&<Button variant="ghost" onClick={()=>{if(confirm('Hủy ván này và về chuẩn bị? Ván chưa kết thúc sẽ không được cộng điểm.'))prepareNext();}}>Hủy ván · Về chuẩn bị</Button>}
      </fieldset>
      {game.clueNotes&&Object.values(game.clueNotes).some(notes=>Object.values(notes).some(text=>text.trim()))&&<section className="spy-section"><details className="spy-clue-history"><summary>Gợi ý các vòng đã ghi</summary>{Object.entries(game.clueNotes).map(([round,notes])=><div key={round}><h3>Vòng {round}</h3><ul className="spy-revealed">{game.players.filter(p=>notes[p.id]?.trim()).map(p=><li key={p.id}><strong>{p.name}</strong><span>{notes[p.id]}</span></li>)}</ul></div>)}</details></section>}
      <section className="spy-section"><Button variant="secondary" aria-expanded={showSecrets} onClick={()=>setShowSecrets(value=>!value)}>{showSecrets?<EyeOff size={18}/>:<Eye size={18}/>} {showSecrets?'Ẩn thông tin quản trò':'Hiện thông tin riêng của quản trò'}</Button>
        {showSecrets&&<div className="spy-private-notes"><p className="eyebrow">CHỈ QUẢN TRÒ · KHÔNG ĐƯA MÀN HÌNH NÀY CHO NGƯỜI CHƠI</p>
          {game.words&&<p>Dân: {game.words.civilian} · Gián điệp: {game.words.spy}</p>}
          <ul className="spy-revealed spy-host-words">{game.players.map(p=><li key={p.id}><strong>{p.name}</strong><span className="spy-host-keyword">{!p.role?'Chưa chia vai':p.role==='white'?'Không có từ khóa':game.words?.[p.role]??'Chưa quay từ'}</span><span>{p.role?spyRoleLabel[p.role]:'Chưa chia vai'}{p.alive?'':' · Đã loại'}</span></li>)}</ul>
          <p>{game.setup.notes||'Chưa có ghi chú.'}</p><details><summary>Diễn biến</summary><ol>{game.log.map((line,index)=><li key={index}>{line}</li>)}</ol></details>
        </div>}
      </section>
      {game.phase!=='ended'&&<section className="spy-section"><h3>Người vào ván sau</h3><p className="small-note">Thêm vào nhóm và giữ nguyên ván đang chơi. Người mới nhận điểm bằng người thấp nhất nhóm.</p>
        <form className="inline-form" onSubmit={e=>{e.preventDefault();if(add(joinName))setJoinName('');}}><input aria-label="Tên người vào ván sau" maxLength={24} value={joinName} onChange={e=>setJoinName(e.target.value)}/><Button>Thêm</Button></form></section>}
    </>}
    {session&&session.setup.scoring&&<section className="spy-section"><h3><Users size={18}/> Bảng điểm của nhóm</h3><ol className="spy-scoreboard">{[...session.roster].sort((a,b)=>b.score-a.score).map(p=><li key={p.id}><span>{p.name}</span><strong>{p.score}</strong></li>)}</ol><p className="small-note">Thắng: Dân +2 · Gián điệp +8 · Kẻ Trắng +5.</p></section>}
    {game&&openPlayer&&<SpyWordCard key={openPlayer.id} game={game} player={openPlayer} onClose={seen=>{setCard(undefined);if(seen){const old=current.current!;commit({...old,game:viewSpyCard(old.game!,openPlayer.id)});}}}/>}
  </div>;
}
