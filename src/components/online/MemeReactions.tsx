import { useEffect, useRef, useState } from 'react';
import type { OnlineCommand, OnlineView } from '../../../shared/online';
import { memeCatalog } from '../../../shared/memes';
import { Button } from '../ui/button';
import './memes.css';

export function MemeCard({ memeId, caption, kind = 'reaction' }: { memeId: string; caption: string; kind?: 'reaction' | 'waiting' | 'eliminated' | 'ended' }) {
  const [failed, setFailed] = useState(false);
  const meme = memeCatalog.find(item => item.id === memeId);
  if (!meme) return null;
  return <figure className={`meme-card meme-${kind}`}><img src={failed ? '/art/roles/day.webp' : meme.src} alt="" onError={() => setFailed(true)}/><figcaption>{caption}</figcaption></figure>;
}

export function MemeReactions({ room, blocked, send }: {
  room: OnlineView; blocked: boolean; send: (command: Omit<OnlineCommand, 'id' | 'phaseId'>) => Promise<void>;
}) {
  const [open, setOpen] = useState(false), [selected, setSelected] = useState<string>();
  const [now, setNow] = useState(room.serverTime), [failed, setFailed] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const enabled = room.memes?.enabled ?? true;
  const eligible = room.phase === 'ended' || (!room.me.host && ((!room.me.alive && !['lobby', 'deal'].includes(room.phase)) || (room.phase === 'vote' && !!room.choice)));
  const allowed = enabled && eligible;
  const nextSendAt = room.memes?.nextSendAt ?? 0;
  const wait = Math.max(0, Math.ceil((nextSendAt - now) / 1000));
  const events = enabled ? room.memes?.events.filter(event => event.expiresAt > now) ?? [] : [];
  useEffect(() => {
    const offset = room.serverTime - Date.now();
    setNow(room.serverTime);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 200);
    return () => clearInterval(timer);
  }, [room.serverTime]);
  useEffect(() => { setOpen(false); setSelected(undefined); }, [allowed, nextSendAt, room.phase === 'lobby']);
  useEffect(() => {
    const element = dialog.current;
    if (open && allowed) element?.showModal(); else element?.close();
    return () => element?.close();
  }, [open, allowed]);
  const failImage = (id: string) => { setFailed(old => old.includes(id) ? old : [...old, id]); setSelected(old => old === id ? undefined : old); };
  return <section className="meme-room" aria-label="Meme trong phòng">
    {room.me.host && <label className="meme-toggle"><input type="checkbox" checked={enabled} disabled={blocked} onChange={event => void send({ type: 'meme-toggle', enabled: event.target.checked })}/>Cho phép thả meme</label>}
    {events.length > 0 && <div className="meme-stream" aria-label="Meme vừa gửi">{events.map(event => <FloatingMeme key={event.id} event={event} name={room.players.find(player => player.id === event.senderId)?.name ?? 'Người chơi'}/>)}</div>}
    {!room.me.host && !room.me.alive && room.phase !== 'ended' && <>
      <p className="notice">Bạn đã bị loại. Tiếp tục theo dõi ván và giữ bí mật của mình.</p>
      {enabled && !(room.voteOutcome?.targetId === room.me.id && room.voteOutcome.eliminated) && <MemeCard key={room.eliminatedByVote?'vote':'other'} memeId={room.eliminatedByVote?'meme-19':'meme-20'} caption="Tôi còn chưa kịp giải thích…" kind="eliminated"/>}
    </>}
    {eligible && <Button variant="secondary" disabled={blocked || room.paused || !allowed || wait > 0} onClick={() => setOpen(true)}>{!enabled ? 'Quản trò đã tắt meme' : wait > 0 ? `Thả tiếp sau ${wait}s` : '👻 Thả meme'}</Button>}
    <dialog ref={dialog} className="meme-picker" aria-label="Chọn meme để thả" onCancel={() => setOpen(false)} onClose={() => setOpen(false)}>
      <header><h3>Chọn meme</h3><Button variant="ghost" onClick={() => setOpen(false)}>Đóng</Button></header>
      {open && <>
        <div className="meme-grid">{memeCatalog.map(meme => <button key={meme.id} type="button" aria-label={meme.label} aria-pressed={selected === meme.id} disabled={failed.includes(meme.id)} onClick={() => setSelected(meme.id)}>
          {failed.includes(meme.id) ? <span>Ảnh không tải được</span> : <img loading="lazy" src={meme.src} alt="" onError={() => failImage(meme.id)}/>}
        </button>)}</div>
        <footer>{selected ? <MemeCard key={selected} memeId={selected} caption="Ảnh bạn sắp thả"/> : <p>Chạm một ảnh để xem trước.</p>}
          <Button disabled={blocked || room.paused || !allowed || wait > 0 || !selected} onClick={() => void send({ type: 'meme', memeId: selected })}>{wait > 0 ? `Thả tiếp sau ${wait}s` : 'Thả ảnh này'}</Button>
          <small>Cả phòng sẽ thấy ảnh và tên bạn · Mỗi 10 giây thả một ảnh.</small>
        </footer>
      </>}
    </dialog>
  </section>;
}

function FloatingMeme({event, name}:{event:NonNullable<OnlineView['memes']>['events'][number];name:string}) {
  const [ready,setReady]=useState(false);
  const source=memeCatalog.find(meme=>meme.id===event.memeId)?.src;
  useEffect(()=>{
    if(!source)return;
    const image=new Image();
    image.onload=()=>setReady(true);
    image.onerror=()=>setReady(true);
    image.src=source;
    return()=>{image.onload=null;image.onerror=null;};
  },[source]);
  return <div className={`meme-float ${ready ? 'meme-float-ready' : ''}`}><MemeCard memeId={event.memeId} caption={`${name}${event.caption?` · ${event.caption}`:''}`}/></div>;
}
