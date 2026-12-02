import * as legacy from './game';
import * as online from './online';
export type RoomGame = legacy.Game | online.OnlineGame;
export function isOnline(game: RoomGame): game is online.OnlineGame { return 'protocol' in game && game.protocol === 2; }
export function roomView(game: RoomGame, id: string, connected: Set<string>) {
  return isOnline(game) ? online.onlineView(game, id, connected) : legacy.viewFor(game, id, connected);
}
export function roomCommand(game: RoomGame, id: string, command: unknown, now: number, random: () => number): RoomGame {
  return isOnline(game) ? online.applyOnlineCommand(game, id, command as online.OnlineCommand, now)
    : legacy.applyCommand(game, id, command as legacy.Command, now, random);
}
export function roomPause(game: RoomGame, reason: 'host-offline' | 'manual', now: number): RoomGame {
  return isOnline(game) ? online.pauseOnline(game, reason, now) : legacy.pauseGame(game, reason, now);
}
