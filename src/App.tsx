import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { QRCodeSVG } from 'qrcode.react';
import { CircleHelp, Copy, Dice5, Download, Eye, EyeOff, History, Home, LoaderCircle, LockKeyhole, LogOut, Minus, Moon, Pause, Play, Plus, Radio, RotateCcw, Shield, Skull, Sparkles, Sun, Timer, Users, WifiOff, X } from 'lucide-react';
import { Button } from './components/ui/button';
import { GameHub } from './components/GameHub';
import { OnlineRoom } from './components/online/OnlineRoom';
import { gameById, type GameDefinition } from '../shared/catalog';
import { db, type HistoryItem, type LocalScore, type Session } from './lib/db';
import { api, ApiError } from './lib/api';
import { useRoom } from './hooks/use-room';
import { roleNames, type RoomView } from '../shared/game';

const ArenaRoom = lazy(() => import('./arena/ArenaRoom'));
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
function Notice({ children, kind = 'warning' }: { children: ReactNode; kind?: 'warning' | 'success' }) { return <div className={`notice ${kind}`} role="status">{children}</div>; }
async function copy(text: string, success: (value: string) => void) {
  try { await navigator.clipboard.writeText(text); success('Đã sao chép.'); }
  catch { success('Không sao chép được. Bạn có thể chọn và sao chép nội dung đang hiển thị.'); }
}
export function App() {
  const [tab, setTab] = useState<'home' | 'tools' | 'history'>('home');
  const [hubKey, setHubKey] = useState(0);
  const [session, setSession] = useState<Session>(); const [saved, setSaved] = useState<Session[]>([]);
  const [install, setInstall] = useState<InstallEvent>(); const [installHelp, setInstallHelp] = useState(false);
  const [storageError, setStorageError] = useState('');
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();
  const refreshSaved = () => db.sessions.orderBy('savedAt').reverse().toArray().then(setSaved).catch(() => setStorageError('Không truy cập được bộ nhớ thiết bị. Hãy cho phép lưu dữ liệu để giữ phiên chơi.'));
  useEffect(() => {
    void refreshSaved().then(async () => {
      const roomCode = new URLSearchParams(location.search).get('room')?.toUpperCase();
      if (roomCode) { const found = await db.sessions.get(roomCode); if (found) setSession(found); }
    }).catch(() => {});
    const listener = (event: Event) => { event.preventDefault(); setInstall(event as InstallEvent); };
    window.addEventListener('beforeinstallprompt', listener);
    return () => window.removeEventListener('beforeinstallprompt', listener);
  }, []);
  const enter = async (value: Session) => {
    await db.sessions.put(value); setSession(value); void refreshSaved();
    history.replaceState(null, '', `/?game=${value.gameId ?? 'werewolf'}&mode=multiplayer&room=${value.code}`);
  };
  const goHome = () => { setSession(undefined); setTab('home'); history.replaceState(null, '', '/'); setHubKey(key => key + 1); void refreshSaved(); };
  const forgetRoom = async (value: Session) => {
    await db.sessions.delete(value.code);
    await db.pending.delete(value.code + ':' + value.playerId);
  };
  useEffect(() => {
    const closed = (event: Event) => {
      if (!session || (event as CustomEvent<string>).detail !== session.code) return;
      void forgetRoom(session).then(goHome);
      setStorageError('Phòng đã đóng hoặc hết hạn.');
    };
    window.addEventListener('room-closed', closed);
    return () => window.removeEventListener('room-closed', closed);
  }, [session]);
  const leave = async () => {
    if (!session) return goHome();
    if (!confirm('Về trang chủ? Nếu bạn là quản trò, phòng sẽ bị xóa cho tất cả người chơi.')) return;
    try {
      const group = session.gameId === 'arena' ? 'arena' : 'rooms';
      const result = await api<{ closed: boolean }>(`/${group}/${session.code}/exit`, { token: session.token, data: {} });
      if (result.closed) await forgetRoom(session);
    } catch (error) {
      if (error instanceof ApiError && [404, 410, 401].includes(error.status)) await forgetRoom(session);
      else { setStorageError((error as Error).message); return; }
    }
    goHome();
  };
  return <div className="app-shell">
    <header className="site-header"><button className="brand" onClick={leave} aria-label="BoardGameWithLu - Trang chủ"><span className="brand-icon"><Dice5 size={23}/></span><span>BoardGame<span className="brand-light">WithLu</span><small>HẸN NHAU VÀO VÁN</small></span></button><span className="header-note"><span className="tiny-dot"/> Góc chơi của tụi mình</span><Button variant="ghost" size="sm" onClick={async () => { if (install) { await install.prompt(); if ((await install.userChoice).outcome === 'accepted') setInstall(undefined); } else setInstallHelp(!installHelp); }}><Download size={17}/><span>Cài ứng dụng</span></Button></header>
    {installHelp && <div className="top-notice"><Notice>Android: mở menu trình duyệt → Cài đặt ứng dụng. iPhone: Safari → Chia sẻ → Thêm vào Màn hình chính. Chế độ phòng online cần kết nối mạng.</Notice></div>}
    {storageError && <div className="top-notice"><Notice>{storageError}</Notice></div>}
    {needRefresh && !session && <div className="top-notice"><Notice kind="success">Có phiên bản mới. <Button size="sm" onClick={() => void updateServiceWorker(true)}>Cập nhật</Button></Notice></div>}
    {session ? session.gameId === 'arena' ? <Suspense fallback={<p>Đang tải đấu trường…</p>}><ArenaRoom session={session} leave={leave}/></Suspense> : session.protocol === 2 ? <OnlineRoom key={`${session.code}:${session.token}`} session={session} leave={leave}/> : <Room key={`${session.code}:${session.token}`} session={session} leave={leave}/> : <>
      <nav className="navigation" aria-label="Điều hướng chính">{[{ id: 'home', label: 'Bàn chơi', icon: Home }, { id: 'tools', label: 'Tiện ích', icon: Dice5 }, { id: 'history', label: 'Lịch sử', icon: History }].map(({ id, label, icon: Icon }) => <button key={id} aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'selected' : ''} onClick={() => setTab(id as typeof tab)}><Icon size={17}/>{label}</button>)}</nav>
      <main className="main-content">{tab === 'home' ? <>
        <GameHub key={hubKey} renderOnline={game => <Entry game={game} onEnter={enter}/>}/>
        {saved.length > 0 && <section className="resume-section"><div className="section-title"><h2>Phòng của bạn</h2><span>Lưu trên thiết bị này</span></div><div className="saved-rooms">{saved.slice(0, 4).map(s => <div className="saved-room" key={s.code}><span className="small-moon"><Moon size={20}/></span><div><b>{s.name}</b><small>{gameById(s.gameId ?? 'werewolf')?.name} · {s.code}</small></div><Button size="sm" variant="secondary" onClick={() => void enter(s)}>Tiếp tục</Button><button className="icon-plain" aria-label={`Quên phiên ${s.code}`} onClick={() => { if (confirm('Chỉ xóa phiên trên thiết bị này. Hãy giữ mã khôi phục nếu muốn vào lại.')) void db.sessions.delete(s.code).then(refreshSaved); }}><X size={16}/></button></div>)}</div></section>}
      </> : tab === 'tools' ? <Tools/> : <LocalHistory/>}</main>
    </>}
  </div>;
}

