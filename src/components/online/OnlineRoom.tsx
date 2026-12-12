import { portraitUrl } from '../../../shared/games/werewolf-portraits';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { onlineTask } from '../../../shared/online';
import { useRoom } from '../../hooks/use-room';
import type { Session } from '../../lib/db';
import { Button } from '../ui/button';
import { OnlineSetup } from './OnlineSetup';
import { PrivateCard } from './PrivateCard';
import { MemeReactions, MemeCard } from './MemeReactions';
import { morningImage, reactionMeme } from '../../../shared/memes';
import { WolfVictory } from './WolfVictory';
import { bell } from '../spy/SpyTimer';
import { TargetEffect } from '../werewolf/TargetEffect';
import { roleThemeStyle } from '../werewolf/RoleVisual';
import { faction, slotRole, roleLabel } from '../../../shared/games/werewolf-moderator';
import { BingoAvatar, BingoAvatarPicker } from '../bingo/BingoAvatar';
import { BingoOnlineBoard } from '../bingo/BingoOnlineBoard';
import './online.css';

type Send = (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void>;
function HostClueNote({ player, position, value, blocked, send }: { player: OnlineView['players'][number]; position: number; value: string; blocked: boolean; send: Send }) {
  const [draft, setDraft] = useState<string>();
  useEffect(() => { if (draft === value) setDraft(undefined); }, [value, draft]);
  const dirty = draft !== undefined && draft !== value;
  return <div className="online-clue-row">
    <span className="online-clue-position">{position}</span><strong>{player.name}</strong>
    <label><span>Gợi ý đã nói</span><input aria-label={`Gợi ý của ${player.name}`} maxLength={240} value={draft ?? value} placeholder="Nhập hoặc cập nhật gợi ý…" onChange={event => setDraft(event.target.value)}/></label>
    <Button size="sm" disabled={blocked || !dirty} onClick={() => void send({ type: 'clue', actorId: player.id, text: draft ?? value })} aria-label={`Lưu gợi ý của ${player.name}`}>Lưu</Button>
    <small>{dirty ? 'Chưa lưu' : value ? 'Đã lưu' : 'Chưa ghi'} · {player.online ? 'Online' : 'Mất kết nối'}</small>
  </div>;
}

function ActionPicker({ task, blocked, submitted, onSubmit }: {
  task: NonNullable<OnlineView['task']> & { names: OnlineView['players']; votes?:OnlineView['votesByTarget'] }; blocked: boolean;
  submitted?: OnlineView['choice']; onSubmit: (targets: string[], kind?: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>(submitted?.targets ?? []);
  const [kind, setKind] = useState(submitted?.kind === 'skip' ? task.kinds?.[0] : submitted?.kind ?? task.kinds?.[0]);
  useEffect(() => {
    setSelected(submitted?.targets ?? []);
    setKind(submitted?.kind === 'skip' ? task.kinds?.[0] : submitted?.kind ?? task.kinds?.[0]);
  }, [submitted?.kind, submitted?.targets.join(',')]);
  const sameChoice=!!submitted&&submitted.kind===kind&&submitted.targets.length===(kind==='save'?0:selected.length)&&
    (kind==='save'||selected.every(id=>submitted.targets.includes(id)));
  return <div className="online-action mod-shell mod-flat" style={task.effectRole ? roleThemeStyle(task.effectRole) : undefined}><h3>{task.label}</h3>
    {task.hint && <p>{task.hint}</p>}
    {submitted && <p role="status">Đã ghi nhận {submitted.targets.map(id => task.names.find(p => p.id === id)?.name).join(', ') || (submitted.kind === 'save' ? 'Bình cứu' : 'Bỏ lượt')}.{(task.effectRole==='wolf'||task.label==='BỎ PHIẾU')&&' Phiếu đã gửi thành công. Đang chờ quản trò chốt lượt; bạn có thể đổi lựa chọn trước khi chốt.'}{task.effectRole && ' Hãy xem xong kết quả riêng, nhắm mắt và chờ quản trò.'}</p>}
    {task.kinds && <label>Chọn bình thuốc<select value={kind ?? ''} onChange={e => { setKind(e.target.value); setSelected([]); }}>
      {task.kinds.map(value => <option key={value} value={value}>{value === 'save' ? 'CỨU' : 'ĐỘC'}</option>)}</select></label>}
    {kind === 'save' && <div className="target selected has-target-fx online-save-target"><span>Cứu người bị Sói cắn đêm nay</span><TargetEffect role="witch" potion="save"/></div>}
    {kind !== 'save' && <div className="mod-targets">{task.targets.map(id => <button type="button" key={id} disabled={blocked}
      aria-label={task.names.find(p=>p.id===id)?.name} aria-pressed={selected.includes(id)} className={`target ${task.effectRole ? 'has-target-fx' : ''} ${selected.includes(id) ? 'selected' : ''}`}
      onClick={() => setSelected(current => current.includes(id) ? current.filter(x => x !== id) : task.count === 1 ? [id] : current.length < task.count ? [...current, id] : current)}>
      <span>{task.names.find(p => p.id === id)?.name}</span>
      {!!task.votes?.[id]?.length&&<small className="online-target-voters">{task.votes[id].map(voter=>task.names.find(p=>p.id===voter)?.name).filter(Boolean).join(', ')}</small>}
      {task.effectRole && selected.includes(id) && <TargetEffect key={`${task.effectRole}:${kind}`} role={task.effectRole} potion={kind === 'save' ? 'save' : 'poison'}/>}
      </button>)}</div>}
    <div className="spy-actions"><Button disabled={blocked || sameChoice || (kind !== 'save' && selected.length !== task.count)} onClick={() => onSubmit(kind === 'save' ? [] : selected, kind)}>Xác nhận lựa chọn</Button>
      <Button variant="secondary" disabled={blocked||submitted?.kind==='skip'} onClick={() => onSubmit([], 'skip')}>Bỏ lượt / Phiếu trắng</Button></div>
  </div>;
}

function HostChoiceSummary({ room }: { room: OnlineView }) {
  const ids = room.phase === 'night' ? room.actors ?? [] : room.players.filter(p => !p.host && p.alive).map(p => p.id);
  const voters = room.players.filter(p => ids.includes(p.id));
  const choices = room.choices ?? {};
  const received = voters.filter(p => choices[p.id]).length;
  const offline = voters.filter(p => !p.online).length;
  const blank = voters.filter(p => choices[p.id]?.kind === 'skip').length;
  const targets = new Set(ids.flatMap(id => onlineTask({ phase: room.phase, players: room.players, wolf: room.hostWolf, spy: room.hostSpy }, id)?.targets ?? []));
  const tally: Record<string, number> = {};
  voters.forEach(p => choices[p.id]?.targets.forEach(id => tally[id] = (tally[id] ?? 0) + 1));
  const ranked = room.players.filter(p => targets.has(p.id)).sort((a, b) => (tally[b.id] ?? 0) - (tally[a.id] ?? 0));
  const maximum = Math.max(0, ...Object.values(tally));
  const wolves = room.phase === 'night' && room.hostWolf && slotRole(room.hostWolf) === 'wolf';
  return <div className="online-choice-summary" aria-label="Tổng hợp lựa chọn">
    <p className="online-choice-stats"><strong>{received}/{voters.length} đã gửi</strong><span>{voters.length - received} chưa gửi</span><span>{offline} mất kết nối</span><span>{blank} bỏ lượt</span></p>
    <ul className="online-vote-tally">{ranked.map(p => <li key={p.id} className={maximum > 0 && tally[p.id] === maximum ? 'leading' : ''}><span>{p.name}</span><strong>{tally[p.id] ?? 0} phiếu</strong></li>)}</ul>
    {wolves && <p className="small-note">Chốt theo số phiếu đã gửi. Hòa cao nhất: chọn ngẫu nhiên trong nhóm đồng phiếu. Chưa gửi hoặc bỏ lượt không tính phiếu. Không có mục tiêu: bỏ lượt.</p>}
  </div>;
}

function WerewolfHistory({ room }: { room: OnlineView }) {
  const groups: { title: string; lines: string[] }[] = [];
  const roleFor = (name: string) => {
    const player = room.players.find(p => p.name === name.trim());
    return player?.role ? `${player.name} (${player.role})` : name.trim();
  };
  const add = (title: string, line: string) => {
    if (groups.at(-1)?.title !== title) groups.push({ title, lines: [] });
    groups.at(-1)!.lines.push(line);
  };
  let title = 'Đêm 1';
  for (const line of room.log) {
    if (line === 'Quản trò đã chia vai.' || line.startsWith('Đêm 1: gọi vai')) continue;
    const night = /^Đêm (\d+): (.+)$/.exec(line);
    const morning = /^Sáng ngày (\d+): (.+)$/.exec(line);
    if (night) { title = `Đêm ${night[1]}`; add(title, night[2]); continue; }
    if (morning) {
      title = `Sáng ngày ${morning[1]}`;
      const deaths = morning[2].match(/^(.+) đã chết\.$/);
      add(title, deaths ? `${deaths[1].split(', ').map(roleFor).join(', ')} đã chết.` : morning[2]);
      continue;
    }
    if (room.players.some(p => line === `${p.name} đã chết.`)) continue;
    const survivors = /^Còn sống sau (?:đêm|bỏ phiếu ngày) \d+: (.+)\.$/.exec(line);
    if (survivors) { add(title, `Còn sống: ${survivors[1].split(', ').map(roleFor).join(', ')}.`); continue; }
    const hanged = room.players.find(p => line === `${p.name} bị treo cổ.`);
    if (hanged) { add(title, `${roleFor(hanged.name)} bị treo cổ.`); continue; }
    if (line.startsWith('Hủy treo cổ:')) { add(title, 'Không ai bị treo cổ.'); continue; }
    add(title, line);
  }
  return <details className="panel online-history"><summary>Diễn biến</summary>{groups.map(group =>
    <section key={`${group.title}:${groups.indexOf(group)}`}><h3>{group.title}</h3><ul>{group.lines.map((line,index) => <li key={index}>{line}</li>)}</ul></section>)}</details>;
}

function RoomClock({ room, send, blocked }: { room: OnlineView; send: Send; blocked: boolean }) {
  const [now, setNow] = useState(Date.now());
  const [duration, setDuration] = useState(room.hostSpy?.clock.duration ?? (room.gameId === 'bingo' ? 90 : 120));
  useEffect(() => { setDuration(room.hostSpy?.clock.duration ?? (room.phase === 'day' ? 180 : room.gameId === 'bingo' ? 90 : 120)); }, [room.phaseId]);
  const offset = useRef(0), previous = useRef<number | undefined>(undefined);
  const audio = useRef<AudioContext | undefined>(undefined);
  const [sound, setSound] = useState(false);
  const enableSound = () => {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().then(() => setSound(true)).catch(() => setSound(false));
    } catch { setSound(false); }
  };
  useEffect(() => () => { void audio.current?.close(); }, []);
  useEffect(() => { offset.current = room.serverTime - Date.now(); }, [room.serverTime]);
  useEffect(() => { const interval = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(interval); }, []);
  const seconds = Math.max(0, Math.ceil((room.paused ? room.remainingMs : room.deadline ? room.deadline - now - offset.current : 0) / 1000));
  useEffect(() => {
    if (previous.current && seconds === 0 && room.deadline) {
      navigator.vibrate?.([200, 100, 200]);
      if (audio.current?.state === 'running') bell(audio.current);
    }
    previous.current = seconds;
  }, [seconds, room.deadline]);
  return <section className="online-clock"><div role="timer">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</div>
    {room.me.host && <><label>Thời gian (giây)<input type="number" min={1} max={3600} value={duration} onChange={e => setDuration(Number(e.target.value))}/></label>
      <div className="spy-actions"><Button disabled={blocked || duration < 1 || duration > 3600} onClick={() => { enableSound(); void send({ type: 'timer', seconds: duration }); }}>Bắt đầu đếm giờ</Button>
        <Button variant="secondary" disabled={blocked} onClick={() => void send({ type: 'timer', seconds: 0 })}>Reset</Button></div></>}
    {!sound && <Button variant="ghost" onClick={enableSound}>Bật chuông trên máy này</Button>}
    <p>Đồng hồ chỉ nhắc thời gian. Hết giờ không tự bỏ lượt; quản trò có thể gia hạn hoặc dùng nút kết thúc bước bên dưới.</p>
  </section>;
}

export function OnlineRoom({ session, leave }: { session: Session; leave: () => void }) {
  const { room, status, error, busy, send, retry } = useRoom<OnlineView, OnlineCommand>(session);
  const [text, setText] = useState(''), [eliminated, setEliminated] = useState<string[]>([]);
  const [showPrivate, setShowPrivate] = useState(false), [showQR, setShowQR] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [showVoteResult, setShowVoteResult] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [privateResult, setPrivateResult] = useState('');
  const [privateResultCount,setPrivateResultCount]=useState(0);
  const [wolfOverride, setWolfOverride] = useState<string[]>([]);
  const [spyVoteCount, setSpyVoteCount] = useState(1);
  const resultDialog = useRef<HTMLDialogElement>(null);
  const previousMessages = useRef<number | undefined>(undefined);
  const step = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setSpyVoteCount(current => Math.min(Math.max(1, current), Math.max(1, room?.spyVoteCapacity ?? 1)));
  }, [room?.phaseId, room?.spyVoteCapacity]);
  useEffect(() => {
    document.body.dataset.game = session.gameId ?? 'werewolf';
    return () => { delete document.body.dataset.game; };
  }, [session.gameId]);
  useEffect(() => { setText(''); setEliminated([]); setWolfOverride([]); setShowCard(false); setPrivateResult(''); resultDialog.current?.close(); step.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [room?.phaseId]);
  useEffect(() => {
    if (!room?.voteOutcome) { setShowVoteResult(false); return; }
    setShowVoteResult(true);
    const timer = window.setTimeout(() => setShowVoteResult(false), 6000);
    return () => window.clearTimeout(timer);
  }, [room?.code, room?.voteOutcome?.day, room?.voteOutcome?.text]);
  useEffect(() => {
    if (!room) return;
    if (previousMessages.current !== undefined && room.messages.length > previousMessages.current && (room.gameId !== 'werewolf' || (room.phase === 'night' && room.task)))
      setPrivateResult(room.messages.at(-1)!);
    previousMessages.current = room.messages.length;
    setPrivateResultCount(room.messages.length);
  }, [room?.messages]);
  useEffect(() => {
    if (privateResult&&!document.hidden) resultDialog.current?.showModal();
    else resultDialog.current?.close();
  }, [privateResult]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) { setShowPrivate(false); setShowCard(false); resultDialog.current?.close(); }
      else if(privateResult)resultDialog.current?.showModal();
    };
    const blur=()=>{setShowCard(false);setShowPrivate(false);resultDialog.current?.close();};
    window.addEventListener('blur',blur);document.addEventListener('visibilitychange', hide);
    return () => {window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange', hide);};
  }, [privateResult]);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopyMessage('Đã sao chép.'); }
    catch { setCopyMessage('Hãy chọn và sao chép đường dẫn bên dưới.'); }
  };
  const link = `${location.origin}/?game=${session.gameId}&mode=multiplayer&room=${session.code}`;
  const blocked = busy || status !== 'online' || !!room?.paused;
  const names = room?.players ?? [];
  const dealPlayers = room?.gameId === 'bingo' && room.bingo
    ? names.filter(player => room.bingo?.players.some(bingoPlayer => bingoPlayer.id === player.id))
    : names.filter(player => !player.host);
  const phase = room?.phase;
  const wolfTurn = phase === 'night' && room?.hostWolf && slotRole(room.hostWolf) === 'wolf';
  const wolfTargets = wolfTurn ? [...new Set((room.actors ?? []).flatMap(id => onlineTask({ phase: room.phase, wolf: room.hostWolf, players: names }, id)?.targets ?? []))] : [];
  const transition=room?.nightTransition;
  const deadHolders = transition?.currentDead && room?.hostWolf ? room.hostWolf.players.filter(player => !player.alive && (transition.current === 'wolf' ? faction(room.hostWolf!, player) === 'wolf' : player.role === transition.current)) : [];
  const nextDestination=transition?.next ? `Gọi ${roleLabel[transition.next]}${transition.nextDead ? ' (đã chết)' : ''}` : 'Công bố buổi sáng';
  const nextNightLabel=transition ? `${transition.currentDead ? 'Gọi vai tiếp theo' : transition.current==='wolf'?'Chốt phiếu Sói':`${roleLabel[transition.current]} đã nhắm mắt`} · ${nextDestination}` : '';
  const confirmNight=()=>{
    if (transition?.currentDead) return true;
    const pending=room?.players.filter(p=>room.actors?.includes(p.id)&&!room.choices?.[p.id]).map(p=>p.name)??[];
    const note=pending.length?`${pending.join(', ')} chưa gửi. Bỏ lượt những người này và ${nextDestination.toLocaleLowerCase('vi')}?`:`Đã nhắc ${transition?roleLabel[transition.current]:'người chơi'} nhắm mắt. ${nextDestination}?`;
    return confirm(note+(wolfTurn?' Phiếu Sói hòa cao nhất sẽ chọn ngẫu nhiên.':''));
  };
  const canSpeak = phase === 'clues' && (room?.me.host || room?.speaker === room?.me.id);
  const canGuess = phase === 'white-guess' && (room?.me.host || room?.speaker === room?.me.id);
  const tally: Record<string, number> = {};
  Object.values(room?.choices ?? {}).forEach(choice => choice.targets.forEach(id => tally[id] = (tally[id] ?? 0) + 1));
  const roster = room && (<section className="panel online-room-roster"><h3>Trong phòng</h3>{phase === 'lobby' && <p>{names.filter(p => !p.host).length}/20 người chơi · 1 quản trò</p>}<ul className="online-roster">{names.map(p => <li key={p.id}>
        {room.gameId === 'bingo' && !p.host && <BingoAvatar id={p.avatarId ?? room.bingo?.players.find(item => item.id === p.id)?.avatarId} name={p.name}/>}
        <div className="online-roster-person"><strong>{p.name}{p.id === room.me.id ? ' (bạn)' : ''}</strong><span>{p.host ? 'Quản trò' : room.gameId === 'bingo' && room.bingo && !room.bingo.players.some(player => player.id === p.id) ? 'Đang xem' : phase === 'lobby' ? 'Đã vào phòng' : p.alive ? 'Đang chơi' : 'Đã loại'} · {p.online ? 'Online' : 'Mất kết nối'}{room.gameId === 'spy' && p.score !== undefined && ` · ${p.score} điểm`}</span></div>
        {phase === 'ended' && p.role && <span>{p.role}{p.word && ` · ${p.word}`}</span>}
        {room.me.host && phase === 'lobby' && !p.host && <Button variant="ghost" size="sm" aria-label={`Xóa ${p.name}`} title={`Xóa ${p.name} khỏi phòng`} disabled={blocked} onClick={() => void send({ type: 'remove', targets: [p.id] })}>×</Button>}
      </li>)}</ul></section>);
  return <main className="online-room" data-private-result-count={privateResultCount} data-private-result-pending={!!privateResult}>
    <dialog ref={resultDialog} className="online-private-result" onCancel={e => { e.preventDefault(); setPrivateResult(''); }}>
      <h2>Kết quả kỹ năng</h2><p>{privateResult}</p><Button onClick={() => setPrivateResult('')}>Đã xem · Đóng</Button>
    </dialog>
    <header className="online-room-header"><h1>{session.gameId === 'spy' ? 'Kẻ gián điệp' : session.gameId === 'bingo' ? 'Bingo – Thật hay Xạo' : 'Ma Sói'}</h1>
      <p>Phòng <strong>{session.code}</strong> · <span role="status">{{ online: 'Đã kết nối', connecting: 'Đang kết nối', offline: 'Mất kết nối', invalid: 'Phiên hết hiệu lực', elsewhere: 'Đang mở ở tab khác' }[status]}</span></p>
      <div className="spy-actions"><Button variant="secondary" onClick={() => void copy(link)}>Sao chép lời mời</Button><Button variant="secondary" onClick={() => setShowQR(!showQR)}>Mã QR</Button><Button variant="ghost" onClick={leave}>Về trang chủ</Button></div>
      {showQR && <div className="online-invite"><QRCodeSVG value={link} size={180}/><p>{link}</p></div>}
      {copyMessage && <p role="status">{copyMessage}</p>}
    </header>
    {error && <p role="alert" className="notice">{error}</p>}
    {status !== 'online' && <div className="notice">Đang giữ chỗ và lượt của bạn.<Button variant="secondary" onClick={retry}>Kết nối lại</Button></div>}
    {room && <>
      <h2 ref={step} tabIndex={-1} className="online-phase">{room.phaseLabel}{room.round > 0 && ` · ${room.round}`}</h2>
      {room.voteOutcome && showVoteResult && <section className="online-vote-popup" aria-label="Kết quả treo cổ" role="status">
        <Button className="online-vote-popup-close" variant="ghost" size="sm" aria-label="Đóng kết quả treo cổ" onClick={() => setShowVoteResult(false)}>×</Button>
        <h3>Kết quả bỏ phiếu · Ngày {room.voteOutcome.day}</h3>
        <p><strong>{room.voteOutcome.text}</strong></p><p className="small-note">Phiếu trắng: {room.voteOutcome.blank}.</p>
        {room.voteOutcome.eliminated && room.memes?.enabled !== false && <MemeCard memeId="meme-19" caption="Tôi còn chưa kịp giải thích…" kind="eliminated"/>}
      </section>}
      {room.gameId === 'werewolf' && <MemeReactions room={room} blocked={busy || status !== 'online'} send={send}/>}
      {room.gameId !== 'werewolf' && !room.me.alive && <p className="notice">Bạn đã bị loại. Tiếp tục theo dõi ván và giữ bí mật của mình.</p>}
      {room.paused && <p role="status" className="notice">{room.pauseReason === 'host-offline' ? 'Ván đang tạm dừng vì quản trò mất kết nối.' : 'Quản trò đã tạm dừng ván.'}</p>}
      {room.me.host && !['lobby','ended'].includes(room.phase) && <Button variant="secondary" disabled={busy || status !== 'online'} onClick={() => void send({ type: room.paused ? 'resume' : 'pause' })}>{room.paused ? 'Tiếp tục ván' : 'Tạm dừng ván'}</Button>}
      {phase === 'lobby' && <div className="online-lobby-layout"><aside>{roster}</aside><div>{room.me.host ? <OnlineSetup room={room} blocked={blocked} send={send}/> : room.gameId === 'bingo'
        ? <BingoAvatarPicker value={room.me.avatarId} disabled={blocked} onChange={memeId => void send({ type: 'bingo-avatar', memeId })}/>
        : <p>Chờ quản trò chuẩn bị và chia vai.</p>}</div></div>}
      {room.secret && phase !== 'deal' && <Button variant="secondary" onClick={() => setShowCard(!showCard)}>{showCard ? 'Cất thẻ' : 'Thẻ của tôi'}</Button>}
      {room.secret && (phase === 'deal' || showCard) && <PrivateCard key={`${room.phaseId}:${room.secret.title}`} secret={room.secret} gameId={room.gameId}
        onSeen={phase === 'deal' && !names.find(p => p.id === room.me.id)?.seen ? () => { void send({ type: 'seen' }); } : undefined}/>}
      {phase === 'deal' && <section className="panel"><h3>Nhận thẻ</h3><p>{dealPlayers.filter(p => p.seen).length}/{dealPlayers.length} người đã xem.</p>
        {room.me.host && <>{dealPlayers.filter(p => !p.seen).map(p => <div key={p.id}><span>{p.name} · {p.online ? 'Đang kết nối' : 'Mất kết nối'}</span> <Button size="sm" disabled={blocked} variant="secondary" onClick={() => { if (confirm(`Bạn đã thông báo riêng thẻ cho ${p.name}?`)) void send({ type: 'seen', actorId: p.id }); }}>Xác nhận đã báo riêng</Button></div>)}
          {!dealPlayers.some(p => !p.seen) && room.spyFlexible && <label>Số lượt gợi ý tối đa<select aria-label="Số lượt gợi ý tối đa" disabled={blocked} value={room.clueRoundLimit} onChange={event => void send({ type: 'clue-limit', spyClueRoundLimit: Number(event.target.value) as 1|2|3 })}>
            {[1,2,3].map(round => <option key={round} value={round}>{round} lượt</option>)}</select></label>}
          <Button disabled={blocked || dealPlayers.some(p => !p.seen)} onClick={() => void send({ type: 'next' })}>Bắt đầu lượt chơi</Button></>}
      </section>}
      {room.gameId === 'bingo' && room.bingo && phase !== 'lobby' && <BingoOnlineBoard key={room.bingo.id} room={room} blocked={blocked} send={send}/>}
      {(phase === 'day' || (phase === 'ended' && room.morning)) && <section className="panel" aria-label="Thông báo buổi sáng"><div className="online-day-art" style={{backgroundImage:`url("${morningImage(room.memes?.enabled === false ? 0 : room.morning?.deaths ?? 0)}")`}}/><h3>Thông báo buổi sáng</h3><p>{room.morning?.text ?? room.log.filter(line => line.startsWith('Sáng ngày')).at(-1)}</p></section>}
      {room.announcements.map(line => <p className="notice" key={line}>{line}</p>)}
      {(phase === 'clues' || phase === 'white-guess') && <section className="panel"><h3>{phase === 'clues' ? 'Đang nói' : 'Đang đoán'} · {names.find(p => p.id === room.speaker)?.name}</h3>
        {((canSpeak && !room.me.host) || canGuess) && <><label>{canGuess ? 'Đoán từ của Dân' : 'Ghi lại gợi ý'}<input maxLength={canGuess ? 80 : 240} value={text} onChange={e => setText(e.target.value)}/></label>
          <Button disabled={blocked || !text.trim()} onClick={() => void send({ type: canGuess ? 'guess' : 'clue', text })}>{canGuess ? 'Chốt câu trả lời' : 'Lưu gợi ý'}</Button></>}
        {phase === 'clues' && room.me.host && <div className="online-clue-notes"><p>Gợi ý vòng {room.round} · xếp theo thứ tự nói. Lưu lại để tiện đối chiếu.</p>
          <div className="online-clue-table">{names.filter(p => !p.host && p.alive)
            .sort((a,b)=>(room.hostSpy?.order.indexOf(a.id)??0)-(room.hostSpy?.order.indexOf(b.id)??0))
            .map((p,index)=><HostClueNote key={`${room.round}:${p.id}`} player={p} position={index+1} value={room.clueNotes?.[room.round]?.[p.id] ?? ''} blocked={blocked} send={send}/>)}</div></div>}
      </section>}
      {phase === 'discussion' && room.gameId === 'spy' && room.spyFlexible && <section className="panel spy-round-controls">
        <h3>Gợi ý và bỏ phiếu</h3>
        <p>Đã hoàn tất {room.clueRoundsCompleted}/{room.clueRoundLimit} lượt gợi ý · đã loại {room.spyEliminationsUsed}/{room.spyMaxEliminations} người tối đa.</p>
        {room.me.host ? <div className="spy-actions">
          <label>Số lượt gợi ý tối đa<select aria-label="Số lượt gợi ý tối đa" disabled={blocked} value={room.clueRoundLimit} onChange={event => void send({ type: 'clue-limit', spyClueRoundLimit: Number(event.target.value) as 1|2|3 })}>
            {[room.round, ...[1,2,3].filter(round => round > room.round)].map(round => <option key={round} value={round}>{round} lượt</option>)}</select></label>
          {room.canStartClueRound && <Button variant="secondary" disabled={blocked} onClick={() => void send({ type: 'next', spyAction: 'clues' })}>Bắt đầu lượt gợi ý {room.round + 1}</Button>}
          {room.clueRoundsCompleted > 0 && room.spyVoteCapacity > 0 && <>
            <label>Số người cần loại<select aria-label="Số người cần loại" disabled={blocked} value={spyVoteCount} onChange={event => setSpyVoteCount(Number(event.target.value))}>
              {Array.from({ length: room.spyVoteCapacity }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count} người</option>)}
            </select></label>
            <Button disabled={blocked} onClick={() => void send({ type: 'next', spyAction: 'vote', spyVoteCount })}>Mở bỏ phiếu · tối đa {room.spyVoteCapacity} người</Button>
          </>}
        </div> : <p>Chờ quản trò chọn lượt gợi ý tiếp theo hoặc mở bỏ phiếu.</p>}
      </section>}
      {room.task && <ActionPicker key={`action:${room.phaseId}`} task={{ ...room.task, names, votes:room.votesByTarget }} submitted={room.choice}
        blocked={blocked || (phase === 'night' && room.task.label !== 'CẮN' && !!room.choice)}
        onSubmit={(targets, kind) => void send({ type: 'action', targets, kind })}/>}
      {room.gameId === 'werewolf' && phase === 'vote' && room.me.alive && !room.me.host && room.choice && room.memes?.enabled !== false && <MemeCard key={`waiting:${room.phaseId}`} memeId={reactionMeme(`${room.code}:${room.phaseId}:${room.me.id}`)} caption="Đã chốt niềm tin. Chờ quản trò chốt phiếu." kind="waiting"/>}
      {room.gameId !== 'werewolf' && room.messages.length > 0 && <details className="panel"><summary>Kết quả riêng của bạn</summary>{room.messages.map((message, index) => <p key={index}>{message}</p>)}</details>}
      {room.me.host && phase === 'night' && room.hostWolf && <section className="panel"><h3>Lựa chọn ban đêm</h3>
        {transition?.currentDead ? <div className="online-dead-turn" role="status"><img src={portraitUrl(transition.current)} alt=""/><div><small>LƯỢT GỌI VAI</small><h4>{roleLabel[transition.current]}</h4><strong>ĐÃ CHẾT · {deadHolders.map(player => player.name).join(', ') || roleLabel[transition.current]}</strong><p>Không thể dùng kỹ năng. Quản trò vẫn gọi tên vai, rồi chuyển lượt.</p></div></div> : transition && <p className="small-note">Lượt hiện tại: {roleLabel[transition.current]}. Nhắc vai này nhắm mắt trước khi chuyển. Người chơi xác nhận hoặc bỏ lượt vẫn chờ quản trò gọi vai tiếp theo.</p>}
        {!room.nightTransition?.currentDead && <HostChoiceSummary room={room}/>}
        {(room.actors ?? []).map(id => {
          const task = onlineTask({ phase: room.phase, wolf: room.hostWolf, players: names }, id);
          const choice = room.choices?.[id];
          const picked = choice ? choice.kind === 'skip' ? 'Bỏ lượt' : choice.kind === 'save' ? 'Bình cứu' : choice.targets.map(target => names.find(p => p.id === target)?.name).join(', ') : 'Chưa chọn';
          return <details key={`${room.phaseId}:${id}`}><summary>{names.find(p => p.id === id)?.name} → {picked} · {names.find(p => p.id === id)?.online ? 'Online' : 'Mất kết nối'}</summary>
            {task && <ActionPicker task={{ ...task, names, votes:room.votesByTarget }} submitted={room.choices?.[id]} blocked={blocked || (task.label !== 'CẮN' && !!room.choices?.[id])}
              onSubmit={(targets, kind) => void send({ type: 'action', actorId: id, targets, kind })}/>}</details>;
        })}
        {wolfTurn && !transition?.currentDead && <details className="online-host-override"><summary>Quản trò chọn mục tiêu khác / bỏ lượt</summary>
          <div className="online-action mod-shell mod-flat"><div className="mod-targets">{wolfTargets.map(id => <button type="button" key={id} disabled={blocked} className={`target has-target-fx ${wolfOverride.includes(id) ? 'selected' : ''}`} aria-pressed={wolfOverride.includes(id)} onClick={() => setWolfOverride(old => old.includes(id) ? [] : [id])}><span>{names.find(p => p.id === id)?.name}</span>{wolfOverride.includes(id) && <TargetEffect role="wolf"/>}</button>)}</div></div>
          <div className="spy-actions"><Button disabled={blocked || wolfOverride.length !== 1} onClick={() => { if (confirm(`Chốt cắn người quản trò chọn thay cho kết quả phiếu? ${nextDestination}.`) && confirmNight()) void send({ type: 'next', targets: wolfOverride }); }}>Chốt mục tiêu quản trò chọn · {nextDestination}</Button>
          <Button variant="secondary" disabled={blocked} onClick={() => { if (confirm(`Bỏ lượt cắn đêm này? Nhắc Sói nhắm mắt rồi ${nextDestination.toLocaleLowerCase('vi')}.`)) void send({ type: 'next', targets: [] }); }}>Không cắn · {nextDestination}</Button></div>
        </details>}
      </section>}
      {room.me.host && phase === 'vote' && <section className="panel"><h3>Phiếu đã gửi</h3>
        <HostChoiceSummary room={room}/>
        {names.filter(p => !p.host && p.alive).map(p => <details key={p.id}><summary>{p.name} · Nhận {tally[p.id] ?? 0} phiếu · {room.choices?.[p.id] ? 'Đã gửi' : 'Chưa gửi'} · {p.online ? 'Online' : 'Mất kết nối'}</summary>
          <ActionPicker task={{ ...onlineTask({ phase: room.phase, players: names, wolf: room.hostWolf, spy: room.hostSpy }, p.id)!, label: `Nhập thay ${p.name}`, names }} blocked={blocked} submitted={room.choices?.[p.id]}
            onSubmit={(targets, kind) => void send({ type: 'action', actorId: p.id, targets, kind })}/></details>)}
        {room.gameId === 'spy' && <><h3>Chọn {room.quota} người để loại</h3><div className="mod-targets">{names.filter(p => !p.host && p.alive).map(p => <button className={`target ${eliminated.includes(p.id) ? 'selected' : ''}`} aria-pressed={eliminated.includes(p.id)} key={p.id}
          onClick={() => setEliminated(old => old.includes(p.id) ? old.filter(id => id !== p.id) : old.length < room.quota ? [...old, p.id] : old)}>{p.name} · {tally[p.id] ?? 0} phiếu</button>)}</div>
          <Button disabled={blocked || eliminated.length !== room.quota} onClick={() => { if (confirm('Chốt loại những người đã chọn?')) void send({ type: 'next', targets: eliminated }); }}>Chốt người bị loại</Button>
          <Button variant="secondary" disabled={blocked} onClick={() => { if (confirm('Không loại ai và chuyển sang vòng gợi ý tiếp?')) void send({ type: 'next', targets: [] }); }}>Hòa phiếu · Không loại ai</Button></>}
      </section>}
      {room.me.host && !['lobby','deal','ended','white-guess'].includes(room.phase) && room.gameId !== 'bingo' && !(phase === 'vote' && room.gameId === 'spy') && !(phase === 'discussion' && room.gameId === 'spy' && room.spyFlexible) && <Button className="full-width" disabled={blocked}
        data-testid="advance-phase" onClick={() => { if (room.phase==='night' ? !confirmNight() : room.phase==='vote' && !confirm('Chốt phiếu? Những người chưa gửi sẽ bỏ lượt.')) return; void send({ type: 'next' }); }}>
        {phase === 'clues' ? 'Bỏ lượt nói · Người tiếp theo' : phase==='night' ? nextNightLabel : phase==='vote' ? 'Chốt phiếu · Công bố kết quả' : phase==='deal' ? 'Tất cả đã xem thẻ · Bắt đầu chơi' : phase==='day'||phase==='discussion' ? 'Kết thúc thảo luận · Mở bỏ phiếu' : 'Hoàn tất công bố · Tiếp tục ván'}</Button>}
      {!['lobby','deal','ended'].includes(room.phase) && <RoomClock room={room} send={send} blocked={blocked}/>}
      {phase === 'ended' && <section className="panel online-victory"><h2>{room.winner === 'Chưa có ai' ? 'Hết giờ · Chưa có người thắng' : `${room.winner} chiến thắng`}</h2><p>{room.recap}</p>
        {room.gameId === 'werewolf' && room.winner === 'Phe Sói' && room.memes?.enabled !== false && <WolfVictory key={room.phaseId} eventId={`${room.code}:${room.phaseId}`}/>}
        {room.gameId === 'werewolf' && room.winner !== 'Phe Sói' && room.memes?.enabled !== false && <MemeCard memeId={reactionMeme(`${room.code}:${room.phaseId}:ended`)} caption="Ván này toàn cao thủ." kind="ended"/>}
        {room.me.host && <Button disabled={blocked} onClick={() => void send({ type: 'reset' })}>Ván mới · Giữ bảng điểm</Button>}</section>}
      {phase !== 'lobby' && roster}

      {phase === 'reveal' && <section className="panel"><h3>Người bị loại</h3>{names.filter(p => !p.host && !p.alive).map(p => <p key={p.id}>{p.name} · {p.role ?? 'Giấu vai'}</p>)}</section>}
      {room.clueNotes && <details className="panel spy-clue-history"><summary>Lịch sử gợi ý</summary>{Object.entries(room.clueNotes).sort(([a],[b])=>Number(a)-Number(b)).map(([round, notes]) => <section key={round}><h3>Vòng {round}</h3><div>{Object.entries(notes).map(([id, note]) => <article key={id}><strong>{names.find(p => p.id === id)?.name ?? 'Người chơi'}</strong><p>{note || 'Chưa ghi gợi ý'}</p></article>)}</div></section>)}</details>}
      {room.me.host && phase !== 'lobby' && <section className="panel"><Button variant="secondary" onClick={() => setShowPrivate(!showPrivate)}>{showPrivate ? 'Ẩn thông tin quản trò' : 'Hiện thông tin riêng của quản trò'}</Button>
        {showPrivate && <><ul className="online-roster">{names.filter(p => !p.host).map(p => <li key={p.id}><strong>{p.name}</strong>{room.gameId === 'bingo' ? <span>{room.hostBingo?.players.find(b => b.id === p.id)?.hints.join(' · ')}</span> : <span>{p.role} · {(room.hostWolf?.players.find(w=>w.id===p.id)?.alive ?? p.alive) ? 'Còn sống' : 'Đã chết'} {p.word && `· ${p.word}`}</span>}</li>)}</ul>
          {room.hostWolf?.discoveries.map((line, index) => <p key={index}>{line}</p>)}</>}
        <Button variant="ghost" disabled={busy || status !== 'online'} onClick={() => { if (confirm('Hủy ván hiện tại và về phòng chờ?')) void send({ type: 'reset' }); }}>Hủy ván</Button>
      </section>}
      {room.gameId === 'werewolf' ? <WerewolfHistory room={room}/> : <details className="panel"><summary>Diễn biến</summary>{room.log.map((line, index) => <p key={index}>{line}</p>)}</details>}
    </>}
    <details className="panel"><summary>Mã khôi phục riêng</summary><p>Lưu mã để nhận lại đúng chỗ khi đổi thiết bị.</p><code className="recovery-code">{session.recovery}</code><Button variant="secondary" onClick={() => void copy(session.recovery)}>Sao chép mã</Button></details>
  </main>;
}
