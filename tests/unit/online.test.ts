import { describe, expect, it } from 'vitest';
import { applyOnlineCommand, newOnlineGame, onlineTask, onlineView, pauseOnline, type OnlineCommand, type OnlineGame } from '../../shared/online';
import { allRoles, suggestRoles, type MRole } from '../../shared/games/werewolf-moderator';
import { defaultSpySetup, suggestSpyCounts } from '../../shared/games/spy-setup';

function room(gameId: 'werewolf' | 'spy', count = 7) {
  const game = newOnlineGame('ABCDEFGH', { id: 'host', name: 'Lu', host: true, alive: true }, gameId);
  game.players.push(...Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, host: false, alive: true, score: 0 })));
  return game;
}
function command(game: OnlineGame, actor: string, input: Omit<OnlineCommand, 'id' | 'phaseId'>) {
  return applyOnlineCommand(game, actor, { ...input, id: crypto.randomUUID(), phaseId: game.phaseId });
}
function startWolf(count = 7, roleCounts = suggestRoles(count)) {
  let game = command(room('werewolf', count), 'host', { type: 'start', counts: roleCounts });
  for (const p of game.players.filter(p => !p.host)) game = command(game, p.id, { type: 'seen' });
  return command(game, 'host', { type: 'next' });
}

describe('multiplayer house rules and private projections', () => {
  it('starts the full role set and requires every card before night', () => {
    const counts = Object.fromEntries(allRoles.map(role => [role, 1])) as Record<MRole, number>;
    let game = command(room('werewolf', allRoles.length), 'host', { type: 'start', counts });
    expect(game.phase).toBe('deal');
    expect(new Set(game.wolf!.players.map(p => p.role)).size).toBe(allRoles.length);
    expect(() => command(game, 'host', { type: 'next' })).toThrow('chưa xem');
    for (const p of game.players.filter(p => !p.host)) game = command(game, p.id, { type: 'seen' });
    game = command(game, 'host', { type: 'next' });
    const cupid = game.wolf!.players.find(p => p.role === 'cupid')!;
    expect(onlineTask(game, cupid.id)?.count).toBe(2);
  });
  it('does not send roles, host state, choices, or someone else’s messages to a villager', () => {
    const game = startWolf();
    const id = game.wolf!.players.find(p => p.role === 'villager')!.id;
    game.messages.other = ['secret inspection'];
    const view = onlineView(game, id, new Set());
    expect(view.hostWolf).toBeUndefined(); expect(view.choices).toBeUndefined(); expect(view.actors).toBeUndefined();
    expect(view.players.every(p => p.role === undefined)).toBe(true);
    expect(view.messages).toEqual([]); expect(view.phaseLabel).toBe('Đêm · Cả làng ngủ');
  });
  it('records wolf choices once, rejects stale turns and unauthorized host actions', () => {
    let game = startWolf();
    const actor = game.wolf!.players.find(p => p.role === 'wolf')!.id;
    const target = onlineTask(game, actor)!.targets[0];
    const action: OnlineCommand = { id: crypto.randomUUID(), phaseId: game.phaseId, type: 'action', targets: [target] };
    game = applyOnlineCommand(game, actor, action);
    expect(applyOnlineCommand(game, actor, action)).toBe(game);
    expect(() => command(game, actor, { type: 'next' })).toThrow('quản trò');
    game = command(game, 'host', { type: 'next' });
    expect(game.wolf!.wolfTarget).toBe(target);
    expect(() => applyOnlineCommand(game, actor, { ...action, id: crypto.randomUUID() })).toThrow('Lượt đã thay đổi');
  });
  it('commits a seer inspection only once and only returns it to the seer and host', () => {
    let game = startWolf(4);
    game = command(game, 'host', { type: 'next' });
    const actor = game.wolf!.players.find(p => p.role === 'seer')!.id;
    const target = game.wolf!.players.find(p => p.role === 'wolf')!.id;
    game = command(game, actor, { type: 'action', targets: [target] });
    expect(onlineView(game, actor, new Set()).messages[0]).toContain('là Sói');
    expect(() => command(game, actor, { type: 'action', targets: [target] })).toThrow('đã được chốt');
    expect(onlineView(game, target, new Set()).messages).toEqual([]);
  });
  it('prevents hunter self-targeting and supports host entry on behalf of disconnected players', () => {
    const counts = suggestRoles(7); counts.hunter = 1; counts.villager--;
    let game = startWolf(7, counts);
    while (game.wolf!.players.find(p => onlineTask(game, p.id)?.label === 'KÉO THEO') === undefined)
      game = command(game, 'host', { type: 'next' });
    const actor = game.wolf!.players.find(p => p.role === 'hunter')!.id;
    expect(() => command(game, actor, { type: 'action', targets: [actor] })).toThrow('không thể được chọn');
    const target = onlineTask(game, actor)!.targets[0];
    game = command(game, 'host', { type: 'action', actorId: actor, targets: [target] });
    expect(game.wolf!.hunterTarget).toBe(target);
  });
  it('pauses on host disconnect, retains actions and resumes the same turn', () => {
    let game = startWolf(4);
    const phaseId = game.phaseId;
    game = pauseOnline(game, 'host-offline', Date.now());
    expect(() => command(game, 'host', { type: 'next' })).toThrow('tạm dừng');
    game = command(game, 'host', { type: 'resume' });
    expect(game.phaseId).toBe(phaseId); expect(game.paused).toBe(false);
  });
  it('keeps first elimination hidden for seven players, delays White guess, and scores only once', () => {
    const setup = { ...defaultSpySetup(), scoring: true, count: 7, counts: suggestSpyCounts(7), wordMode: 'custom' as const, civilianWord: 'Mèo', spyWord: 'Hổ' };
    let game = command(room('spy'), 'host', { type: 'start', spySetup: setup });
    const white = game.spy!.players.find(p => p.role === 'white')!.id;
    const spyPlayer = game.spy!.players.find(p => p.role === 'spy')!.id;
    const view = onlineView(game, spyPlayer, new Set());
    expect(view.secret?.title).toBe('Hổ'); expect(JSON.stringify(view)).not.toContain('Mèo');
    for (const p of game.players.filter(p => !p.host)) game = command(game, p.id, { type: 'seen' });
    game = command(game, 'host', { type: 'next' });
    while (game.phase === 'clues') game = command(game, 'host', { type: 'next' });
    game = command(game, 'host', { type: 'next' });
    game = command(game, 'host', { type: 'next', targets: [white] });
    expect(game.phase).toBe('clues');
    expect(onlineView(game, spyPlayer, new Set()).players.find(p => p.id === white)?.role).toBeUndefined();
    expect(game.spy!.players.find(p => p.id === white)?.alive).toBe(false);
    while (game.phase === 'clues') game = command(game, 'host', { type: 'next' });
    game = command(game, 'host', { type: 'next' });
    expect(onlineView(game, spyPlayer, new Set()).quota).toBe(3);
    game = command(game, 'host', { type: 'next', targets: game.spy!.players.filter(p => p.alive).slice(0, 3).map(p => p.id) });
    game = command(game, 'host', { type: 'next' });
    expect(game.phase).toBe('white-guess');
    expect(() => command(game, spyPlayer, { type: 'guess', text: 'Mèo' })).toThrow('lượt đoán');
    game = command(game, white, { type: 'guess', text: 'Mèo' });
    expect(game.phase).toBe('ended'); expect(game.players.find(p => p.id === white)?.score).toBe(5);
    game = command(game, 'host', { type: 'timer', seconds: 0 });
    expect(game.players.find(p => p.id === white)?.score).toBe(5);
  });
  it('retains two clue rounds before the first vote for four players', () => {
    const setup = { ...defaultSpySetup(), count: 4, counts: suggestSpyCounts(4) };
    let game = command(room('spy', 4), 'host', { type: 'start', spySetup: setup });
    for (const p of game.players.filter(p => !p.host)) game = command(game, p.id, { type: 'seen' });
    game = command(game, 'host', { type: 'next' });
    for (let i = 0; i < 4; i++) game = command(game, 'host', { type: 'next' });
    expect(game.spy!.clueRound).toBe(2); expect(game.phase).toBe('clues');
  });
});