function Entry({ game, onEnter }: { game: GameDefinition; onEnter(session: Session): Promise<void> }) {
  const [mode, setMode] = useState<'create' | 'join' | 'recover'>(new URLSearchParams(location.search).has('room') ? 'join' : 'create');
  const [name, setName] = useState(''); const [code, setCode] = useState(new URLSearchParams(location.search).get('room') ?? '');
  const [recovery, setRecovery] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const roomCode = code.trim().toUpperCase();
      if (mode !== 'create' && !/^[A-Z2-9]{8}$/.test(roomCode)) throw new Error('Mã phòng gồm 8 chữ cái hoặc số.');
      const result = await api<Omit<Session, 'name' | 'savedAt'>>(mode === 'create' ? '/rooms' : `/${game.id === 'arena' ? 'arena' : 'rooms'}/${roomCode}/${mode}`, { data: mode === 'recover' ? { recovery: recovery.trim() } : { name: name.trim(), gameId: game.id, mode: 'multiplayer', protocol: 2 } });
      await onEnter({ ...result, name: mode === 'recover' ? 'Phiên đã khôi phục' : name.trim(), savedAt: Date.now() });
    } catch (e) { setError(e instanceof Error ? e.message : 'Không kết nối được. Hãy thử lại.'); }
    finally { setBusy(false); }
  };
  return <section className="entry-card"><div className="section-kicker"><span className="tiny-dot"/> CÙNG NHAU CHƠI</div><h2>{mode === 'recover' ? 'Lấy lại chỗ của bạn' : 'Hội bạn đang chờ.'}</h2><p>{mode === 'recover' ? 'Dùng mã riêng đã lưu khi tham gia phòng.' : 'Bạn làm quản trò, hay nhập hội tối nay?'}</p><div className="segmented"><button className={mode === 'create' ? 'active' : ''} onClick={() => { setMode('create'); setError(''); }}>Tạo phòng</button><button className={mode === 'join' ? 'active' : ''} onClick={() => { setMode('join'); setError(''); }}>Tham gia</button></div>
    <form onSubmit={submit}>{mode !== 'recover' && <label>Tên của bạn<input required minLength={2} maxLength={24} autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} placeholder="Ví dụ: Lu"/></label>}{mode !== 'create' && <label>Mã phòng<input required maxLength={8} autoCapitalize="characters" spellCheck={false} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="8 ký tự trên lời mời" className="code-input"/></label>}{mode === 'recover' && <label>Mã khôi phục riêng<input required type="password" autoComplete="off" value={recovery} onChange={e => setRecovery(e.target.value)} placeholder="Dán mã bí mật của bạn"/></label>}
      {mode === 'create' && <div className="create-info"><Moon size={20}/><div><b>Phòng {game.name}</b><small>{game.id === 'arena' ? 'Bạn có thể vừa điều hành vừa thi' : 'Bạn là quản trò · Bạn bè nhận vai riêng'}</small></div><span className="tag">MIỄN PHÍ</span></div>}
      {error && <Notice>{error}</Notice>}<Button className="full-width" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18}/> : mode === 'create' ? <Plus size={19}/> : <Users size={19}/>} {mode === 'create' ? `Tạo phòng ${game.name}` : mode === 'join' ? 'Vào phòng' : 'Khôi phục phiên'}</Button>
    </form><p className="entry-foot"><LockKeyhole size={14}/> Không cần đăng ký tài khoản</p><button className="text-button" onClick={() => { setMode(mode === 'recover' ? 'join' : 'recover'); setError(''); }}>{mode === 'recover' ? 'Quay lại tham gia phòng' : 'Đổi máy hoặc mất phiên? Khôi phục chỗ của bạn'}</button>
  </section>;
}

