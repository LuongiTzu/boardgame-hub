import Dexie, { type Table } from 'dexie';
import type { Command } from '../../shared/game';
import type { OnlineCommand } from '../../shared/online';
import type { GameId, PlayMode } from '../../shared/catalog';
import type { ModeratorGame } from '../../shared/games/werewolf-moderator';
export type Session = { protocol?: 1 | 2; code: string; playerId: string; token: string; recovery: string; name: string; savedAt: number; gameId?: GameId; mode?: PlayMode };
export type HostDraft = { gameId: GameId; hostName: string; players: string[]; notes: string; updatedAt: number };
export type LocalScore = { id: string; name: string; score: number };
export type HistoryItem = { id: string; code: string; gameId?: GameId; savedAt: number; winner: string; players: { name: string; role?: string }[] };
class AppDB extends Dexie {
  sessions!: Table<Session, string>;
  pending!: Table<{ key: string; command: Command | OnlineCommand }, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  history!: Table<HistoryItem, string>;
  hostDrafts!: Table<HostDraft, GameId>;
  moderatorRuns!: Table<{id:string;game:ModeratorGame;undo:ModeratorGame[]},string>;
  constructor() {
    super('boardgamewithlu');
    this.version(1).stores({ sessions: 'code, savedAt', pending: 'key', settings: 'key', history: 'id, savedAt' });
    this.version(2).stores({ hostDrafts: 'gameId, updatedAt' });
    this.version(3).stores({ moderatorRuns: 'id' });
  }
}
export const db = new AppDB();
