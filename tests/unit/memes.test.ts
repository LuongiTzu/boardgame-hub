import { describe, expect, it } from 'vitest';
import { applyOnlineCommand, newOnlineGame, onlineView, type OnlineCommand, type OnlineGame } from '../../shared/online';
import { memeCatalog } from '../../shared/memes';

const setup = () => {
  const game = newOnlineGame('ABCDEFGH', { id: 'host', name: 'Host', host: true, alive: true }, 'werewolf');
  game.phase = 'day';
  game.players.push(...['dead1', 'dead2', 'dead3', 'alive'].map(id => ({ id, name: id, host: false, alive: id === 'alive' })));
  return game;
};
const act = (game: OnlineGame, actor: string, input: Omit<OnlineCommand, 'id' | 'phaseId'>, now = Date.now()) =>
  applyOnlineCommand(game, actor, { ...input, id: crypto.randomUUID(), phaseId: game.phaseId }, now);

describe('werewolf meme reactions', () => {
  it('has 34 distinct local images', () => {
    expect(memeCatalog).toHaveLength(34);
    expect(new Set(memeCatalog.map(item => item.id)).size).toBe(34);
  });
  it('broadcasts reactions without changing gameplay, and never exposes cooldowns of others', () => {
    const before = setup(); before.deadline = Date.now() + 30_000; before.choices.alive = { targets: ['dead1'] };
    const after = act(before, 'dead1', { type: 'meme', memeId: 'meme-1' });
    expect(after.phaseId).toBe(before.phaseId); expect(after.deadline).toBe(before.deadline);
    expect(after.choices).toEqual(before.choices); expect(after.players).toEqual(before.players);
    for (const p of after.players) expect(onlineView(after, p.id, new Set()).memes?.events).toHaveLength(1);
    expect(onlineView(after, 'alive', new Set()).memes?.nextSendAt).toBe(0);
  });
  it('checks permissions, known images, paused state, and public elimination status', () => {
    const game = setup();
    for (const id of ['alive', 'host']) expect(() => act(game, id, { type: 'meme', memeId: 'meme-1' })).toThrow('Chỉ người đã bị loại');
    game.phase = 'night'; // A night victim is still publicly alive until morning.
    expect(() => act(game, 'alive', { type: 'meme', memeId: 'meme-1' })).toThrow();
    expect(() => act(game, 'dead1', { type: 'meme', memeId: '../../bad' })).toThrow('không hợp lệ');
    expect(() => act(game, 'dead1', { type: 'meme-toggle', enabled: false })).toThrow('quản trò');
    game.paused = true;
    expect(() => act(game, 'dead1', { type: 'meme', memeId: 'meme-1' })).toThrow('tạm dừng');
    game.paused = false; game.gameId = 'spy';
    expect(() => act(game, 'dead1', { type: 'meme', memeId: 'meme-1' })).toThrow('Ma Sói');
    expect(onlineView(game, 'dead1', new Set()).memes).toBeUndefined();
  });
  it('enforces 10 seconds on the server and deduplicates retries', () => {
    const now = Date.now(), before = setup();
    const cmd: OnlineCommand = { id: crypto.randomUUID(), phaseId: before.phaseId, type: 'meme', memeId: 'meme-2' };
    let game = applyOnlineCommand(before, 'dead1', cmd, now);
    expect(applyOnlineCommand(game, 'dead1', cmd, now + 100)).toBe(game);
    expect(() => act(game, 'dead1', cmd, now + 9999)).toThrow('10 giây');
    game = act(game, 'dead1', { type: 'meme', memeId: 'meme-3' }, now + 10000);
    expect(game.memes?.events).toHaveLength(1);
    expect(game.memes?.events[0].memeId).toBe('meme-3');
  });
  it('lets living players send reactions only after confirming their daytime vote',()=>{
    let game=setup();game.phase='vote';
    expect(()=>act(game,'alive',{type:'meme',memeId:'meme-1'})).toThrow('đã gửi phiếu');
    game=act(game,'alive',{type:'action',kind:'skip',targets:[]});
    expect(game.memes?.events).toHaveLength(1);
    game=act(game,'alive',{type:'meme',memeId:'meme-5'});
    expect(game.memes?.events.at(-1)?.memeId).toBe('meme-5');
    game.phase='night';expect(()=>act(game,'alive',{type:'meme',memeId:'meme-1'})).toThrow('đã gửi phiếu');
  });
  it('keeps only two recent events and drops expired events on reconnect', () => {
    const now = Date.now(); let game = setup();
    for (const id of ['dead1', 'dead2', 'dead3']) game = act(game, id, { type: 'meme', memeId: 'meme-10' }, now);
    expect(game.memes?.events.map(e => e.senderId)).toEqual(['dead2', 'dead3']);
    game.memes!.events.forEach(e => e.expiresAt = now - 1);
    expect(onlineView(game, 'alive', new Set()).memes?.events).toEqual([]);
  });
  it('allows everyone at game end and preserves the host setting across reset', () => {
    let game = setup(); game.phase = 'ended';
    game = act(game, 'alive', { type: 'meme', memeId: 'meme-30' });
    game = act(game, 'host', { type: 'meme', memeId: 'meme-30' });
    game = act(game, 'host', { type: 'meme-toggle', enabled: false });
    expect(game.memes?.events).toEqual([]);
    expect(() => act(game, 'dead1', { type: 'meme', memeId: 'meme-1' })).toThrow('đã tắt');
    game = act(game, 'host', { type: 'reset' });
    expect(game.memes).toEqual({ enabled: false, events: [], nextSendAt: {} });
    expect(game.phase).toBe('lobby');
  });
});