function Room({ session, leave }: { session: Session; leave(): void }) {
  const { room, status, error, busy, send, retry } = useRoom(session);
  const [reveal, setReveal] = useState(false); const [showQR, setShowQR] = useState(false); const [toast, setToast] = useState('');
  const [wolves, setWolves] = useState(1); const [selected, setSelected] = useState<string>(''); const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { setSelected(''); setReveal(false); }, [room?.phaseId]);
  useEffect(() => { const hide = () => { if (document.visibilityState === 'hidden') setReveal(false); }; document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide); }, []);
  const [offset, setOffset] = useState(0);
  useEffect(() => { if (room) setOffset(room.serverTime - Date.now()); }, [room?.serverTime]);
  const seconds = room ? Math.max(0, Math.ceil((room.paused ? room.remainingMs : (room.deadline ?? now + offset) - (now + offset)) / 1000)) : 0;
  const blocked = busy || status !== 'online'; const active = room && !['lobby', 'ended'].includes(room.phase);
  const link = `${location.origin}/?game=${session.gameId ?? 'werewolf'}&mode=multiplayer&room=${session.code}`;
  const statusLabel = { online: 'Đã kết nối', connecting: 'Đang kết nối…', offline: 'Đang kết nối lại…', invalid: 'Phiên không hợp lệ', elsewhere: 'Đang mở ở tab khác' }[status];
  return <main className="main-content room-main"><div className="room-heading"><div><p className="eyebrow">BÀN CHƠI CỦA TỤI MÌNH</p><h1>Ma Sói <span className="room-code">#{session.code}</span></h1></div><Button variant="ghost" size="sm" onClick={leave}><LogOut size={17}/> Trang chủ</Button></div>
    <div className="room-toolbar"><span className={`connection ${status === 'online' ? 'connected' : ''}`}>{status === 'online' ? <Radio size={16}/> : <WifiOff size={16}/>} {statusLabel}</span><div><Button variant="ghost" size="sm" onClick={() => void copy(link, setToast)}><Copy size={16}/> Link mời</Button><Button variant="secondary" size="sm" onClick={() => setShowQR(!showQR)}>Mã QR</Button></div></div>
    {showQR && <section className="qr-panel"><QRCodeSVG value={link} size={180} bgColor="#ffffff" fgColor="#17231e" marginSize={3}/><div><h3>Quét mã, nhập hội</h3><p>Link mời chỉ dùng để tham gia phòng.<br/>Không chứa vai hoặc mã khôi phục.</p><code>{session.code}</code></div></section>}
    {toast && <button className="toast" onClick={() => setToast('')}>{toast} <X size={14}/></button>}
    {status !== 'online' && <Notice>{statusLabel}. {status === 'invalid' ? 'Về trang chủ để dùng mã khôi phục.' : 'Các nút chơi tạm khóa cho đến khi đồng bộ xong.'} {status === 'offline' && <Button size="sm" variant="secondary" onClick={retry}>Thử lại</Button>}</Notice>}
    {error && <Notice>{error}</Notice>}
    {!room ? <div className="empty-state"><LoaderCircle className="spin" size={32}/><h2>Đang tìm lại bàn chơi…</h2><p>Danh tính và trạng thái của bạn sẽ được xác thực với server.</p></div> : <>
      {room.paused && <Notice>{room.pauseReason === 'host-offline' ? 'Ván đang tạm dừng vì quản trò mất kết nối.' : 'Quản trò đã tạm dừng ván.'} {room.me.host ? 'Bấm Tiếp tục khi mọi người sẵn sàng.' : 'Vai và lựa chọn đã xác nhận vẫn được giữ.'}</Notice>}
      <div className="room-grid"><div className="room-primary"><section className="phase-card"><div className="phase-top"><span className="tag">{room.phase === 'lobby' ? 'CHUẨN BỊ' : `VÒNG ${room.round}`}</span>{room.deadline !== null || room.paused ? <span className="countdown"><Timer size={17}/>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</span> : <Moon size={22}/>}</div><h2>{room.phaseLabel}</h2><p>{room.phase === 'lobby' ? 'Mời bạn bè vào phòng. Khi đủ mặt, quản trò sẽ chia vai.' : room.phase === 'ended' ? room.winner === 'village' ? 'Dân làng đã tìm ra những con Sói!' : 'Phe Sói đã chiếm ưu thế trong làng!' : room.canAct ? 'Đến lượt bạn. Chọn mục tiêu và xác nhận phía dưới.' : room.me.host ? 'Bạn điều hành nhịp chơi. Chỉ chốt lượt khi đã sẵn sàng.' : 'Theo dõi quản trò và chờ lượt của bạn.'}</p>{active && seconds === 0 && room.deadline !== null && <span className="time-expired">Hết thời gian · chờ quản trò gia hạn hoặc chốt lượt</span>}</section>
        {room.me.host ? <section className="panel host-controls"><div className="section-title"><h3><Shield size={18}/> Bàn quản trò</h3><span>Chỉ bạn thấy</span></div>{room.phase === 'lobby' ? <><p>Quản trò không nhận vai. Cần ít nhất 4 người chơi. Bộ vai: Sói, 1 Tiên tri và Dân làng.</p><label>Số Sói<select value={wolves} onChange={e => setWolves(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => n < Math.max(4, room.players.length - 1) / 2).map(n => <option value={n} key={n}>{n} Sói</option>)}</select></label><Button className="full-width" disabled={blocked || room.players.length < 5} onClick={() => { if (confirm('Chia vai ngẫu nhiên và bắt đầu? Sau khi bắt đầu, người mới sẽ không thể tham gia.')) void send({ type: 'start', wolves }); }}><Play size={18}/> Chia vai & bắt đầu</Button></> : room.phase === 'ended' ? <Button disabled={blocked} onClick={() => { if (confirm('Trở về phòng chờ và chuẩn bị chia vai mới?')) void send({ type: 'reset' }); }}><RotateCcw size={18}/> Chuẩn bị ván tiếp theo</Button> : <><div className="host-buttons"><Button disabled={blocked} variant="secondary" onClick={() => void send({ type: room.paused ? 'resume' : 'pause' })}>{room.paused ? <Play size={17}/> : <Pause size={17}/>} {room.paused ? 'Tiếp tục' : 'Tạm dừng'}</Button><Button disabled={blocked} variant="secondary" onClick={() => void send({ type: 'extend' })}><Plus size={17}/> 60 giây</Button></div><Button className="full-width" disabled={blocked || room.paused} onClick={() => { if (confirm('Chốt lượt hiện tại? Hành động chưa gửi sẽ bị bỏ qua. Hòa phiếu hoặc không có lựa chọn sẽ không loại ai.')) void send({ type: 'next' }); }}>Chốt lượt & tiếp tục</Button><p className="small-note">Đã nhận {Object.keys(room.actions ?? {}).length} hành động. Bạn có thể chốt sớm hoặc gia hạn khi có người mất mạng.</p></>}</section> : room.me.role ? <section className={`panel role-panel role-${room.me.role}`}><div className="section-title"><h3><LockKeyhole size={18}/> Vai của bạn</h3><Button variant="ghost" size="sm" onClick={() => setReveal(!reveal)}>{reveal ? <EyeOff size={17}/> : <Eye size={17}/>} {reveal ? 'Ẩn vai' : 'Xem vai'}</Button></div>{reveal ? <><h2>{roleNames[room.me.role]}</h2><p>{room.me.role === 'wolf' ? 'Cùng đồng đội chọn một người để tấn công mỗi đêm.' : room.me.role === 'seer' ? 'Mỗi đêm được soi một người để biết có phải Sói hay không.' : 'Lắng nghe, suy luận và tìm ra Sói trong làng.'}</p>{room.me.role === 'wolf' && <p>Đồng đội: {room.players.filter(p => p.role === 'wolf' && p.id !== room.me.id).map(p => p.name).join(', ') || 'Bạn là Sói duy nhất.'}</p>}</> : <div className="role-hidden"><LockKeyhole size={28}/><p>Bí mật chỉ dành cho bạn.<br/>Đảm bảo không có ai nhìn màn hình.</p></div>}{!room.me.alive && <Notice>Bạn đã bị loại. Tiếp tục theo dõi và giữ bí mật nhé.</Notice>}</section> : null}
        {room.canAct && <section className="panel"><h3><Moon size={18}/> Hành động của bạn</h3>{room.action !== undefined && <Notice kind="success">Server đã ghi nhận: {room.action === null ? 'Bỏ phiếu trắng' : room.players.find(p => p.id === room.action)?.name}.{room.phase === 'seer' ? ' Không thể soi thêm trong đêm này.' : ' Bạn có thể đổi trước khi quản trò chốt lượt.'}</Notice>}{!(room.phase === 'seer' && room.action !== undefined) && <><div className="target-grid">{room.players.filter(p => !p.host && p.alive && !(room.phase === 'wolves' && p.role === 'wolf') && !(room.phase === 'seer' && p.id === room.me.id)).map(p => <button className={selected === p.id ? 'target selected' : 'target'} key={p.id} onClick={() => setSelected(p.id)} disabled={blocked}>{p.name}</button>)}{room.phase !== 'seer' && <button className={selected === 'skip' ? 'target selected' : 'target'} onClick={() => setSelected('skip')} disabled={blocked}>Bỏ phiếu trắng</button>}</div><Button className="full-width" disabled={blocked || !selected || seconds <= 0} onClick={() => void send({ type: 'action', target: selected === 'skip' ? null : selected })}>Xác nhận lựa chọn</Button></>}</section>}
        {room.inspections.length > 0 && <section className="panel"><h3><Eye size={18}/> Kết quả soi riêng</h3>{room.inspections.map(i => <p key={`${i.round}:${i.target}`}>Đêm {i.round}: <b>{room.players.find(p => p.id === i.target)?.name}</b> — {i.wolf ? 'Là Sói' : 'Không phải Sói'}</p>)}</section>}
        <details className="panel recovery-panel"><summary><LockKeyhole size={17}/> Mã khôi phục của riêng bạn</summary><p>Lưu mã này ở nơi riêng tư. Ai có mã có thể nhận lại chỗ và xem vai của bạn, kể cả quyền quản trò. Khi dùng mã để khôi phục, phiên và mã cũ sẽ hết hiệu lực.</p><code className="recovery-code">{session.recovery}</code><Button variant="secondary" size="sm" onClick={() => void copy(session.recovery, setToast)}><Copy size={15}/> Sao chép mã</Button></details>
      </div><aside className="room-sidebar"><section className="panel"><div className="section-title"><h3><Users size={18}/> Trong phòng</h3><span>{room.players.length - 1}/20</span></div><div className="player-list">{room.players.map((p, i) => <div className={`player ${!p.alive ? 'eliminated' : ''}`} key={p.id}><span className={`avatar avatar-${i % 4}`}>{p.host ? <Shield size={18}/> : p.name.slice(0, 1).toUpperCase()}</span><div><b>{p.name}{p.id === room.me.id ? ' (bạn)' : ''}</b><small>{p.host ? 'Quản trò' : !p.alive ? 'Đã bị loại' : room.me.host && p.role ? roleNames[p.role] : room.phase === 'ended' && p.role ? roleNames[p.role] : 'Người chơi'}{room.me.host && room.actions && p.id in room.actions ? ` · Chọn: ${room.players.find(t => t.id === room.actions![p.id])?.name ?? 'Trắng'}` : ''}</small></div>{room.me.host && room.phase === 'lobby' && !p.host ? <button className="icon-plain" aria-label={`Xóa ${p.name}`} disabled={blocked} onClick={() => { if (confirm(`Xóa ${p.name} khỏi phòng chờ?`)) void send({ type: 'remove', target: p.id }); }}><X size={16}/></button> : <span className={p.online ? 'online-dot' : 'offline-dot'} title={p.online ? 'Đang kết nối' : 'Mất kết nối'} aria-label={p.online ? 'Đang kết nối' : 'Mất kết nối'}/>}</div>)}</div></section>
        <section className="panel"><h3><History size={18}/> Diễn biến</h3>{room.log.length ? <ol className="event-log">{room.log.slice().reverse().map(e => <li key={e.id}>{e.text}</li>)}</ol> : <p className="muted">Câu chuyện của làng sẽ bắt đầu khi quản trò chia vai.</p>}</section><details className="panel rules"><summary><CircleHelp size={18}/> Luật của phòng</summary><p>Quản trò chốt từng giai đoạn. Sói chọn mục tiêu; Tiên tri soi một người; ban ngày thảo luận rồi biểu quyết.</p><p>Mục tiêu nhiều phiếu nhất bị chọn. Hòa phiếu, phiếu trắng đứng đầu hoặc không có phiếu: không loại ai. Người chưa gửi khi quản trò chốt sẽ bỏ lượt.</p><p>Dân thắng khi hết Sói. Sói thắng khi số Sói còn sống bằng hoặc nhiều hơn người làng. Vai người bị loại giữ kín đến hết ván.</p><p>Quản trò mất kết nối: ván tạm dừng sau khi server phát hiện, tối đa khoảng 45 giây. Người chơi mất kết nối: giữ chỗ, quản trò quyết định chờ hay chốt.</p></details>
      </aside></div>
    </>}
  </main>;
}

