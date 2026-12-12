import { afterEach, expect, it, vi } from 'vitest';
import { defaultRound } from '../../shared/arena';
import { makeBoard, type Mini } from '../../shared/arena-games';
import { EliminationRoom } from '../../worker/arena-room';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { constructor(protected ctx: unknown) {} },
}));

afterEach(() => vi.useRealTimers());

it('keeps quota rounds open past the configured time and lets only the host close the current round', async () => {
  vi.useFakeTimers();
  const start = Date.now();
  const arena = {
    host: 'host', phase: 'countdown', index: 0, deadline: start, pausedAt: 0,
    rounds: [{ ...defaultRound(), closeMode: 'quota' }], quota: 1, passed: [],
    players: [{ id: 'guest', status: 'playing', pct: 0, seq: 0 }], version: 1,
  };
  const state = { arena, creds: { host: {token: 'h'}, guest: {token: 'g'} }, expires: start + 86_400_000 };
  const socket = (id: string, token: string) => ({
    readyState: WebSocket.OPEN, deserializeAttachment: () => ({id, token}), send: vi.fn(),
  });
  const host = socket('host', 'h'), guest = socket('guest', 'g');
  let ready: Promise<unknown>;
  const ctx = {
    storage: { get: async () => state, getAlarm: async () => start, setAlarm: vi.fn(),
      list: async () => new Map(), put: vi.fn() },
    blockConcurrencyWhile: (run: () => Promise<unknown>) => (ready = run()),
    getWebSockets: () => [host, guest],
  };
  const room = new EliminationRoom(ctx as never, {});
  await ready!;
  const send = (ws: typeof host, type: string, index = 0) =>
    room.webSocketMessage(ws as never, JSON.stringify({type, index, phase: 'playing'}));
  await send(host, 'sync');
  expect(arena.deadline).toBe(0);
  vi.setSystemTime(start + 600_000);
  await send(host, 'pause');
  expect(arena.pausedAt).toBe(Date.now());
  vi.setSystemTime(start + 610_000);
  await send(host, 'resume');
  expect(arena).toMatchObject({ phase: 'playing', startedAt: start + 10_000, deadline: 0, pausedAt: 0 });
  await send(guest, 'close-round');
  await send(host, 'close-round', 1);
  expect(arena.phase).toBe('playing');
  await send(host, 'close-round');
  expect(arena).toMatchObject({ phase: 'ended', winner: null });
});

it.each(['jigsaw', 'memory', 'tubes', 'bricks'] as const)(
  'restores a playing %s room and schedules progress before the round deadline',
  async (game: Mini) => {
    vi.useFakeTimers();
    const now = Date.now(), deadline = now + 180_000;
    const round = { ...defaultRound(), game, seconds: 180 };
    const state = {
      arena: { host: 'host', phase: 'playing', index: 0, rounds: [round], deadline,
        pausedAt: 0, version: 1, players: [{ id: 'host', status: 'playing', pct: 0, seq: 0 }] },
      creds: { host: { token: 'hash' } }, expires: deadline + 60_000,
    };
    const packets: {type: string}[] = [];
    const ws = { readyState: WebSocket.OPEN, deserializeAttachment: () => ({id:'host', token:'hash'}),
      send: (message: string) => packets.push(JSON.parse(message)) };
    const setAlarm = vi.fn(async (time: number) => {
      if (time <= 0) throw Error('setAlarm() cannot be called with an alarm time <= 0');
    });
    let ready: Promise<unknown>;
    const ctx = {
      storage: { get: async () => state, getAlarm: async () => deadline, setAlarm,
        list: async () => new Map([['board:host', makeBoard(round, 42)]]), put: vi.fn() },
      blockConcurrencyWhile: (run: () => Promise<unknown>) => (ready = run()),
      getWebSockets: () => [ws],
    };
    const room = new EliminationRoom(ctx as never, {});
    await ready!;
    // The first move after wake-up need not change the player's percentage.
    await room.webSocketMessage(ws as never, JSON.stringify({type:'move', index:0, seq:1, move:{a:0,b:0}}));
    expect(packets.map(p => p.type)).toContain('ack');
    expect(packets.map(p => p.type)).not.toContain('error');
    expect(setAlarm.mock.calls.length).toBeGreaterThan(0);
    for (const [time] of setAlarm.mock.calls) {
      expect(time).toBeGreaterThan(0);
      expect(time).toBeLessThan(deadline);
    }
  },
);
