export type GameId = 'werewolf' | 'spy';
export type PlayMode = 'moderator' | 'multiplayer';
export type GameDefinition = {
  id: GameId;
  name: string;
  tagline: string;
  description: string;
  multiplayer: 'prototype' | 'planned';
};

// Shared catalog describes availability, not a game's rules.
export const games: readonly GameDefinition[] = [
  { id: 'werewolf', name: 'Ma Sói', tagline: 'Khi màn đêm buông xuống…',
    description: 'Những vai bí mật, những cuộc tranh luận và một ngôi làng đầy nghi ngờ.', multiplayer: 'prototype' },
  { id: 'spy', name: 'Kẻ gián điệp', tagline: 'Có một bí mật giữa chúng ta.',
    description: 'Nhận từ bí mật, đưa gợi ý và tìm người đang trà trộn. Quản trò chia vai, điều hành lượt và tính điểm cho cả nhóm.', multiplayer: 'planned' },
];
export const modes: { id: PlayMode; name: string; subtitle: string; description: string; features: string[] }[] = [
  { id: 'moderator', name: 'Chế độ quản trò', subtitle: 'Một thiết bị cho người điều hành',
    description: 'Chỉ quản trò sử dụng ứng dụng. Mọi người chơi trực tiếp và nhận thông báo bằng lời từ quản trò.',
    features: ['Chuẩn bị danh sách và ghi chú', 'Lưu trên thiết bị, dùng được offline', 'Công cụ riêng sẽ theo luật từng game'] },
  { id: 'multiplayer', name: 'Chế độ nhiều người chơi', subtitle: 'Mỗi người một màn hình',
    description: 'Quản trò vẫn điều hành ván. Người chơi vào phòng bằng điện thoại để nhận thông tin riêng và thông báo theo lượt.',
    features: ['Quản trò giữ quyền điều hành', 'Đồng bộ thông tin lên màn hình người chơi', 'Cần internet để tham gia phòng'] },
];
export function gameById(value: unknown): GameDefinition | undefined {
  return games.find(game => game.id === value);
}
export function onlineSelection(input: { gameId?: unknown; mode?: unknown }): { gameId: 'werewolf'; mode: 'multiplayer' } {
  // Requests from already-installed v0.1 clients have no metadata and remain compatible.
  const id = input.gameId === undefined ? 'werewolf' : input.gameId;
  const mode = input.mode === undefined ? 'multiplayer' : input.mode;
  if (mode !== 'multiplayer') throw new Error('Chế độ quản trò sử dụng dữ liệu trên thiết bị, không tạo phòng online.');
  const game = gameById(id);
  if (!game) throw new Error('Game không được hỗ trợ.');
  if (game.multiplayer !== 'prototype' || game.id !== 'werewolf') throw new Error('Chế độ nhiều người của game này đang được chuẩn bị.');
  return { gameId: 'werewolf', mode: 'multiplayer' };
}
