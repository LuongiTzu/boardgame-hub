import Dexie, { type Table } from 'dexie';
import type { Command } from '../../shared/game';
export type Session = { code: string; playerId: string; token: string; recovery: string; name: string; savedAt: number };
export type LocalScore = { id: string; name: string; score: number };
export type HistoryItem = { id: string; code: string; savedAt: number; winner: string; players: { name: string; role?: string }[] };
class AppDB extends Dexie {
  sessions!: Table<Session, string>;
  pending!: Table<{ key: string; command: Command }, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  history!: Table<HistoryItem, string>;
  constructor() { super('boardgamewithlu'); this.version(1).stores({ sessions: 'code, savedAt', pending: 'key', settings: 'key', history: 'id, savedAt' }); }
}
export const db = new AppDB();
