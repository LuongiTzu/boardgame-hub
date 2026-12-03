import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { onlineTask } from '../../../shared/online';
import { useRoom } from '../../hooks/use-room';
import type { Session } from '../../lib/db';
import { Button } from '../ui/button';
import { OnlineSetup } from './OnlineSetup';
import { PrivateCard } from './PrivateCard';
import { bell } from '../spy/SpyTimer';
import './online.css';

type Send = (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void>;
function ActionPicker({ task, blocked, submitted, onSubmit }: {
  task: NonNullable<OnlineView['task']> & { names: OnlineView['players'] }; blocked: boolean;
  submitted?: OnlineView['choice']; onSubmit: (targets: string[], kind?: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>(submitted?.targets ?? []);
  const [kind, setKind] = useState(task.kinds?.[0]);
  return <div className="online-action"><h3>{task.label}</h3>
    {task.hint && <p>{task.hint}</p>}
    {submitted && <p role="status">Đã ghi nhận {submitted.targets.map(id => task.names.find(p => p.id === id)?.name).join(', ') || (submitted.kind === 'save' ? 'Bình cứu' : 'Bỏ lượt')}.</p>}
    {task.kinds && <label>Chọn bình thuốc<select value={kind ?? ''} onChange={e => { setKind(e.target.value); setSelected([]); }}>
      {task.kinds.map(value => <option key={value} value={value}>{value === 'save' ? 'CỨU' : 'ĐỘC'}</option>)}</select></label>}
    {kind !== 'save' && <div className="mod-targets">{task.targets.map(id => <button type="button" key={id} disabled={blocked}
      aria-pressed={selected.includes(id)} className={`target ${selected.includes(id) ? 'selected' : ''}`}
      onClick={() => setSelected(current => current.includes(id) ? current.filter(x => x !== id) : task.count === 1 ? [id] : current.length < task.count ? [...current, id] : current)}>
      {task.names.find(p => p.id === id)?.name}</button>)}</div>}
    <div className="spy-actions"><Button disabled={blocked || (kind !== 'save' && selected.length !== task.count)} onClick={() => onSubmit(kind === 'save' ? [] : selected, kind)}>Xác nhận lựa chọn</Button>
      <Button variant="secondary" disabled={blocked} onClick={() => onSubmit([], 'skip')}>Bỏ lượt / Phiếu trắng</Button></div>
  </div>;
}

function RoomClock({ room, send, blocked }: { room: OnlineView; send: Send; blocked: boolean }) {
  const [now, setNow] = useState(Date.now());
  const [duration, setDuration] = useState(room.hostSpy?.clock.duration ?? 120);
  useEffect(() => { setDuration(room.hostSpy?.clock.duration ?? (room.phase === 'day' ? 180 : 120)); }, [room.phaseId]);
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
    <p>Hết giờ vẫn chờ quản trò chốt lượt.</p>
  </section>;
}

export function OnlineRoom({ session, leave }: { session: Session; leave: () => void }) {
  const { room, status, error, busy, send, retry } = useRoom<OnlineView, OnlineCommand>(session);
  const [text, setText] = useState(''), [eliminated, setEliminated] = useState<string[]>([]);
  const [showPrivate, setShowPrivate] = useState(false), [showQR, setShowQR] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [privateResult, setPrivateResult] = useState('');
  const resultDialog = useRef<HTMLDialogElement>(null);
  const previousMessages = useRef<number | undefined>(undefined);
  const step = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.body.dataset.game = session.gameId ?? 'werewolf';
    return () => { delete document.body.dataset.game; };
  }, [session.gameId]);
  useEffect(() => { setText(''); setEliminated([]); setShowCard(false); step.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [room?.phaseId]);
  useEffect(() => {
    if (!room) return;
    if (previousMessages.current !== undefined && room.messages.length > previousMessages.current)
      setPrivateResult(room.messages.at(-1)!);
    previousMessages.current = room.messages.length;
  }, [room?.messages]);
  useEffect(() => {
    if (privateResult) resultDialog.current?.showModal();
    else resultDialog.current?.close();
  }, [privateResult]);
  useEffect(() => {
    const hide = () => { if (document.hidden) { setShowPrivate(false); setPrivateResult(''); } };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopyMessage('Đã sao chép.'); }
    catch { setCopyMessage('Hãy chọn và sao chép đường dẫn bên dưới.'); }
  };
  const link = `${location.origin}/?game=${session.gameId}&mode=multiplayer&room=${session.code}`;
  const blocked = busy || status !== 'online' || !!room?.paused;
  const names = room?.players ?? [];
  const phase = room?.phase;
  const canSpeak = phase === 'clues' && (room?.me.host || room?.speaker === room?.me.id);
  const canGuess = phase === 'white-guess' && (room?.me.host || room?.speaker === room?.me.id);
  const tally: Record<string, number> = {};
  Object.values(room?.choices ?? {}).forEach(choice => choice.targets.forEach(id => tally[id] = (tally[id] ?? 0) + 1));
  return <main className="online-room">
    <dialog ref={resultDialog} className="online-private-result" onCancel={e => { e.preventDefault(); setPrivateResult(''); }}>
      <h2>Kết quả kỹ năng</h2><p>{privateResult}</p><Button onClick={() => setPrivateResult('')}>Đã xem · Đóng</Button>
    </dialog>
    <header className="online-room-header"><h1>{session.gameId === 'spy' ? 'Kẻ gián điệp' : 'Ma Sói'}</h1>
      <p>Phòng <strong>{session.code}</strong> · <span role="status">{{ online: 'Đã kết nối', connecting: 'Đang kết nối', offline: 'Mất kết nối', invalid: 'Phiên hết hiệu lực', elsewhere: 'Đang mở ở tab khác' }[status]}</span></p>
      <div className="spy-actions"><Button variant="secondary" onClick={() => void copy(link)}>Sao chép lời mời</Button><Button variant="secondary" onClick={() => setShowQR(!showQR)}>Mã QR</Button><Button variant="ghost" onClick={leave}>Về trang chủ</Button></div>
      {showQR && <div className="online-invite"><QRCodeSVG value={link} size={180}/><p>{link}</p></div>}
      {copyMessage && <p role="status">{copyMessage}</p>}
    </header>
    {error && <p role="alert" className="notice">{error}</p>}
    {status !== 'online' && <div className="notice">Đang giữ chỗ và lượt của bạn.<Button variant="secondary" onClick={retry}>Kết nối lại</Button></div>}
    {room && <>
      <h2 ref={step} tabIndex={-1} className="online-phase">{room.phaseLabel}{room.round > 0 && ` · ${room.round}`}</h2>
      {!room.me.alive && <p className="notice">Bạn đã bị loại. Tiếp tục theo dõi ván và giữ bí mật của mình.</p>}
      {room.paused && <p role="status" className="notice">{room.pauseReason === 'host-offline' ? 'Ván đang tạm dừng vì quản trò mất kết nối.' : 'Quản trò đã tạm dừng ván.'}</p>}
      {room.me.host && !['lobby','ended'].includes(room.phase) && <Button variant="secondary" disabled={busy || status !== 'online'} onClick={() => void send({ type: room.paused ? 'resume' : 'pause' })}>{room.paused ? 'Tiếp tục ván' : 'Tạm dừng ván'}</Button>}
      {phase === 'lobby' && (room.me.host ? <OnlineSetup room={room} blocked={blocked} send={send}/> : <p>Chờ quản trò chuẩn bị và chia vai.</p>)}
      {room.secret && phase !== 'deal' && <Button variant="secondary" onClick={() => setShowCard(!showCard)}>{showCard ? 'Cất thẻ' : 'Thẻ của tôi'}</Button>}
      {room.secret && (phase === 'deal' || showCard) && <PrivateCard key={`${room.phaseId}:${room.secret.title}`} secret={room.secret} gameId={room.gameId}
        onSeen={phase === 'deal' && !names.find(p => p.id === room.me.id)?.seen ? () => { void send({ type: 'seen' }); } : undefined}/>}
      {phase === 'deal' && <section className="panel"><h3>Nhận thẻ</h3><p>{names.filter(p => !p.host && p.seen).length}/{names.length - 1} người đã xem.</p>
        {room.me.host && <>{names.filter(p => !p.host && !p.seen).map(p => <div key={p.id}><span>{p.name} · {p.online ? 'Đang kết nối' : 'Mất kết nối'}</span> <Button size="sm" disabled={blocked} variant="secondary" onClick={() => { if (confirm(`Bạn đã thông báo riêng thẻ cho ${p.name}?`)) void send({ type: 'seen', actorId: p.id }); }}>Xác nhận đã báo riêng</Button></div>)}
          <Button disabled={blocked || names.some(p => !p.host && !p.seen)} onClick={() => void send({ type: 'next' })}>Bắt đầu lượt chơi</Button></>}
      </section>}
      {phase === 'day' && <section className="panel"><div className="online-day-art"/><h3>Thông báo buổi sáng</h3><p>{room.log.filter(line => line.startsWith('Sáng ngày')).at(-1)}</p></section>}
      {room.announcements.map(line => <p className="notice" key={line}>{line}</p>)}
      {(phase === 'clues' || phase === 'white-guess') && <section className="panel"><h3>{phase === 'clues' ? 'Đang nói' : 'Đang đoán'} · {names.find(p => p.id === room.speaker)?.name}</h3>
        {(canSpeak || canGuess) && <><label>{canGuess ? 'Đoán từ của Dân' : 'Ghi lại gợi ý'}<input maxLength={canGuess ? 80 : 240} value={text} onChange={e => setText(e.target.value)}/></label>
          <Button disabled={blocked || !text.trim()} onClick={() => void send({ type: canGuess ? 'guess' : 'clue', text })}>{canGuess ? 'Chốt câu trả lời' : 'Lưu gợi ý'}</Button></>}
      </section>}
      {room.task && <ActionPicker key={room.phaseId} task={{ ...room.task, names }} submitted={room.choice}
        blocked={blocked || (phase === 'night' && room.task.label !== 'CẮN' && !!room.choice)}
        onSubmit={(targets, kind) => void send({ type: 'action', targets, kind })}/>}
      {room.messages.length > 0 && <details className="panel"><summary>Kết quả riêng của bạn</summary>{room.messages.map((message, index) => <p key={index}>{message}</p>)}</details>}
      {room.me.host && phase === 'night' && room.hostWolf && <section className="panel"><h3>Lựa chọn ban đêm</h3>
        {(room.actors ?? []).map(id => {
          const task = onlineTask({ phase: room.phase, wolf: room.hostWolf, players: names }, id);
          return <details key={`${room.phaseId}:${id}`}><summary>{names.find(p => p.id === id)?.name} · {room.choices?.[id] ? 'Đã chọn' : 'Chưa chọn'} · {names.find(p => p.id === id)?.online ? 'Online' : 'Mất kết nối'}</summary>
            {task && <ActionPicker task={{ ...task, names }} submitted={room.choices?.[id]} blocked={blocked || (task.label !== 'CẮN' && !!room.choices?.[id])}
              onSubmit={(targets, kind) => void send({ type: 'action', actorId: id, targets, kind })}/>}</details>;
        })}
      </section>}
      {room.me.host && phase === 'vote' && <section className="panel"><h3>Phiếu đã gửi</h3>
        <p>{Object.keys(room.choices ?? {}).length}/{names.filter(p => !p.host && p.alive).length} người đã gửi.</p>
        {names.filter(p => !p.host && p.alive).map(p => <details key={p.id}><summary>{p.name} · Nhận {tally[p.id] ?? 0} phiếu · {room.choices?.[p.id] ? 'Đã gửi' : 'Chưa gửi'}</summary>
          <ActionPicker task={{ label: `Nhập thay ${p.name}`, count: room.quota, targets: names.filter(n => !n.host && n.alive).map(n => n.id), names }} blocked={blocked} submitted={room.choices?.[p.id]}
            onSubmit={(targets, kind) => void send({ type: 'action', actorId: p.id, targets, kind })}/></details>)}
        {room.gameId === 'spy' && <><h3>Chọn {room.quota} người để loại</h3><div className="mod-targets">{names.filter(p => !p.host && p.alive).map(p => <button className={`target ${eliminated.includes(p.id) ? 'selected' : ''}`} aria-pressed={eliminated.includes(p.id)} key={p.id}
          onClick={() => setEliminated(old => old.includes(p.id) ? old.filter(id => id !== p.id) : old.length < room.quota ? [...old, p.id] : old)}>{p.name} · {tally[p.id] ?? 0} phiếu</button>)}</div>
          <Button disabled={blocked || eliminated.length !== room.quota} onClick={() => { if (confirm('Chốt loại những người đã chọn?')) void send({ type: 'next', targets: eliminated }); }}>Chốt người bị loại</Button>
          <Button variant="secondary" disabled={blocked} onClick={() => { if (confirm('Không loại ai và chuyển sang vòng gợi ý tiếp?')) void send({ type: 'next', targets: [] }); }}>Hòa phiếu · Không loại ai</Button></>}
      </section>}
      {room.me.host && !['lobby','deal','ended','white-guess'].includes(room.phase) && !(phase === 'vote' && room.gameId === 'spy') && <Button className="full-width" disabled={blocked}
        onClick={() => { if (['night','vote'].includes(room.phase) && !confirm('Chốt lượt? Những người chưa gửi lựa chọn sẽ bỏ lượt.')) return; void send({ type: 'next' }); }}>
        {phase === 'clues' ? 'Đã nói · Người tiếp theo' : 'Chốt lượt & tiếp tục'}</Button>}
      {!['lobby','deal','ended'].includes(room.phase) && <RoomClock room={room} send={send} blocked={blocked}/>}
      {phase === 'ended' && <section className="panel"><h2>{room.winner} chiến thắng</h2><p>{room.recap}</p>
        {room.me.host && <Button disabled={blocked} onClick={() => void send({ type: 'reset' })}>Ván mới · Giữ bảng điểm</Button>}</section>}
      <section className="panel"><h3>Trong phòng</h3><ul className="online-roster">{names.map(p => <li key={p.id}>
        <strong>{p.name}{p.id === room.me.id ? ' (bạn)' : ''}</strong><span>{p.host ? 'Quản trò' : p.alive ? 'Đang chơi' : 'Đã loại'} · {p.online ? 'Online' : 'Mất kết nối'}{p.score !== undefined && ` · ${p.score} điểm`}</span>
        {phase === 'ended' && p.role && <span>{p.role}{p.word && ` · ${p.word}`}</span>}
        {room.me.host && phase === 'lobby' && !p.host && <Button variant="ghost" size="sm" disabled={blocked} onClick={() => void send({ type: 'remove', targets: [p.id] })}>Xóa {p.name}</Button>}
      </li>)}</ul></section>
      {phase === 'reveal' && <section className="panel"><h3>Người bị loại</h3>{names.filter(p => !p.host && !p.alive).map(p => <p key={p.id}>{p.name} · {p.role ?? 'Giấu vai'}</p>)}</section>}
      {room.clueNotes && <details className="panel"><summary>Gợi ý các vòng</summary>{Object.entries(room.clueNotes).map(([round, notes]) => <div key={round}><h3>Vòng {round}</h3>{Object.entries(notes).map(([id, note]) => <p key={id}>{names.find(p => p.id === id)?.name} · {note}</p>)}</div>)}</details>}
      {room.me.host && phase !== 'lobby' && <section className="panel"><Button variant="secondary" onClick={() => setShowPrivate(!showPrivate)}>{showPrivate ? 'Ẩn thông tin quản trò' : 'Hiện thông tin riêng của quản trò'}</Button>
        {showPrivate && <><ul className="online-roster">{names.filter(p => !p.host).map(p => <li key={p.id}><strong>{p.name}</strong><span>{p.role} {p.word && `· ${p.word}`}</span></li>)}</ul>
          {room.hostWolf?.discoveries.map((line, index) => <p key={index}>{line}</p>)}</>}
        <Button variant="ghost" disabled={busy || status !== 'online'} onClick={() => { if (confirm('Hủy ván hiện tại và về phòng chờ?')) void send({ type: 'reset' }); }}>Hủy ván</Button>
      </section>}
      <details className="panel"><summary>Diễn biến</summary>{room.log.map((line, index) => <p key={index}>{line}</p>)}</details>
    </>}
    <details className="panel"><summary>Mã khôi phục riêng</summary><p>Lưu mã để nhận lại đúng chỗ khi đổi thiết bị.</p><code className="recovery-code">{session.recovery}</code><Button variant="secondary" onClick={() => void copy(session.recovery)}>Sao chép mã</Button></details>
  </main>;
}
