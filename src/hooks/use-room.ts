import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command, RoomView } from '../../shared/game';
import type { OnlineCommand, OnlineView } from '../../shared/online';
import { api, ApiError } from '../lib/api';
import { db, type Session } from '../lib/db';
export function useRoom<V extends RoomView | OnlineView = RoomView, C extends Command | OnlineCommand = Command>(session: Session) {
  const [room, setRoom] = useState<V>();
  const [status, setStatus] = useState<'connecting' | 'online' | 'offline' | 'invalid' | 'elsewhere'>('connecting');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const socket = useRef<WebSocket | undefined>(undefined); const alive = useRef(true); const latest = useRef<V | undefined>(undefined);
  const sending = useRef(false); const reconnectNow = useRef<() => void>(() => {});
  const enqueuing = useRef(false);
  const pendingKey = `${session.code}:${session.playerId}`;
  const update = useCallback((value: V) => {
    if (latest.current && value.version < latest.current.version) return;
    latest.current = value; setRoom(value);
    if (value.phase === 'ended') {
      void db.history.put({ id: `${value.code}:${value.phaseId}`, code: value.code, gameId: value.gameId ?? 'werewolf', savedAt: Date.now(), winner: value.winner ?? '', players: value.players.filter(p => !p.host).map(p => ({ name: p.name, role: p.role })) }).catch(() => {});
    }
  }, []);
  const flush = useCallback(async () => {
    if (sending.current || socket.current?.readyState !== WebSocket.OPEN) return;
    sending.current = true; setBusy(true);
    try {
      const pending = await db.pending.get(pendingKey);
      if (!pending) return;
      const result = await api<{ room: V }>(`/rooms/${session.code}/command`, { token: session.token, data: pending.command });
      await db.pending.delete(pendingKey); if (alive.current) { update(result.room); setError(''); }
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) await db.pending.delete(pendingKey);
      if (alive.current) setError(e instanceof ApiError ? e.message : 'Chưa nhận xác nhận. Thao tác sẽ được kiểm tra lại khi kết nối ổn định.');
    } finally { sending.current = false; if (alive.current) setBusy(false); }
  }, [pendingKey, session.code, session.token, update]);
  useEffect(() => {
    alive.current = true;
    let stopped = false; let locked = false; let timer: ReturnType<typeof setTimeout>;
    let attempt = 0; let lastPong = Date.now(); let generation = 0;
    const reconnect = () => { if (!stopped && !locked) { clearTimeout(timer); timer = setTimeout(connect, Math.min(15_000, 1000 * 2 ** attempt++) + Math.random() * 500); } };
    const connect = async () => {
      if (stopped || locked) return;
      const thisGeneration = ++generation;
      if (!navigator.onLine) { setStatus('offline'); reconnect(); return; }
      setStatus('connecting');
      try {
        const { ticket } = await api<{ ticket: string }>(`/rooms/${session.code}/ticket`, { token: session.token, data: {} });
        if (stopped || thisGeneration !== generation) return;
        const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/rooms/${session.code}/ws?ticket=${encodeURIComponent(ticket)}`);
        socket.current = ws;
        ws.onopen = () => { attempt = 0; lastPong = Date.now(); ws.send('ping'); };
        ws.onmessage = event => {
          if (stopped || thisGeneration !== generation) return;
          lastPong = Date.now();
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'snapshot') { update(data.room); setStatus('online'); void flush(); }
            if (data.type === 'pong') void flush();
          } catch { setError('Không đọc được trạng thái phòng. Hãy kết nối lại.'); }
        };
        ws.onclose = event => {
          if (stopped || thisGeneration !== generation) return;
          if (event.code === 4004 && event.reason === 'Quản trò đã đóng phòng.') window.dispatchEvent(new CustomEvent('room-closed', { detail: session.code }));
          if (event.code === 4001 || event.code === 4004) { locked = true; setStatus('invalid'); setError(event.reason); }
          else if (event.code === 4002) { locked = true; setStatus('elsewhere'); setError('Phòng đã được mở ở tab khác. Đóng tab đó rồi tải lại nếu muốn chơi tại đây.'); }
          else { setStatus('offline'); reconnect(); }
        };
        ws.onerror = () => ws.close();
      } catch (e) {
        if (stopped || thisGeneration !== generation) return;
        if (e instanceof ApiError && e.status === 404) window.dispatchEvent(new CustomEvent('room-closed', { detail: session.code }));
        if (e instanceof ApiError && [401, 404].includes(e.status)) { locked = true; setStatus('invalid'); setError(e.message); }
        else { setStatus('offline'); reconnect(); }
      }
    };
    const foreground = () => {
      if (document.visibilityState === 'hidden' || locked) return;
      if (socket.current?.readyState === WebSocket.OPEN) {
        if (Date.now() - lastPong > 40_000) socket.current.close();
        else { socket.current.send('ping'); void api<{ room: V }>(`/rooms/${session.code}`, { token: session.token }).then(r => { if (!stopped) update(r.room); }).catch(() => {}); }
      } else { clearTimeout(timer); void connect(); }
    };
    reconnectNow.current = foreground;
    const offline = () => { setStatus('offline'); socket.current?.close(); };
    const heartbeat = setInterval(() => {
      const ws = socket.current;
      if (ws?.readyState === WebSocket.OPEN) {
        if (Date.now() - lastPong > 40_000) { setStatus('offline'); ws.close(); }
        else ws.send('ping');
      } else if (ws?.readyState === WebSocket.CONNECTING && Date.now() - lastPong > 20_000) ws.close();
    }, 15_000);
    document.addEventListener('visibilitychange', foreground); window.addEventListener('online', foreground); window.addEventListener('offline', offline);
    void connect();
    return () => { stopped = true; alive.current = false; clearTimeout(timer); clearInterval(heartbeat); socket.current?.close(1000, 'Rời màn hình phòng'); document.removeEventListener('visibilitychange', foreground); window.removeEventListener('online', foreground); window.removeEventListener('offline', offline); };
  }, [session.code, session.token, update, flush]);
  const send = async (command: Omit<C, 'id' | 'phaseId'>) => {
    if (!latest.current || status !== 'online' || sending.current || enqueuing.current) return;
    const phaseId = latest.current.phaseId;
    enqueuing.current = true;
    try {
      if (await db.pending.get(pendingKey)) { await flush(); return; }
      await db.pending.put({ key: pendingKey, command: { ...command, id: crypto.randomUUID(), phaseId } as Command | OnlineCommand });
      await flush();
    } catch { setError('Không lưu được thao tác trên thiết bị. Hãy kiểm tra dung lượng hoặc chế độ riêng tư.'); }
    finally { enqueuing.current = false; }
  };
  return { room, status, error, busy, send, retry: () => reconnectNow.current() };
}
