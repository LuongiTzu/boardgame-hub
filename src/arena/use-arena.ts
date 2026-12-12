import { playMineSound } from './mine-sound';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import type { Session } from '../lib/db';
import type { Arena, ConnectionReport } from '../../shared/arena';
import { play, sizes, type Board, type Move } from '../../shared/arena-games';
type Pending = { seq: number; move: Move; elapsed: number; sentAt: number };
export function useArena(session: Session) {
  const [room, setRoom] = useState<Arena>(),
    [board, setBoard] = useState<Board>(),
    [connected, setConnected] = useState(false),
    [error, setError] = useState('');
  const [report, setReport] = useState<ConnectionReport>();
  const gameAudio = useRef<AudioContext | null>(null);
  useEffect(() => () => { void gameAudio.current?.close().catch(() => {}); gameAudio.current = null; }, []);
  const timing = useRef({ samples: 0, slow: 0 });
  function transmit(ws: WebSocket, packet: object) {
    ws.send(
      JSON.stringify(
        timing.current.samples ? { ...packet, timing: timing.current } : packet,
      ),
    );
    timing.current = { samples: 0, slow: 0 };
  }
  const socket = useRef<WebSocket | null>(null),
    latest = useRef<Arena | undefined>(undefined),
    base = useRef<Board | undefined>(undefined),
    queue = useRef<Pending[]>([]),
    confirmed = useRef(0),
    offset = useRef(0);
  const elapsed = (r: Arena) =>
    r.rounds[r.index].seconds * 1000 -
    (r.deadline - (r.pausedAt || Date.now() + offset.current));
  const redraw = useCallback(() => {
    const r = latest.current;
    if (!base.current || !r || r.index < 0) {
      setBoard(undefined);
      return;
    }
    if (
      !queue.current.length ||
      r.pausedAt ||
      r.phase !== 'playing' ||
      base.current.kind === 'memory' || base.current.kind === 'mines'
    ) {
      setBoard(base.current);
      return;
    }
    const b = structuredClone(base.current);
    for (const item of queue.current)
      play(b, r.rounds[r.index], item.move, item.elapsed);
    setBoard(b);
  }, []);
  useEffect(() => {
    let stopped = false,
      attempt = 0,
      timer: ReturnType<typeof setTimeout>,
      active: WebSocket | undefined,
      connecting = false;
    let lastSeen = Date.now();
    const reconnect = () => {
      if (!stopped) {
        clearTimeout(timer);
        timer = setTimeout(
          connect,
          Math.min(8000, 500 * 2 ** attempt++) + Math.random() * 200,
        );
      }
    };
    async function connect() {
      if (
        stopped ||
        connecting ||
        active?.readyState === WebSocket.OPEN ||
        active?.readyState === WebSocket.CONNECTING
      )
        return;
      connecting = true;
      try {
        const { ticket, id } = await api<{ ticket: string; id: string }>(
          '/arena/' + session.code + '/ticket',
          { data: {}, token: session.token },
        );
        if (stopped) return;
        const ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/api/arena/' +
            session.code +
            '/ws?id=' +
            id +
            '&ticket=' +
            ticket,
        );
        active = ws;
        socket.current = ws;
        lastSeen = Date.now();
        ws.onmessage = (e) => {
          if (stopped || active !== ws) return;
          lastSeen = Date.now();
          const m = JSON.parse(e.data);
          if (m.type === 'report') {
            setReport(m.report);
            return;
          }
          if (m.type === 'error') {
            setError(m.error);
            return;
          }
          if (m.type === 'progress') {
            const r = latest.current;
            if (!r || r.index !== m.index || r.phase !== 'playing') return;
            const progress = new Map<string, number>(
              m.changes.map((p: { id: string; pct: number }) => [p.id, p.pct]),
            );
            latest.current = {
              ...r,
              players: r.players.map((p) =>
                progress.has(p.id) ? { ...p, pct: progress.get(p.id)! } : p,
              ),
            };
            setRoom(latest.current);
            return;
          }
          if (m.type === 'ack' || m.type === 'physics') {
            if (m.index !== latest.current?.index) return;
            if (m.seq < confirmed.current) return;
            const pending = queue.current.find((p) => p.seq === m.seq);
            if (m.type === 'ack' && pending) {
              timing.current.samples++;
              if (performance.now() - pending.sentAt > 500)
                timing.current.slow++;
            }
            confirmed.current = m.seq;
            const previous = base.current;
            if (pending && m.changed && pending.move.a >= 0 && m.board?.kind === 'mines' && gameAudio.current) {
              playMineSound(gameAudio.current, m.board.hit !== undefined ? 'hit' : pending.move.b === 1 ? 'flag' : 'dig');
            }
            if (pending && m.type === 'ack' && previous?.kind === 'memory' && m.board?.kind === 'memory') {
              const matched = m.board.matched.length > previous.matched.length;
              const missed = m.board.hideAt > previous.hideAt;
              const ctx = gameAudio.current;
              if (ctx?.state === 'running' && (matched || missed)) {
                const tone = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
                tone.type = matched ? 'sine' : 'triangle';
                tone.frequency.setValueAtTime(matched ? 580 : 270, now);
                tone.frequency.exponentialRampToValueAtTime(matched ? 820 : 185, now + .12);
                gain.gain.setValueAtTime(.001, now);
                gain.gain.exponentialRampToValueAtTime(.045, now + .012);
                gain.gain.exponentialRampToValueAtTime(.001, now + .16);
                tone.connect(gain).connect(ctx.destination);
                tone.start(now); tone.stop(now + .17);
              }
            }
            if (pending && m.changed && pending.move.a >= 0 && pending.move.b !== undefined &&
                previous?.kind === 'tubes' && m.board?.kind === 'tubes') {
              const dest: number[] = m.board.tubes[pending.move.b];
              const ctx = gameAudio.current;
              if (ctx?.state === 'running') {
                const notes = [350, 440, 390];
                if (dest.length === 4 && dest.every(color => color === dest[0])) notes.push(660, 880);
                notes.forEach((frequency, i) => {
                  const at = ctx.currentTime + i * .065;
                  const tone = ctx.createOscillator(), gain = ctx.createGain();
                  tone.frequency.setValueAtTime(frequency, at);
                  tone.frequency.exponentialRampToValueAtTime(frequency * (i < 3 ? .7 : 1.08), at + .09);
                  gain.gain.setValueAtTime(.001, at);
                  gain.gain.exponentialRampToValueAtTime(.045, at + .012);
                  gain.gain.exponentialRampToValueAtTime(.001, at + .11);
                  tone.connect(gain).connect(ctx.destination);
                  tone.start(at); tone.stop(at + .12);
                });
              }
            }
            if (previous?.kind === 'bricks' && m.board?.kind === 'bricks') {
              const next = m.board;
              const lost = next.dead && !previous.dead && next.lines < sizes.bricks[latest.current!.rounds[m.index].level];
              const clear = next.lines > previous.lines;
              const rotated = pending?.move.a === 2 && next.index === previous.index && next.rotation !== previous.rotation;
              const ctx = gameAudio.current;
              if (ctx?.state === 'running' && (lost || clear || rotated)) {
                const now = ctx.currentTime, duration = lost ? .42 : clear ? .24 : .065;
                const tone = ctx.createOscillator(), gain = ctx.createGain();
                tone.type = lost ? 'triangle' : 'sine';
                tone.frequency.setValueAtTime(lost ? 320 : clear ? 530 : 440, now);
                tone.frequency.exponentialRampToValueAtTime(lost ? 85 : clear ? 1050 : 630, now + duration);
                gain.gain.setValueAtTime(.001, now);
                gain.gain.exponentialRampToValueAtTime(.055, now + .008);
                gain.gain.exponentialRampToValueAtTime(.001, now + duration);
                tone.connect(gain).connect(ctx.destination);
                tone.start(now); tone.stop(now + duration);
              }
            }
            base.current = m.board;
            queue.current = queue.current.filter((p) => p.seq > m.seq);
            redraw();
            return;
          }
          if (!m.room) return;
          const r = m.room as Arena;
          if (latest.current?.index !== r.index) {
            base.current = undefined;
            queue.current = [];
            confirmed.current = 0;
          }
          latest.current = r;
          setRoom(r);
          offset.current = m.now - Date.now();
          if (m.type === 'snapshot') {
            confirmed.current =
              r.players.find((p) => p.id === session.playerId)?.seq ?? 0;
            base.current = m.board;
            queue.current = [];
            setConnected(true);
            setError('');
            attempt = 0;
          }
          redraw();
        };
        ws.onclose = (e) => {
          if (stopped || active !== ws) return;
          setConnected(false);
          if (e.code === 4004) {
            stopped = true;
            window.dispatchEvent(new CustomEvent('room-closed', { detail: session.code }));
          } else if (e.code === 4002) {
            setError('Phiên đã mở trên thiết bị khác.');
            stopped = true;
          } else reconnect();
        };
        ws.onerror = () => ws.close();
      } catch (e) {
        if (!stopped) {
          setError((e as Error).message);
          if (e instanceof ApiError && [404, 410].includes(e.status)) {
            stopped = true;
            window.dispatchEvent(new CustomEvent('room-closed', { detail: session.code }));
          } else reconnect();
        }
      } finally {
        connecting = false;
      }
    }
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      if (active?.readyState === WebSocket.OPEN)
        transmit(active, { type: 'sync' });
      else if (active?.readyState !== WebSocket.CONNECTING) void connect();
    };
    const heartbeat = setInterval(() => {
      if (
        active?.readyState === WebSocket.CONNECTING &&
        Date.now() - lastSeen > 20000
      ) {
        active.close();
        return;
      }
      if (active?.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastSeen > 45000) active.close();
      else transmit(active, { type: 'ping' });
    }, 15000);
    void connect();
    const offline = () => {
      setConnected(false);
      active?.close();
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearInterval(heartbeat);
      clearTimeout(timer);
      active?.close();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [session.code, session.token, session.playerId, redraw]);
  function send(data: object) {
    if (socket.current?.readyState !== WebSocket.OPEN) return false;
    transmit(socket.current, data);
    setError('');
    return true;
  }
  function move(m: Move) {
    const r = latest.current;
    if (
      !r ||
      r.pausedAt ||
      r.phase !== 'playing' ||
      !base.current ||
      queue.current.length >= 32
    )
      return;
    const seq = (queue.current.at(-1)?.seq ?? confirmed.current) + 1;
    if (base.current.kind !== 'jigsaw') {
      try {
        const ctx = gameAudio.current ??= new AudioContext();
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      } catch { /* The cards still show the result when audio is unavailable. */ }
    }
    if (send({ type: 'move', index: r.index, seq, move: m })) {
      queue.current.push({
        move: m,
        seq,
        elapsed: elapsed(r),
        sentAt: performance.now(),
      });
      redraw();
    }
  }
  return {
    room,
    board,
    connected,
    error,
    report,
    send,
    move,
    offset: offset.current,
  };
}
