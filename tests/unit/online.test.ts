import { describe, expect, it, vi } from 'vitest';
import * as spyEngine from '../../shared/games/spy-moderator';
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
  it('closes the wolf turn using submitted votes even when other wolves have not replied', () => {
    const counts = { ...Object.fromEntries(allRoles.map(role => [role, 0])), wolf: 3, seer: 1, villager: 4 } as Record<MRole, number>;
    let game = startWolf(8, counts);
    const actors = game.wolf!.players.filter(p => p.role === 'wolf');
    const target = onlineTask(game, actors[0].id)!.targets[0];
    game = command(game, actors[0].id, { type: 'action', targets: [target] });
    const host = onlineView(game, 'host', new Set(['host', actors[0].id]));
    expect(host.actors).toHaveLength(3);
    expect(host.players.filter(p => actors.some(a => a.id === p.id) && !p.online)).toHaveLength(2);
    expect(onlineView(game, actors[0].id, new Set()).task?.effectRole).toBe('wolf');
    game = command(game, 'host', { type: 'next' });
    expect(game.wolf!.wolfTarget).toBe(target);
  });
  it('randomly resolves only tied leaders once and excludes lower voted or unselected targets', () => {
    const counts = { ...Object.fromEntries(allRoles.map(role => [role, 0])), wolf: 3, seer: 1, villager: 4 } as Record<MRole, number>;
    let base = startWolf(8, counts);
    const actors = base.wolf!.players.filter(p => p.role === 'wolf');
    const targets = onlineTask(base, actors[0].id)!.targets;
    base = command(base, actors[0].id, { type: 'action', targets: [targets[0]] });
    base = command(base, actors[1].id, { type: 'action', targets: [targets[1]] });
    const draw = vi.spyOn(spyEngine, 'randomSpyIndex').mockReturnValue(1);
    try {
      const cmd: OnlineCommand = { id: crypto.randomUUID(), phaseId: base.phaseId, type: 'next' };
      const resolved = applyOnlineCommand(base, 'host', cmd);
      expect(draw).toHaveBeenCalledWith(2);
      expect(resolved.wolf!.wolfTarget).toBe(targets[1]);
      expect(applyOnlineCommand(resolved, 'host', cmd)).toBe(resolved);
      expect(draw).toHaveBeenCalledTimes(1);
      draw.mockClear();
      const majority = command(base, actors[2].id, { type: 'action', targets: [targets[0]] });
      draw.mockReturnValue(0);
      expect(command(majority, 'host', { type: 'next' }).wolf!.wolfTarget).toBe(targets[0]);
    } finally { draw.mockRestore(); }
  });
  it('allows a host wolf override or explicit skip but rejects allies, invalid targets and player overrides', () => {
    let game = startWolf(4);
    const actor = game.wolf!.players.find(p => p.role === 'wolf')!;
    const targets = onlineTask(game, actor.id)!.targets;
    game = command(game, actor.id, { type: 'action', targets: [targets[0]] });
    expect(command(game, 'host', { type: 'next', targets: [targets[1]] }).wolf!.wolfTarget).toBe(targets[1]);
    expect(command(game, 'host', { type: 'next', targets: [] }).wolf!.wolfTarget).toBeUndefined();
    expect(() => command(game, 'host', { type: 'next', targets: [actor.id] })).toThrow('không thể');
    expect(() => command(game, 'host', { type: 'next', targets: ['missing'] })).toThrow('không thể');
    expect(() => command(game, actor.id, { type: 'next', targets: [targets[1]] })).toThrow('quản trò');
    const empty = startWolf(4);
    expect(command(empty, 'host', { type: 'next' }).wolf!.wolfTarget).toBeUndefined();
  });
  it('keeps the daytime tie and majority blank vote rules unchanged', () => {
    let game = startWolf(7);
    while (game.phase === 'night') game = command(game, 'host', { type: 'next' });
    game = command(game, 'host', { type: 'next' });
    expect(game.phase).toBe('vote');
    const players = game.players.filter(p => !p.host);
    let tied = command(game, players[0].id, { type: 'action', targets: [players[2].id] });
    tied = command(tied, players[1].id, { type: 'action', targets: [players[3].id] });
    expect(command(tied, 'host', { type: 'next' }).wolf!.players.every(p => p.alive)).toBe(true);
    let blank = command(game, players[0].id, { type: 'action', targets: [players[2].id] });
    for (const p of players.slice(1, 3)) blank = command(blank, p.id, { type: 'action', targets: [], kind: 'skip' });
    expect(command(blank, 'host', { type: 'next' }).wolf!.players.every(p => p.alive)).toBe(true);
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
  it('lets the first eliminated White guess immediately, protects the answer, and scores only once', () => {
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
    expect(game.phase).toBe('white-guess');
    expect(onlineView(game, spyPlayer, new Set()).players.find(p => p.id === white)?.role).toBe('Kẻ Trắng');
    expect(JSON.stringify(onlineView(game, white, new Set()))).not.toContain('Mèo');
    expect(onlineView(game, white, new Set()).speaker).toBe(white);
    expect(game.spy!.players.find(p => p.id === white)?.alive).toBe(false);
    const missed=command(game,white,{type:'guess',text:'Sai'});
    expect(missed.phase).toBe('clues');expect(missed.spy!.voteRound).toBe(2);
    expect(onlineView(missed,spyPlayer,new Set()).quota).toBe(3);
    expect(()=>command(missed,white,{type:'guess',text:'Mèo'})).toThrow('lượt đoán');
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
  it('lets the host record clues out of order while player submissions remain limited to their own turn', () => {
    let game = command(room('spy', 4), 'host', { type: 'start' });
    for (const p of game.players.filter(p => !p.host)) game = command(game, p.id, { type: 'seen' });
    game = command(game, 'host', { type: 'next' });
    const [first, second, , last] = game.spy!.order;
    const phaseId = game.phaseId;
    game = command(game, 'host', { type: 'clue', actorId: last, text: 'Gợi ý nhập trước' });
    game = command(game, 'host', { type: 'clue', actorId: second, text: 'Gợi ý thứ hai' });
    expect(game.spy!.clueNotes?.[1]?.[last]).toBe('Gợi ý nhập trước');
    expect(game.spy!.spoken).toEqual([]); expect(game.phaseId).toBe(phaseId);
    expect(onlineView(game, 'host', new Set()).speaker).toBe(first);
    expect(() => command(game, last, { type: 'clue', text: 'Not my turn' })).toThrow('Chưa đến lượt');
    game = command(game, first, { type: 'clue', actorId: last, text: 'My own clue' });
    expect(game.spy!.clueNotes?.[1]?.[first]).toBe('My own clue');
    expect(game.spy!.clueNotes?.[1]?.[last]).toBe('Gợi ý nhập trước');
    expect(() => command(game, 'host', { type: 'clue', actorId: 'host', text: 'Invalid' })).toThrow('không tham gia');
    game = command(game, 'host', { type: 'clue', actorId: last, text: '' });
    expect(game.spy!.clueNotes?.[1]?.[last]).toBe('');
  });
});
