import { bingoAvatars, memeCatalog } from '../../shared/memes';
import { describe, expect, it } from 'vitest';
import { createBingoGame, publishBingo, submitBingoGuess, type BingoSetup } from '../../shared/games/bingo';
import { applyOnlineCommand, newOnlineGame, onlineView, type OnlineCommand, type OnlineGame } from '../../shared/online';

function bingoRoom(count = 4) {
  const game = newOnlineGame('BINGO123', { id: 'host', name: 'Quản trò', host: true, alive: true }, 'bingo');
  game.players.push(...Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Người ${i + 1}`, host: false, alive: true })));
  return game;
}

function cmd(game: OnlineGame, actorId: string, input: Omit<OnlineCommand, 'id' | 'phaseId'>) {
  return applyOnlineCommand(game, actorId, { ...input, id: crypto.randomUUID(), phaseId: game.phaseId });
}

function assignRoomPlayers(setup: BingoSetup, game: OnlineGame, count = setup.count): BingoSetup {
  setup.players = game.players.filter(player => !player.host).slice(0, count)
    .map(player => ({ id: player.id, name: player.name }));
  return setup;
}

function makeSetup(count: number): BingoSetup {
  const hintCount = count * 2;
  const hintDetails = Array.from({ length: hintCount }, (_, index) => ({
    text: `Gợi ý ${index + 1}`,
    difficulty: 'medium' as const,
    explanation: `Giải thích ${index + 1}`,
  }));
  return {
    count,
    topic: 'Đồ vật',
    difficulty: 'Trung bình',
    keyword: 'Máy bán hàng tự động',
    synonyms: ['Máy bán hàng'],
    hints: hintDetails.map(item => item.text),
    hintDetails,
    extras: ['Gợi ý bổ sung 1', 'Gợi ý bổ sung 2', 'Gợi ý bổ sung 3', 'Gợi ý bổ sung 4'],
    players: [],
  };
}

describe('Bingo Thật Hay Xạo', () => {
  it('keeps lobby avatars tied to their owners and deals stable meme covers', () => {
    expect(bingoAvatars.map(item => item.id)).toEqual(
      [1, 2, 4, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 24, 25, 30, 31, 32, 33].map(n => `meme-${n}`));
    let game = bingoRoom(5);
    expect(() => cmd(game, 'p1', { type: 'bingo-avatar', memeId: 'meme-3' })).toThrow();
    game = cmd(game, 'p1', { type: 'bingo-avatar', memeId: 'meme-33', actorId: 'p2' });
    expect(onlineView(game, 'p2', new Set()).me.avatarId).toBeUndefined();
    const setup = assignRoomPlayers(makeSetup(5), game);
    setup.players[0].avatarId = 'meme-1';
    game = cmd(game, 'host', { type: 'start', bingoSetup: setup });
    expect(() => cmd(game, 'p1', { type: 'bingo-avatar', memeId: 'meme-2' })).toThrow();
    expect(onlineView(game, 'p2', new Set()).bingo?.players[0].avatarId).toBe('meme-33');
    const covers = setup.players.map(player => onlineView(game, player.id, new Set()).secret?.image);
    expect(new Set(covers).size).toBe(5);
    expect(covers.every(src => memeCatalog.some(item => item.src === src))).toBe(true);
    expect(onlineView(structuredClone(game), 'p1', new Set()).secret?.image).toBe(covers[0]);
  });

  it('creates separate cards and limits guesses', () => {
    const setup: BingoSetup = {
      count: 4,
      keyword: 'Máy bán hàng',
      synonyms: ['Máy bán hàng tự động'],
      hints: ['Có nút bấm', 'Ở hành lang', 'Nhận tiền', 'Cho sản phẩm', 'Có khe', 'Giữ lạnh', 'Tự vận hành', 'Nơi công cộng'],
      extras: ['Bán tại công cộng', 'Dùng để mua đồ', 'Không cần nhân viên', 'Có thể giữ lạnh'],
      players: [{ id: 'p1', name: 'An' }, { id: 'p2', name: 'Binh' }, { id: 'p3', name: 'Chi' }, { id: 'p4', name: 'Dung' }],
    };
    const game = createBingoGame(setup, () => 0.2);
    expect(game.players).toHaveLength(4);
    expect(game.players.every(player => player.hints.length === 2)).toBe(true);
  });

  it('allows only one fake clue and handles wrong then correct guesses', () => {
    const setup: BingoSetup = {
      count: 4,
      keyword: 'Máy bán hàng',
      synonyms: ['Máy bán hàng tự động'],
      hints: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
      extras: ['I', 'J', 'K', 'L'],
      players: [{ id: '1', name: 'An' }, { id: '2', name: 'Binh' }, { id: '3', name: 'Chi' }, { id: '4', name: 'Dung' }],
    };
    const game = createBingoGame(setup, () => 0);
    const player = game.players[0];
    const publication = publishBingo(player, 1, 'Có cánh');
    expect(publication.fakeIndex).toBe(1);
    expect(publication.first).toBe(player.hints[0]);

    game.phase = 'discussion';
    const wrong = submitBingoGuess(game, player.id, 'Bánh mì');
    expect(wrong.players[0].attempts).toBe(2);
    expect(wrong.players[0].bingoLocked).toBe(true);
    expect(() => submitBingoGuess(wrong, player.id, 'Máy bán hàng')).toThrow('đợi ít nhất 1 người khác');

    const unlocked = submitBingoGuess(wrong, '2', 'Sai');
    const correct = submitBingoGuess(unlocked, player.id, 'Máy bán hàng tự động');
    expect(correct.players[0].attempts).toBe(1);
    expect(correct.phase).toBe('ended');
  });

  it('shuffles all distinct hints and deals exactly two to each player', () => {
    const setup = makeSetup(7);
    setup.players = Array.from({ length: 7 }, (_, idx) => ({ id: `p${idx}`, name: `Player ${idx}` }));
    const game = createBingoGame(setup, () => 0.42);
    const dealtHints = game.players.flatMap(player => player.hints);
    expect(dealtHints).toHaveLength(14);
    expect(new Set(dealtHints).size).toBe(14);
    expect(game.players.every(player => player.hints.length === 2)).toBe(true);
    expect(game.players.every(player => player.hintDifficulties?.every(diff => diff === 'medium'))).toBe(true);

    game.phase = 'discussion';
    let state = game;
    for (let attempt = 1; attempt <= 3; attempt++) {
      state = submitBingoGuess(state, 'p0', `Sai ${attempt}`);
      if (attempt < 3) state = submitBingoGuess(state, 'p1', 'Sai');
    }
    expect(state.players[0].attempts).toBe(0);
    state = submitBingoGuess(state, 'p1', 'Sai');
    expect(() => submitBingoGuess(state, 'p0', setup.keyword)).toThrow('hết 3 lượt');
  });

  it('keeps AI preview pairs together when creating the player cards', () => {
    const setup = makeSetup(4);
    setup.hintsShuffled = true;
    setup.players = Array.from({ length: 4 }, (_, index) => ({ id: `p${index}`, name: `Player ${index}` }));
    const game = createBingoGame(setup, () => 0.99);
    expect(game.players.map(player => player.hints)).toEqual([
      ['Gợi ý 1', 'Gợi ý 2'],
      ['Gợi ý 3', 'Gợi ý 4'],
      ['Gợi ý 5', 'Gợi ý 6'],
      ['Gợi ý 7', 'Gợi ý 8'],
    ]);
  });

  it('enforces turn-based publication, protects secrets until end, unlocks discussion and supports reward/no-winner end', () => {
    const roomState = bingoRoom(4);
    const setup = assignRoomPlayers(makeSetup(4), roomState);
    let game = cmd(roomState, 'host', { type: 'start', bingoSetup: setup });
    expect(game.phase).toBe('deal');

    // Secrets are protected for players during deal
    const p1DealView = onlineView(game, 'p1', new Set(['host', 'p1']));
    expect(p1DealView.hostBingo).toBeUndefined();
    expect(JSON.stringify(p1DealView)).not.toContain(setup.topic);
    expect(p1DealView.bingo?.keyword).toBeUndefined();
    expect(JSON.stringify(p1DealView)).not.toContain(setup.keyword);
    expect(p1DealView.secret?.hints).toHaveLength(2);

    for (const other of game.bingo!.players.slice(1)) {
      for (const clue of other.hints) expect(JSON.stringify(p1DealView)).not.toContain(clue);
    }
    for (const extra of setup.extras) expect(JSON.stringify(p1DealView)).not.toContain(extra);

    for (const pid of ['p1', 'p2', 'p3', 'p4']) game = cmd(game, pid, { type: 'seen' });
    game = cmd(game, 'host', { type: 'next' });
    expect(game.phase).toBe('publications');
    expect(onlineView(game, 'p1', new Set()).bingo?.speakerId).toBeUndefined();

    // Out-of-turn player cannot publish; cannot BINGO before all publish
    const outOfOrder = cmd(game, 'p2', { type: 'bingo-publish' });
    expect(outOfOrder.bingo?.publications[0].playerId).toBe('p2');
    expect(() => cmd(outOfOrder, 'p2', { type: 'bingo-publish' })).toThrow('đã công bố');
    expect(() => cmd(game, 'p1', { type: 'bingo-guess', text: setup.keyword })).toThrow('sau khi tất cả công bố');

    game = cmd(game, 'p1', { type: 'bingo-publish', bingoFakeIndex: 1, text: 'Có màu tím' });
    const p2MidView = onlineView(game, 'p2', new Set());
    // Must NOT leak whether p1 lied or which clue was fake
    expect(p2MidView.bingo?.publications[0].fakeIndex).toBeUndefined();
    expect(p2MidView.bingo?.speakerId).toBeUndefined();

    game = cmd(game, 'p2', { type: 'bingo-publish' });
    game = cmd(game, 'p3', { type: 'bingo-publish', bingoFakeIndex: 0, text: 'Làm bằng gỗ' });
    game = cmd(game, 'p4', { type: 'bingo-publish' });

    // Automatically transitions to discussion once all 4 publish
    expect(game.phase).toBe('discussion');

    // Host opens extra hint
    game = cmd(game, 'host', { type: 'bingo-extra' });
    expect(onlineView(game, 'p1', new Set()).bingo?.revealedExtras).toEqual([setup.extras[0]]);

    // A submitted guess stays private until the host confirms Gemini's suggestion or overrides it.
    game = cmd(game, 'p1', { type: 'bingo-guess', text: 'Tủ lạnh' });
    expect(game.bingo?.guesses).toHaveLength(0);
    expect(onlineView(game, 'host', new Set()).hostBingo?.pendingGuess?.answer).toBe('Tủ lạnh');
    expect(onlineView(game, 'p1', new Set()).bingoGuessPending).toBe(true);
    expect(onlineView(game, 'p2', new Set()).bingoGuessPending).toBe(false);
    expect(onlineView(game, 'p2', new Set()).bingoAwaitingConfirmation).toBe(true);
    expect(JSON.stringify(onlineView(game, 'p2', new Set()))).not.toContain('Tủ lạnh');
    game = cmd(game, 'host', { type: 'bingo-confirm', bingoVerdict: 'wrong' });
    expect(onlineView(game, 'p1', new Set()).bingo?.players.find(p => p.id === 'p1')?.bingoLocked).toBe(true);
    expect(() => cmd(game, 'p1', { type: 'bingo-guess', text: setup.keyword })).toThrow('đợi ít nhất 1 người khác');

    game = cmd(game, 'p2', { type: 'bingo-guess', text: 'Máy giặt' });
    game = cmd(game, 'host', { type: 'bingo-confirm', bingoVerdict: 'close' });
    expect(game.bingo?.guesses.at(-1)?.verdict).toBe('close');
    expect(game.bingo?.players.find(player => player.id === 'p2')?.attempts).toBe(2);
    expect(onlineView(game, 'p1', new Set()).bingo?.players.find(p => p.id === 'p1')?.bingoLocked).toBe(false);

    game = cmd(game, 'p1', { type: 'bingo-guess', text: 'may ban hang' });
    game = cmd(game, 'host', { type: 'bingo-confirm', bingoVerdict: 'correct' });
    expect(game.phase).toBe('ended');
    expect(game.winner).toBe('Người 1');

    // The moderator conducts the debrief from the host device.
    const endView = onlineView(game, 'p2', new Set());
    expect(JSON.stringify(endView)).not.toContain(setup.keyword);
    expect(endView.bingo?.publications[0].fakeIndex).toBeUndefined();
    expect(endView.bingo?.players[0].hints).toBeUndefined();
    expect(endView.bingo?.players[0]).not.toHaveProperty('hintExplanations');

    // Winner picks fun reward
    expect(() => cmd(game, 'p2', { type: 'bingo-reward', text: 'Khen Đại ca' })).toThrow('người chiến thắng');
    game = cmd(game, 'p1', { type: 'bingo-reward', text: 'Cả nhóm khen Đại ca' });
    expect(onlineView(game, 'p2', new Set()).bingo?.reward).toBe('Cả nhóm khen Đại ca');
  });

  it('allows host to end game without a winner when time runs out', () => {
    const roomState = bingoRoom(4);
    const setup = assignRoomPlayers(makeSetup(4), roomState);
    let game = cmd(roomState, 'host', { type: 'start', bingoSetup: setup });
    for (const pid of ['p1', 'p2', 'p3', 'p4']) game = cmd(game, pid, { type: 'seen' });
    game = cmd(game, 'host', { type: 'next' });
    expect(() => cmd(game, 'host', { type: 'next' })).toThrow('tất cả');
    game = cmd(game, 'host', { type: 'bingo-end' });
    expect(game.phase).toBe('ended');
    const view = onlineView(game, 'p1', new Set());
    expect(view.bingo?.endedWithoutWinner).toBe(true);
    expect(JSON.stringify(view)).not.toContain(setup.keyword);
  });

  it('starts with only the selected in-room players and rejects an invalid roster', () => {
    const roomState = bingoRoom(5);
    const setup = assignRoomPlayers(makeSetup(4), roomState, 4);
    let game = cmd(roomState, 'host', { type: 'start', bingoSetup: setup });
    expect(game.bingo?.players.map(player => player.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(() => cmd(game, 'p5', { type: 'seen' })).toThrow('Bạn không được chọn tham gia ván Bingo này.');
    for (const id of ['p1', 'p2', 'p3', 'p4']) game = cmd(game, id, { type: 'seen' });
    game = cmd(game, 'host', { type: 'next' });
    expect(game.phase).toBe('publications');

    const invalidRoom = bingoRoom(5);
    const invalidSetup = assignRoomPlayers(makeSetup(4), invalidRoom, 4);
    invalidSetup.players[3] = { id: 'not-in-room', name: 'Người lạ' };
    expect(() => cmd(invalidRoom, 'host', { type: 'start', bingoSetup: invalidSetup }))
      .toThrow('Danh sách người chơi Bingo không hợp lệ.');
  });
});
