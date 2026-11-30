import { describe, expect, it } from 'vitest';
import { onlineSelection } from '../../shared/catalog';
describe('room game selection', () => {
  it('keeps existing clients compatible and tags newly selected Werewolf rooms', () => {
    expect(onlineSelection({})).toEqual({ gameId: 'werewolf', mode: 'multiplayer' });
    expect(onlineSelection({ gameId: 'werewolf', mode: 'multiplayer' })).toEqual({ gameId: 'werewolf', mode: 'multiplayer' });
  });
  it('never silently substitutes Werewolf for an unavailable game or local mode', () => {
    expect(() => onlineSelection({ gameId: 'spy', mode: 'multiplayer' })).toThrow('đang được chuẩn bị');
    expect(() => onlineSelection({ gameId: 'unknown' })).toThrow('không được hỗ trợ');
    expect(() => onlineSelection({ gameId: 'werewolf', mode: 'moderator' })).toThrow('không tạo phòng online');
  });
});
