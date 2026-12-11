import { afterEach, expect, it, vi } from 'vitest';
import { defaultRound } from '../../shared/arena';
import { makeBoard, type Mini } from '../../shared/arena-games';
import { EliminationRoom } from '../../worker/arena-room';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { constructor(protected ctx: unknown) {} },
}));

afterEach(() => vi.useRealTimers());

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
