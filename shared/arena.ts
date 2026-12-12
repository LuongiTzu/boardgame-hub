import { games, type Round } from './arena-games';
export type Phase = 'lobby' | 'countdown' | 'playing' | 'results' | 'ended';
export type Seat = {
  id: string;
  name: string;
  status: 'watch' | 'playing' | 'passed' | 'out';
  toppedOut?: boolean;
  hitMine?: boolean;
  pct: number;
  seq: number;
};
export type Arena = {
  code: string;
  host: string;
  hostPlays: boolean;
  phase: Phase;
  rounds: Round[];
  index: number;
  quota: number;
  passed: string[];
  players: Seat[];
  pausedAt: number;
  deadline: number;
  roundId?: number;
  startedAt?: number;
  version: number;
  winner: string | null;
};
export type ConnectionReport = {
  samples: number;
  slow: number;
  reconnects: number;
  errors: number;
};
export const defaultRound = (): Round => ({
  game: 'memory',
  level: 0,
  seconds: 180,
  eliminate: 1,
});
export function validateRounds(rounds: Round[], count?: number) {
  if (!Array.isArray(rounds) || !rounds.length || rounds.length > 29)
    throw Error('Chọn từ 1 đến 29 vòng.');
  for (const [i, r] of rounds.entries()) {
    if (
      !r ||
      !Object.hasOwn(games, r.game) ||
      (r.imageId !== undefined && (r.game !== 'jigsaw' || typeof r.imageId !== 'string' || !/^[a-f0-9]{64}$/.test(r.imageId))) ||
      ![0, 1, 2].includes(r.level) ||
      (r.roleArt !== undefined && (typeof r.roleArt !== 'boolean' || !['bricks', 'memory'].includes(r.game))) ||
      (r.closeMode !== undefined && r.closeMode !== 'timed' && r.closeMode !== 'quota') ||
      !Number.isInteger(r.seconds) ||
      r.seconds < 30 ||
      r.seconds > (r.game === 'bricks' ? 1200 : 900) ||
      !Number.isInteger(r.eliminate) ||
      r.eliminate < 0 ||
      r.eliminate > 29
    )
      throw Error('Cấu hình vòng ' + (i + 1) + ' chưa hợp lệ.');
    if (count !== undefined) {
      count -= r.eliminate;
      if (count < 1 || (i === rounds.length - 1 && count !== 1))
        throw Error(
          'Kiểm tra số người bị loại. Sau chung kết phải còn đúng 1 người.',
        );
    }
  }
}
export function roundStart(room: Arena) {
  return room.startedAt ?? room.deadline - room.rounds[room.index].seconds * 1000;
}
export function beginRound(room: Arena, now: number) {
  room.roundId = now;
  delete room.startedAt;
  room.index++;
  room.passed = [];
  room.phase = 'countdown';
  room.deadline = now + 3000;
  for (const player of room.players) {
    if (player.status === 'passed') player.status = 'playing';
    player.pct = 0;
    player.seq = 0;
    delete player.toppedOut;
    delete player.hitMine;
  }
  room.quota = Math.max(
    1,
    room.players.filter((player) => player.status === 'playing').length -
      room.rounds[room.index].eliminate,
  );
  if (room.index === room.rounds.length - 1) room.quota = 1;
}
export function closeRound(room: Arena, now: number) {
  for (const player of room.players)
    if (player.status === 'playing') player.status = 'out';
  if (room.index === room.rounds.length - 1 || room.passed.length === 0) {
    room.phase = 'ended';
    room.winner = room.passed[0] ?? null;
    room.deadline = 0;
  } else {
    room.phase = 'results';
    room.deadline = now + 5000;
  }
}
export function finish(room: Arena, player: Seat, now: number) {
  if (
    room.phase !== 'playing' ||
    room.pausedAt ||
    (room.deadline !== 0 && now >= room.deadline) ||
    player.status !== 'playing'
  )
    return;
  const mines = room.rounds[room.index].game === 'mines';
  if (mines && room.passed.length >= room.quota) return;
  player.status = 'passed';
  player.pct = 100;
  room.passed.push(player.id);
  if (room.passed.length === room.quota && (room.rounds[room.index].closeMode === 'quota' || !mines || room.players.every(p => p.status !== 'playing'))) closeRound(room, now);
}
