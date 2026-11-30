export type Role = 'wolf' | 'seer' | 'villager';
export type Phase = 'lobby' | 'wolves' | 'seer' | 'day' | 'vote' | 'ended';
export type Player = { id: string; name: string; host: boolean; alive: boolean; role?: Role };
export type Command = {
  id: string; phaseId: string;
  type: 'start' | 'action' | 'next' | 'pause' | 'resume' | 'extend' | 'reset' | 'remove';
  target?: string | null; wolves?: number;
};
export type Game = {
  gameId?: 'werewolf'; mode?: 'multiplayer';
  code: string; players: Player[]; phase: Phase; phaseId: string; round: number;
  version: number; paused: boolean; pauseReason?: 'host-offline' | 'manual';
  deadline: number | null; remainingMs: number; actions: Record<string, string | null>;
  inspections: Record<string, { round: number; target: string; wolf: boolean }[]>;
  pendingKill: string | null; winner?: 'village' | 'wolves';
  log: { id: string; text: string }[]; processed: string[];
};
export const roleNames: Record<Role, string> = { wolf: 'Ma Sói', seer: 'Tiên tri', villager: 'Dân làng' };
export const phaseNames: Record<Phase, string> = {
  lobby: 'Phòng chờ', wolves: 'Đêm · Sói hành động', seer: 'Đêm · Tiên tri hành động',
  day: 'Ban ngày · Thảo luận', vote: 'Ban ngày · Biểu quyết', ended: 'Ván đã kết thúc',
};
export function newGame(code: string, host: Player): Game {
  return { gameId: 'werewolf', mode: 'multiplayer', code, players: [host], phase: 'lobby', phaseId: crypto.randomUUID(), round: 0,
    version: 1, paused: false, deadline: null, remainingMs: 0, actions: {}, inspections: {},
    pendingKill: null, log: [], processed: [] };
}
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function log(g: Game, text: string) {
  g.log = [...g.log, { id: crypto.randomUUID(), text }].slice(-60);
}
function move(g: Game, phase: Phase, now: number) {
  g.phase = phase; g.phaseId = crypto.randomUUID(); g.actions = {};
  const seconds = phase === 'day' ? 180 : 90;
  g.deadline = phase === 'lobby' || phase === 'ended' ? null : now + seconds * 1000;
}
function finishIfWon(g: Game, now: number) {
  const living = g.players.filter(p => !p.host && p.alive);
  const wolves = living.filter(p => p.role === 'wolf').length;
  if (wolves === 0 || wolves >= living.length - wolves) {
    g.winner = wolves === 0 ? 'village' : 'wolves';
    move(g, 'ended', now); g.paused = false; delete g.pauseReason;
    log(g, g.winner === 'village' ? 'Dân làng chiến thắng!' : 'Phe Sói chiến thắng!');
    return true;
  }
  return false;
}
function selectedTarget(actions: Record<string, string | null>): string | null {
  const tally = new Map<string, number>();
  for (const target of Object.values(actions)) tally.set(target ?? 'skip', (tally.get(target ?? 'skip') ?? 0) + 1);
  const ranked = [...tally].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] === ranked[1]?.[1] || ranked[0][0] === 'skip') return null;
  return ranked[0][0];
}
function dawn(g: Game, now: number) {
  const victim = g.players.find(p => p.id === g.pendingKill);
  if (victim) { victim.alive = false; log(g, `Sáng ngày ${g.round}: ${victim.name} đã bị loại trong đêm.`); }
  else log(g, `Sáng ngày ${g.round}: Không ai bị loại trong đêm.`);
  g.pendingKill = null;
  if (!finishIfWon(g, now)) move(g, 'day', now);
}
export function pauseGame(game: Game, reason: 'host-offline' | 'manual', now: number): Game {
  if (game.paused || game.phase === 'lobby' || game.phase === 'ended') return game;
  const g = structuredClone(game);
  g.paused = true; g.pauseReason = reason;
  g.remainingMs = Math.max(0, (g.deadline ?? now) - now); g.deadline = null; g.version++;
  return g;
}
export function canAct(g: Game, p: Player): boolean {
  if (p.host || !p.alive || g.paused) return false;
  return (g.phase === 'wolves' && p.role === 'wolf') || (g.phase === 'seer' && p.role === 'seer') || g.phase === 'vote';
}
export function applyCommand(game: Game, playerId: string, cmd: Command, now = Date.now(), random = Math.random): Game {
  requireThat(typeof cmd.id === 'string' && /^[\w-]{8,80}$/.test(cmd.id), 'Mã thao tác không hợp lệ.');
  const key = `${playerId}:${cmd.id}`;
  if (game.processed.includes(key)) return game;
  const g = structuredClone(game);
  const actor = g.players.find(p => p.id === playerId);
  requireThat(actor, 'Bạn không còn trong phòng này.');
  requireThat(cmd.phaseId === g.phaseId, 'Lượt đã thay đổi. Hãy đồng bộ lại trước khi thao tác.');
  requireThat(cmd.type === 'action' || actor.host, 'Chỉ quản trò được thực hiện thao tác này.');
  switch (cmd.type) {
    case 'start': {
      requireThat(g.phase === 'lobby', 'Ván đã bắt đầu.');
      const players = g.players.filter(p => !p.host);
      requireThat(players.length >= 4 && players.length <= 20, 'Cần từ 4 đến 20 người chơi, ngoài quản trò.');
      const wolves = cmd.wolves ?? 1;
      requireThat(Number.isInteger(wolves) && wolves >= 1 && wolves < players.length / 2, 'Số Sói phải ít hơn một nửa người chơi.');
      const roles: Role[] = [...Array<Role>(wolves).fill('wolf'), 'seer', ...Array<Role>(players.length - wolves - 1).fill('villager')];
      for (let i = roles.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [roles[i], roles[j]] = [roles[j], roles[i]]; }
      players.forEach((p, i) => { p.role = roles[i]; p.alive = true; });
      g.round = 1; g.log = []; g.inspections = {}; g.winner = undefined;
      move(g, 'wolves', now); log(g, 'Ván bắt đầu. Cả làng đi ngủ.'); break;
    }
    case 'action': {
      requireThat(canAct(g, actor), 'Bạn chưa thể hành động trong lượt này.');
      requireThat(g.deadline !== null && now < g.deadline, 'Đã hết giờ. Chờ quản trò gia hạn hoặc chốt lượt.');
      requireThat(cmd.target === null || typeof cmd.target === 'string', 'Hãy chọn một mục tiêu.');
      const target = g.players.find(p => p.id === cmd.target && !p.host && p.alive);
      requireThat(cmd.target === null || target, 'Mục tiêu không hợp lệ.');
      if (g.phase === 'wolves') requireThat(!target || target.role !== 'wolf', 'Không thể chọn đồng đội Sói.');
      if (g.phase === 'seer') {
        requireThat(target && target.id !== actor.id, 'Hãy chọn một người chơi khác.');
        requireThat(!(actor.id in g.actions), 'Bạn đã soi trong đêm này.');
        (g.inspections[actor.id] ??= []).push({ round: g.round, target: target.id, wolf: target.role === 'wolf' });
      }
      g.actions[actor.id] = cmd.target ?? null; break;
    }
    case 'next': {
      requireThat(!g.paused, 'Hãy tiếp tục ván trước khi chuyển lượt.');
      if (g.phase === 'wolves') {
        g.pendingKill = selectedTarget(g.actions);
        if (g.players.some(p => p.alive && p.role === 'seer')) move(g, 'seer', now);
        else dawn(g, now);
      } else if (g.phase === 'seer') dawn(g, now);
      else if (g.phase === 'day') move(g, 'vote', now);
      else if (g.phase === 'vote') {
        const victim = g.players.find(p => p.id === selectedTarget(g.actions));
        if (victim) { victim.alive = false; log(g, `${victim.name} bị loại sau biểu quyết.`); }
        else log(g, 'Biểu quyết kết thúc: không ai bị loại.');
        if (!finishIfWon(g, now)) { g.round++; move(g, 'wolves', now); log(g, `Đêm ${g.round}: Cả làng đi ngủ.`); }
      } else throw new Error('Không thể chuyển lượt lúc này.');
      break;
    }
    case 'pause': {
      const paused = pauseGame(g, 'manual', now);
      Object.assign(g, paused); break;
    }
    case 'resume': {
      requireThat(g.paused, 'Ván đang diễn ra.');
      g.paused = false; delete g.pauseReason; g.deadline = now + g.remainingMs; break;
    }
    case 'extend': {
      requireThat(g.phase !== 'lobby' && g.phase !== 'ended', 'Chưa có lượt đang chơi.');
      if (g.paused) g.remainingMs += 60_000;
      else g.deadline = Math.max(now, g.deadline ?? now) + 60_000;
      break;
    }
    case 'remove': {
      requireThat(g.phase === 'lobby', 'Chỉ xóa người chơi trong phòng chờ.');
      requireThat(g.players.some(p => p.id === cmd.target && !p.host), 'Không thể xóa quản trò.');
      g.players = g.players.filter(p => p.id !== cmd.target); break;
    }
    case 'reset': {
      requireThat(g.phase === 'ended', 'Chỉ tạo ván tiếp theo sau khi ván hiện tại kết thúc.');
      g.players.forEach(p => { delete p.role; p.alive = true; });
      g.round = 0; g.paused = false; delete g.pauseReason; delete g.winner;
      g.inspections = {}; g.pendingKill = null; g.log = []; move(g, 'lobby', now); break;
    }
    default: throw new Error('Thao tác không được hỗ trợ.');
  }
  g.processed = [...g.processed, key].slice(-500); g.version++; return g;
}