function Tools() {
  const [dice, setDice] = useState<number>(); const [names, setNames] = useState(''); const [teams, setTeams] = useState<string[][]>([]);
  const [scores, setScores] = useState<LocalScore[]>([]); const [name, setName] = useState(''); const [loaded, setLoaded] = useState(false);
  const [duration, setDuration] = useState(3); const [end, setEnd] = useState<number>(); const [remaining, setRemaining] = useState(0); const [error, setError] = useState('');
  useEffect(() => { void db.settings.get('scores').then(row => { if (row) setScores(row.value as LocalScore[]); setLoaded(true); }).catch(() => { setError('Không đọc được bảng điểm đã lưu.'); }); }, []);
  useEffect(() => { if (loaded) void db.settings.put({ key: 'scores', value: scores }).catch(() => setError('Không lưu được bảng điểm.')); }, [scores, loaded]);
  useEffect(() => { if (!end) return; const tick = () => { const next = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setRemaining(next); if (next === 0) { setEnd(undefined); navigator.vibrate?.([150, 80, 150]); } }; tick(); const timer = setInterval(tick, 250); return () => clearInterval(timer); }, [end]);
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  return <><div className="page-intro"><p className="eyebrow">MỘT ĐIỆN THOẠI, CẢ NHÓM CHƠI</p><h1>Tiện ích bỏ túi.</h1><p>Dùng offline sau khi ứng dụng đã tải. Dữ liệu chỉ lưu trên máy này.</p></div>{error && <Notice>{error}</Notice>}<div className="tools-grid"><section className="panel tool-card"><h2><Dice5/> Tung xúc xắc</h2><div className="dice-result">{dice ?? <Dice5 size={56}/>}</div><Button onClick={() => setDice(Math.floor(random() * 6) + 1)}>Tung một viên</Button></section><section className="panel tool-card"><h2><Timer/> Đồng hồ</h2><div className="timer-result" aria-live="off">{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</div><label>Số phút<input type="number" min={1} max={120} value={duration} onChange={e => setDuration(Number(e.target.value))}/></label><div className="host-buttons"><Button disabled={!!end || !Number.isFinite(duration) || duration < 1 || duration > 120} onClick={() => setEnd(Date.now() + duration * 60_000)}>Bắt đầu</Button><Button variant="secondary" onClick={() => { setEnd(undefined); setRemaining(0); }}>Đặt lại</Button></div><p className="small-note">Khi mở lại màn hình, giờ được tính lại. Thông báo nền phụ thuộc thiết bị.</p></section><section className="panel tool-card"><h2><Users/> Chia 2 đội</h2><label>Tên mỗi người trên một dòng<textarea rows={4} value={names} onChange={e => setNames(e.target.value)} placeholder={'Lu\nMinh\nAn\nHà'}/></label><Button onClick={() => { const list = names.split('\n').map(s => s.trim()).filter(Boolean); if (list.length < 2) { setError('Cần ít nhất 2 người để chia đội.'); return; } for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } setError(''); setTeams([list.filter((_, i) => i % 2 === 0), list.filter((_, i) => i % 2 === 1)]); }}>Chia ngẫu nhiên</Button>{teams.map((team, i) => <p key={i}><b>Đội {i + 1}:</b> {team.join(', ')}</p>)}</section><section className="panel tool-card"><h2><Sparkles/> Bảng điểm</h2><form className="inline-form" onSubmit={e => { e.preventDefault(); if (!loaded || !name.trim()) return; setScores([...scores, { id: crypto.randomUUID(), name: name.trim(), score: 0 }]); setName(''); }}><input aria-label="Tên người chơi bảng điểm" maxLength={24} required placeholder="Thêm người chơi" value={name} onChange={e => setName(e.target.value)}/><Button size="icon" aria-label="Thêm người chơi" disabled={!loaded}><Plus size={18}/></Button></form>{scores.map(p => <div className="score-row" key={p.id}><b>{p.name}</b><Button variant="secondary" size="icon" aria-label={`Trừ điểm ${p.name}`} onClick={() => setScores(scores.map(s => s.id === p.id ? { ...s, score: s.score - 1 } : s))}><Minus size={16}/></Button><strong>{p.score}</strong><Button variant="secondary" size="icon" aria-label={`Cộng điểm ${p.name}`} onClick={() => setScores(scores.map(s => s.id === p.id ? { ...s, score: s.score + 1 } : s))}><Plus size={16}/></Button></div>)}{scores.length > 0 && <Button variant="ghost" size="sm" onClick={() => { if (confirm('Xóa bảng điểm trên thiết bị này?')) setScores([]); }}>Xóa bảng điểm</Button>}</section></div></>;
}
function LocalHistory() {
  const [items, setItems] = useState<HistoryItem[]>([]); const [error, setError] = useState('');
  useEffect(() => { void db.history.orderBy('savedAt').reverse().toArray().then(setItems).catch(() => setError('Không đọc được lịch sử trên thiết bị.')); }, []);
  const download = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'boardgamewithlu-history.json'; a.click(); URL.revokeObjectURL(url); };
  return <><div className="page-intro"><p className="eyebrow">NHỮNG VÁN ĐÃ QUA</p><h1>Chuyện ở bàn chơi.</h1><p>Kết quả được lưu trên thiết bị khi bạn xem màn hình kết thúc ván.</p></div>{error && <Notice>{error}</Notice>}{items.length ? <><Button variant="secondary" onClick={download}><Download size={17}/> Xuất lịch sử JSON</Button><div className="history-grid">{items.map(item => <section className="panel" key={item.id}><span className="tag">{gameById(item.gameId ?? 'werewolf')?.name} · {item.code}</span><h2>{item.winner === 'village' ? 'Dân làng chiến thắng' : item.winner === 'wolves' ? 'Phe Sói chiến thắng' : item.gameId==='arena' && item.winner==='Không có người chiến thắng' ? item.winner : item.winner + ' chiến thắng'}</h2><p>{new Date(item.savedAt).toLocaleString('vi-VN')}</p><p>{item.players.map(p => p.name).join(' · ')}</p></section>)}</div></> : <div className="empty-state"><History size={40}/><h2>Ván đầu tiên đang chờ.</h2><p>Hoàn thành một ván Ma Sói để lưu lại câu chuyện của nhóm.</p></div>}</>;
}
