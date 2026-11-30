import { describe, expect, it } from 'vitest';
import { applyCommand, newGame, pauseGame, viewFor, type Command, type Game } from '../../shared/game';

function lobby() {
  const g = newGame('ABCDEFGH', { id: 'host', name: 'Lu', host: true, alive: true });
  g.players.push(...Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `Bạn ${i}`, host: false, alive: true })));
  return g;
}
function command(g: Game, type: Command['type'], extras: Partial<Command> = {}): Command {
  return { id: crypto.randomUUID(), phaseId: g.phaseId, type, ...extras };
}
function started() { const g = lobby(); return applyCommand(g, 'host', command(g, 'start'), 1000, () => 0.25); }
describe('authoritative Werewolf rules', () => {
  it('assigns exactly one seer, requested wolves and no moderator role', () => {
    const g = started();
    expect(g.players.filter(p => p.role === 'wolf')).toHaveLength(1);
    expect(g.players.filter(p => p.role === 'seer')).toHaveLength(1);
    expect(g.players[0].role).toBeUndefined(); expect(g.phase).toBe('wolves');
  });
  it('validates player count and wolf balance', () => {
    const g = lobby(); expect(() => applyCommand(g, 'host', command(g, 'start', { wolves: 3 }))).toThrow('ít hơn');
    g.players = g.players.slice(0, 4); expect(() => applyCommand(g, 'host', command(g, 'start'))).toThrow('4 đến 20');
  });
  it('never leaks roles, actions or seer results to a villager', () => {
    const g = started(); const villager = g.players.find(p => p.role === 'villager')!;
    const seer = g.players.find(p => p.role === 'seer')!;
    g.inspections[seer.id] = [{ target: 'p4', round: 1, wolf: true }]; g.actions['p0'] = 'p1';
    const view = viewFor(g, villager.id, new Set(), 2000);
    expect(view.players.filter(p => p.id !== villager.id).every(p => p.role === undefined)).toBe(true);
    expect(view.inspections).toEqual([]); expect(view.actions).toBeUndefined();
    expect(view.phase).toBe('night'); expect(view.deadline).toBeNull();
  });
  it('only exposes teammates to wolves and all roles to moderator', () => {
    const l = lobby(); const g = applyCommand(l, 'host', command(l, 'start', { wolves: 2 }), 1000, () => .3);
    const wolf = g.players.find(p => p.role === 'wolf')!;
    expect(viewFor(g, wolf.id, new Set()).players.filter(p => p.role).map(p => p.role)).toEqual(['wolf', 'wolf']);
    expect(viewFor(g, 'host', new Set()).players.filter(p => p.role)).toHaveLength(6);
  });
  it('rejects impersonation, wrong turn and stale phase submissions', () => {
    const g = started(); const villager = g.players.find(p => p.role === 'villager')!;
    expect(() => applyCommand(g, villager.id, command(g, 'next'))).toThrow('quản trò');
    expect(() => applyCommand(g, villager.id, command(g, 'action', { target: null }), 2000)).toThrow('chưa thể');
    expect(() => applyCommand(g, 'intruder', command(g, 'next'))).toThrow('không còn');
    expect(() => applyCommand(g, 'host', command(g, 'next', { phaseId: 'old' }))).toThrow('Lượt đã thay đổi');
  });
  it('deduplicates a retried transition even after its phase changed', () => {
    const g = started(); const cmd = command(g, 'next');
    const next = applyCommand(g, 'host', cmd, 2000);
    expect(applyCommand(next, 'host', cmd, 3000)).toBe(next); expect(next.phase).toBe('seer');
  });
  it('pauses on host loss, preserves actions and resumes remaining time', () => {
    let g = started(); const wolf = g.players.find(p => p.role === 'wolf')!;
    const target = g.players.find(p => p.role === 'villager')!;
    g = applyCommand(g, wolf.id, command(g, 'action', { target: target.id }), 2000);
    const paused = pauseGame(g, 'host-offline', 10_000);
    expect(paused.remainingMs).toBe(81_000); expect(paused.actions[wolf.id]).toBe(target.id);
    expect(() => applyCommand(paused, 'host', command(paused, 'next'))).toThrow('tiếp tục');
    const resumed = applyCommand(paused, 'host', command(paused, 'resume'), 40_000);
    expect(resumed.deadline).toBe(121_000); expect(resumed.phaseId).toBe(g.phaseId);
  });
  it('does not advance automatically when a player leaves or time expires', () => {
    const g = started(); const wolf = g.players.find(p => p.role === 'wolf')!;
    expect(viewFor(g, wolf.id, new Set(), 95_000).phase).toBe('wolves');
    expect(() => applyCommand(g, wolf.id, command(g, 'action', { target: null }), 95_000)).toThrow('hết giờ');
    const extended = applyCommand(g, 'host', command(g, 'extend'), 95_000); expect(extended.deadline).toBe(155_000);
  });
  it('preserves role, turn and accepted action across serialized reload', () => {
    let g = started(); const wolf = g.players.find(p => p.role === 'wolf')!;
    g = applyCommand(g, wolf.id, command(g, 'action', { target: null }), 2000);
    const restored: Game = JSON.parse(JSON.stringify(g));
    expect(viewFor(restored, wolf.id, new Set([wolf.id]), 2500)).toEqual(viewFor(g, wolf.id, new Set([wolf.id]), 2500));
  });
  it('allows one seer inspection per night and delays night elimination until dawn', () => {
    let g = started(); const wolf = g.players.find(p => p.role === 'wolf')!; const seer = g.players.find(p => p.role === 'seer')!;
    g = applyCommand(g, wolf.id, command(g, 'action', { target: seer.id }), 2000);
    g = applyCommand(g, 'host', command(g, 'next'), 3000);
    expect(g.players.find(p => p.id === seer.id)?.alive).toBe(true);
    g = applyCommand(g, seer.id, command(g, 'action', { target: wolf.id }), 4000);
    expect(g.inspections[seer.id][0].wolf).toBe(true);
    expect(() => applyCommand(g, seer.id, command(g, 'action', { target: wolf.id }), 4500)).toThrow('đã soi');
    g = applyCommand(g, 'host', command(g, 'next'), 5000);
    expect(g.phase).toBe('day'); expect(g.players.find(p => p.id === seer.id)?.alive).toBe(false);
  });
  it('does not eliminate anyone on a tied vote', () => {
    let g = started(); g.phase = 'vote'; g.actions = { p0: 'p1', p1: 'p2' };
    g = applyCommand(g, 'host', command(g, 'next'), 2000);
    expect(g.players.every(p => p.alive)).toBe(true); expect(g.round).toBe(2);
  });
  it('ends when the last wolf is eliminated, then resets without old roles', () => {
    let g = started(); const wolf = g.players.find(p => p.role === 'wolf')!;
    g.phase = 'vote'; g.actions = { p1: wolf.id };
    g = applyCommand(g, 'host', command(g, 'next'), 2000);
    expect(g.winner).toBe('village'); expect(g.phase).toBe('ended');
    g = applyCommand(g, 'host', command(g, 'reset'), 3000);
    expect(g.phase).toBe('lobby'); expect(g.players.every(p => p.role === undefined && p.alive)).toBe(true);
  });
});