export type RoomView = {
  gameId: 'werewolf'; mode: 'multiplayer';
  code: string; version: number; phaseId: string; phase: Phase | 'night'; phaseLabel: string;
  round: number; me: Player; players: (Player & { online: boolean })[];
  paused: boolean; pauseReason?: string; deadline: number | null; remainingMs: number;
  canAct: boolean; action?: string | null; actions?: Record<string, string | null>;
  inspections: { round: number; target: string; wolf: boolean }[];
  log: Game['log']; winner?: Game['winner']; serverTime: number;
};
export function viewFor(g: Game, playerId: string, online: Set<string>, now = Date.now()): RoomView {
  const me = g.players.find(p => p.id === playerId);
  requireThat(me, 'Bạn không còn trong phòng này.');
  const isNight = g.phase === 'wolves' || g.phase === 'seer';
  const myNight = (g.phase === 'wolves' && me.role === 'wolf') || (g.phase === 'seer' && me.role === 'seer');
  const visiblePhase = isNight && !me.host && !myNight ? 'night' : g.phase;
  return {
    gameId: 'werewolf', mode: 'multiplayer',
    code: g.code, version: g.version, phaseId: g.phaseId,
    phase: visiblePhase, phaseLabel: visiblePhase === 'night' ? 'Ban đêm · Cả làng đang ngủ' : phaseNames[visiblePhase],
    round: g.round, me: { ...me },
    players: g.players.map(p => ({ id: p.id, name: p.name, host: p.host, alive: p.alive, online: online.has(p.id),
      ...(me.host || p.id === me.id || g.phase === 'ended' || (me.role === 'wolf' && p.role === 'wolf') ? { role: p.role } : {}) })),
    paused: g.paused, pauseReason: g.pauseReason, deadline: isNight && !me.host && !myNight ? null : g.deadline,
    remainingMs: isNight && !me.host && !myNight ? 0 : g.remainingMs,
    canAct: canAct(g, me) && (g.deadline ?? 0) > now,
    ...(me.id in g.actions ? { action: g.actions[me.id] } : {}),
    ...(me.host ? { actions: { ...g.actions } } : {}),
    inspections: g.inspections[me.id] ?? [], log: g.log, winner: g.winner, serverTime: now,
  };
}
