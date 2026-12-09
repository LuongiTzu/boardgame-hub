import { isShortSpyWord } from './games/spy-words';
import { bingoAvatars, memeCatalog, reactionMeme, MEME_COOLDOWN, MEME_DURATION, type MemeState } from './memes';
import type { GameId } from './catalog';
import * as wolf from './games/werewolf-moderator';
import * as spy from './games/spy-moderator';
import { defaultSpySetup, suggestSpyCounts, spyRoleLabel, type SpySetup } from './games/spy-setup';
import { summarizeModeratorGame } from './games/werewolf-recap';
import { bingoCoverImage, canStartBingoOnline, createBingoGame, currentBingoSpeakerId, publishBingo, submitBingoGuess, normalizeBingoAnswer, type BingoGame, type BingoGuessRecord, type BingoGuessVerdict, type BingoSetup } from './games/bingo';

export type OnlinePlayer = { id: string; name: string; host: boolean; alive: boolean; score?: number; avatarId?: string };
export type Choice = { targets: string[]; kind?: string };
export type VoteOutcome = { day: number; targetId?: string; eliminated: boolean; text: string; votes: number; blank: number };
export type OnlineCommand = {
  id: string; phaseId: string;
  type: 'bingo-avatar' | 'start' | 'action' | 'next' | 'pause' | 'resume' | 'reset' | 'remove' | 'seen' | 'clue' | 'guess' | 'timer' | 'meme' | 'meme-toggle' | 'clue-limit' | 'bingo-publish' | 'bingo-guess' | 'bingo-evaluate' | 'bingo-confirm' | 'bingo-extra' | 'bingo-end' | 'bingo-reward';
  memeId?: string; enabled?: boolean;
  targets?: string[]; kind?: string; actorId?: string; text?: string; seconds?: number;
  counts?: Record<wolf.MRole, number>;   spySetup?: SpySetup; bingoSetup?: BingoSetup;
  bingoPlayerId?: string; bingoFakeIndex?: 0|1;
  bingoVerdict?: BingoGuessVerdict;
  spyAction?: 'clues'|'vote'; spyVoteCount?: number; spyClueRoundLimit?: 1|2|3;
};
export type OnlineGame = {
  protocol: 2; gameId: GameId; mode: 'multiplayer'; code: string;
  players: OnlinePlayer[]; phase: string; phaseId: string; version: number;
  paused: boolean; pauseReason?: string; remainingMs: number; deadline: number | null;
  seen: string[]; choices: Record<string, Choice>; messages: Record<string, string[]>;
  wolf?: wolf.ModeratorGame; spy?: spy.SpyGame; bingo?: BingoGame; processed: string[];
  scored?: string; winner?: string;
  memes?: MemeState;
  knownWolfIds?: string[];
  voteOutcome?: VoteOutcome;
  lynchedIds?: string[];
};
export type PublicBingoPublication = {
  playerId: string;
  playerName: string;
  first: string;
  second: string;
  fakeIndex?: 0 | 1;
};
export type PublicBingoView = {
  id: string;
  phase: BingoGame['phase'];
  difficulty?: string;
  extraTotal: number;
  extraIndex: number;
  revealedExtras: string[];
  speakerId?: string;
  publications: PublicBingoPublication[];
  guesses: BingoGuessRecord[];
  players: {
    id: string;
    name: string;
    attempts: number;
    bingoLocked: boolean;
    published: boolean;
    avatarId?: string;
    hints?: [string, string];
  }[];
  keyword?: string;
  synonyms?: string[];
  winnerId?: string;
  endedWithoutWinner?: boolean;
  reward?: string;
};
export type OnlineView = {
  protocol: 2; gameId: GameId; code: string; phase: string; phaseId: string; version: number;
  paused: boolean; pauseReason?: string; remainingMs: number; deadline: number | null; serverTime: number;
  players: (OnlinePlayer & { online: boolean; role?: string; word?: string; seen: boolean })[];
  me: OnlinePlayer; secret?: { title: string; detail: string; image: string; role?: wolf.MRole;
    hints?: [string, string];
    allies?: { wolves: Pick<OnlinePlayer,'id'|'name'|'alive'>[]; lover?: Pick<OnlinePlayer,'id'|'name'|'alive'> }; history?: string[] };
  nightTransition?: { current: wolf.MRole; next?: wolf.MRole; currentDead?: boolean; nextDead?: boolean };
  voteOutcome?: VoteOutcome;
  eliminatedByVote?: boolean;
  morning?: { day: number; deaths: number; text: string };
  votesByTarget?: Record<string,string[]>;
  memes?: { enabled: boolean; events: MemeState['events']; nextSendAt: number };
  phaseLabel: string; round: number; winner?: string; recap?: string;
  task?: { label: string; count: number; targets: string[]; kinds?: string[]; hint?: string; effectRole?: wolf.MRole };
  choice?: Choice; choices?: Record<string, Choice>; actors?: string[]; messages: string[];
  hostWolf?: wolf.ModeratorGame; hostSpy?: spy.SpyGame; hostBingo?: BingoGame; bingo?: PublicBingoView;
  bingoGuessPending?: boolean;
  bingoAwaitingConfirmation?: boolean;
  speaker?: string; clueNotes?: spy.SpyGame['clueNotes']; quota: number; log: string[]; announcements: string[];
  spyFlexible: boolean; spyVoteCapacity: number; spyMaxEliminations: number; spyEliminationsUsed: number;
  clueRoundsCompleted: number; clueRoundLimit: number; canStartClueRound: boolean;
};

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
export function newOnlineGame(code: string, host: OnlinePlayer, gameId: GameId): OnlineGame {
  return { protocol: 2, gameId, mode: 'multiplayer', code, players: [host], phase: 'lobby',
    phaseId: crypto.randomUUID(), version: 1, paused: false, remainingMs: 0, deadline: null,
    seen: [], choices: {}, messages: {}, processed: [] };
}
function randomize<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = spy.randomSpyIndex(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
function nightActors(game: Pick<OnlineGame, 'wolf'>): string[] {
  const state = game.wolf;
  if (!state || state.stage !== 'night') return [];
  const role = wolf.slotRole(state);
  return state.players.filter(p => p.alive && p.id !== state.blocked && p.id !== state.shamanTarget &&
    (role === 'wolf' ? wolf.faction(state, p) === 'wolf' : p.role === role)).map(p => p.id);
}
function playableSlot(state: wolf.ModeratorGame): boolean {
  const role = wolf.slotRole(state)!;
  if (state.day === 1 && !wolf.firstNightActionRoles.includes(role)) return false;
  return !['fool', 'elder', 'halfWolf'].includes(role) && state.players.some(p => p.alive &&
    p.id !== state.blocked && p.id !== state.shamanTarget && (role === 'wolf' ? wolf.faction(state, p) === 'wolf' : p.role === role));
}
function deadSlot(state: wolf.ModeratorGame): boolean {
  const role = wolf.slotRole(state);
  return !!role && !!state.counts[role] && wolf.livingRoleActors(state, role).length === 0;
}
function skipInactive(game: OnlineGame) {
  while (game.wolf?.stage === 'night' && !playableSlot(game.wolf) && !deadSlot(game.wolf)) game.wolf = wolf.nextSlot(game.wolf);
}
function nextNightSlot(state: wolf.ModeratorGame) {
  let slot = state.slot + 1;
  while (slot < wolf.roleOrder.length && !(wolf.activeSlot(state, wolf.roleOrder[slot]) && (playableSlot({ ...state, slot }) || deadSlot({ ...state, slot })))) slot++;
  return slot;
}
function synchronize(game: OnlineGame, enteringStep = false) {
  if (enteringStep) skipInactive(game);
  if (game.wolf) {
    if (game.phase !== 'deal') game.phase = game.wolf.stage;
    game.winner = game.wolf.winner;
    if (game.phase === 'night' || game.phase === 'deal') game.knownWolfIds = game.wolf.players.filter(p => wolf.faction(game.wolf!, p) === 'wolf').map(p => p.id);
  }
  if (game.spy) {
    game.phase = game.spy.phase;
    if (game.spy.result) {
      game.winner = spy.spyWinnerName(game.spy);
      if (game.scored !== game.spy.id) {
        for (const award of game.spy.result.awards) {
          const player = game.players.find(p => p.id === award.id)!;
          player.score = (player.score ?? 0) + award.points;
        }
        game.scored = game.spy.id;
      }
    }
  }
  if (game.bingo) {
    game.phase = game.bingo.phase;
    game.winner = game.bingo.winnerId
      ? game.bingo.players.find(player => player.id === game.bingo!.winnerId)?.name
      : game.bingo.endedWithoutWinner ? 'Chưa có ai' : undefined;
  }
  // Night deaths stay private until the morning announcement.
  if (game.phase !== 'night') {
    for (const player of game.players) {
      const state = game.wolf?.players.find(p => p.id === player.id) ?? game.spy?.players.find(p => p.id === player.id);
      if (state) player.alive = state.alive;
    }
  }
  if (game.phase === 'ended') { game.deadline = null; game.paused = false; }
}
function move(game: OnlineGame) {
  game.phaseId = crypto.randomUUID();
  game.choices = {};
  game.deadline = null;
  game.remainingMs = 0;
  synchronize(game, true);
}
export function pauseOnline(game: OnlineGame, reason: string, now: number): OnlineGame {
  if (game.paused || ['lobby', 'ended'].includes(game.phase)) return game;
  const next = structuredClone(game);
  next.remainingMs = Math.max(0, (next.deadline ?? now) - now);
  next.deadline = null; next.paused = true; next.pauseReason = reason; next.version++;
  return next;
}
export function onlineTask(game: Pick<OnlineGame, 'players' | 'phase' | 'wolf' | 'spy'>, playerId: string): OnlineView['task'] {
  const actor = game.players.find(p => p.id === playerId);
  if (!actor || actor.host || !actor.alive) return;
  const alive = game.players.filter(p => !p.host && p.alive).map(p => p.id);
  if (game.phase === 'vote') return { label: 'BỎ PHIẾU', count: game.spy ? spy.spyVoteQuota(game.spy) : 1,
    targets: alive.filter(id => id !== game.wolf?.shamanTarget) };
  if (!nightActors(game).includes(playerId)) return;
  const state = game.wolf!, role = wolf.slotRole(state)!;
  let targets = state.players.filter(p => p.alive && p.id !== state.shamanTarget).map(p => p.id);
  if (role === 'wolf') targets = targets.filter(id => wolf.faction(state, state.players.find(p => p.id === id)!) !== 'wolf');
  if (['hunter', 'bounty', 'arsonist', 'shaman'].includes(role)) targets = targets.filter(id => id !== playerId);
  if (role === 'guard') targets = targets.filter(id => id !== state.previousGuard);
  if (role === 'graveWolf') targets = [...state.deathsLastNight];
  if (role === 'medium') targets = state.players.filter(p => !p.alive).map(p => p.id);
  const labels: Partial<Record<wolf.MRole, string>> = { wolf: 'CẮN', guard: 'BẢO VỆ', hunter: 'KÉO THEO', witch: 'CỨU / ĐỘC',
    seer: 'SOI', detective: 'SO SÁNH', cupid: 'GHÉP ĐÔI', bounty: 'ĐÁNH DẤU', arsonist: 'TẨM DẦU',
    shaman: 'PHONG ẤN', nightmare: 'KHÓA KỸ NĂNG', elderWolf: 'YỂM BÙA', graveWolf: 'XEM VAI', medium: 'GỌI HỒN' };
  return { label: labels[role] ?? wolf.roleLabel[role], targets, effectRole: role,
    hint: role === 'witch' ? 'Bình cứu cứu người bị Sói cắn trong đêm này, nếu có. Xác nhận dùng sẽ mất bình dù không cứu được ai. Danh tính người bị cắn được giữ kín.' : undefined,
    count: role === 'cupid' || role === 'detective' ? 2 : role === 'bounty' ? state.players.length <= 8 ? 2 : state.players.length <= 14 ? 3 : 4 : 1,
    kinds: role === 'witch' ? [...(!state.used.save ? ['save'] : []), ...(!state.used.poison ? ['poison'] : [])] : undefined };
}
function tally(game: OnlineGame) {
  const votes: Record<string, number> = {};
  let blank = 0;
  for (const choice of Object.values(game.choices)) {
    if (!choice.targets.length) blank++;
    for (const id of choice.targets) votes[id] = (votes[id] ?? 0) + 1;
  }
  return { votes, blank };
}
function submitChoice(game: OnlineGame, id: string, input: Choice) {
  const task = onlineTask(game, id);
  requireThat(task, 'Chưa đến lượt của người này.');
  requireThat(Array.isArray(input.targets) && input.targets.every(t => typeof t === 'string') &&
    new Set(input.targets).size === input.targets.length, 'Mục tiêu không hợp lệ.');
  const skip = input.kind === 'skip';
  requireThat(!skip || input.targets.length === 0, 'Bỏ lượt không chọn mục tiêu.');
  if (!skip) {
    requireThat(input.targets.length === (input.kind === 'save' ? 0 : task.count), `Chọn đúng ${task.count} người.`);
    requireThat(input.targets.every(t => task.targets.includes(t)), 'Mục tiêu không thể được chọn.');
    requireThat(task.kinds ? task.kinds.includes(input.kind ?? '') : !input.kind, 'Loại kỹ năng không hợp lệ.');
  }
  if (game.phase === 'night' && wolf.slotRole(game.wolf!) !== 'wolf') {
    requireThat(!game.choices[id], 'Kỹ năng đã được chốt trong lượt này.');
    if (!skip) {
      const previous = game.wolf!.discoveries.length;
      game.wolf = wolf.nightAction(game.wolf!, input);
      (game.messages[id] ??= []).push(...game.wolf.discoveries.slice(previous));
    }
  }
  game.choices[id] = input;
}

export function applyOnlineCommand(original: OnlineGame, playerId: string, cmd: OnlineCommand, now = Date.now()): OnlineGame {
  requireThat(typeof cmd.id === 'string' && /^[\w-]{8,80}$/.test(cmd.id), 'Mã thao tác không hợp lệ.');
  const key = `${playerId}:${cmd.id}`;
  if (original.processed.includes(key)) return original;
  const game = structuredClone(original), actor = game.players.find(p => p.id === playerId);
  requireThat(actor, 'Bạn không còn trong phòng.');
  requireThat(cmd.phaseId === game.phaseId, 'Lượt đã thay đổi. Hãy đồng bộ lại.');
  if (cmd.type === 'meme' || cmd.type === 'meme-toggle') {
    requireThat(game.gameId === 'werewolf', 'Meme chỉ dùng trong Ma Sói.');
    const memes = game.memes ??= { enabled: true, events: [], nextSendAt: {} };
    memes.events = memes.events.filter(event => event.expiresAt > now);
    if (cmd.type === 'meme-toggle') {
      requireThat(actor.host && typeof cmd.enabled === 'boolean', 'Chỉ quản trò được bật/tắt meme.');
      memes.enabled = cmd.enabled;
      if (!memes.enabled) memes.events = [];
    } else {
      requireThat(!game.paused, 'Ván đang tạm dừng.');
      requireThat(memes.enabled, 'Quản trò đã tắt meme.');
      requireThat(game.phase === 'ended' || (!actor.host && ((!actor.alive && !['lobby', 'deal'].includes(game.phase)) || (game.phase === 'vote' && !!game.choices[actor.id]))), 'Chỉ người đã bị loại hoặc đã gửi phiếu được thả meme trong ván.');
      requireThat(memeCatalog.some(meme => meme.id === cmd.memeId), 'Ảnh meme không hợp lệ.');
      requireThat(now >= (memes.nextSendAt[actor.id] ?? 0), 'Chờ 10 giây giữa hai lần thả meme.');
      memes.events = [...memes.events, { id: key, memeId: cmd.memeId!, senderId: actor.id, expiresAt: now + MEME_DURATION }].slice(-2);
      memes.nextSendAt[actor.id] = now + MEME_COOLDOWN;
    }
    game.version++;
    game.processed = [...game.processed, key].slice(-500);
    return game;
  }
  requireThat(['seen', 'action', 'clue', 'guess', 'bingo-avatar', 'bingo-publish', 'bingo-guess', 'bingo-reward'].includes(cmd.type) || actor.host, 'Chỉ quản trò được thao tác.');
  requireThat(!game.paused || ['resume', 'reset'].includes(cmd.type), 'Ván đang tạm dừng.');
  switch (cmd.type) {
    case 'bingo-avatar': {
      requireThat(game.gameId === 'bingo' && game.phase === 'lobby' && !actor.host, 'Chỉ người chơi Bingo chọn ảnh trong phòng chờ.');
      requireThat(bingoAvatars.some(avatar => avatar.id === cmd.memeId), 'Avatar Bingo không hợp lệ.');
      actor.avatarId = cmd.memeId;
      break;
    }
    case 'start': {
      requireThat(game.phase === 'lobby', 'Ván đã bắt đầu.');
      const players = game.players.filter(p => !p.host);
      requireThat(players.length >= 4 && players.length <= 20, 'Cần 4–20 người chơi.');
      if (game.gameId === 'werewolf') {
        const counts = cmd.counts ?? wolf.suggestRoles(players.length);
        requireThat(counts && typeof counts === 'object' && Object.keys(counts).every(k => wolf.allRoles.includes(k as wolf.MRole)), 'Bộ vai không hợp lệ.');
        game.wolf = wolf.createModeratorGame(players.map(p => p.name), counts);
        const roles = randomize(wolf.allRoles.flatMap(role => Array<wolf.MRole>(counts[role]).fill(role)));
        game.wolf.players.forEach((p, i) => { p.id = players[i].id; p.role = roles[i]; p.lives = p.role === 'elder' ? 2 : 1; });
        game.wolf.stage = 'night'; game.wolf.slot = 0; game.wolf.log = ['Quản trò đã chia vai.'];
        game.phase = 'deal';
      } else if (game.gameId === 'bingo') {
        const setup = cmd.bingoSetup;
        requireThat(setup && typeof setup === 'object', 'Thiết lập Bingo không hợp lệ.');
        const setupError = canStartBingoOnline(setup, players);
        requireThat(!setupError, setupError || 'Thiếu từ khóa hoặc gợi ý Bingo.');
        const selectedPlayers = setup.players.flatMap(selected => {
          const player = players.find(item => item.id === selected.id);
          return player ? [player] : [];
        });
        requireThat(selectedPlayers.length === setup.count, 'Danh sách người chơi Bingo không hợp lệ.');
        game.bingo = createBingoGame({
          ...setup,
          players: selectedPlayers.map(player => ({ id: player.id, name: player.name, avatarId: player.avatarId })),
        });
        game.phase = 'deal';
      } else {
        const setup = cmd.spySetup ?? { ...defaultSpySetup(), count: players.length, counts: suggestSpyCounts(players.length) };
        requireThat(setup && typeof setup === 'object' && setup.counts && ['random', 'custom'].includes(setup.wordMode), 'Thiết lập không hợp lệ.');
        requireThat(typeof setup.civilianWord === 'string' && typeof setup.spyWord === 'string' && setup.civilianWord.length <= 80 && setup.spyWord.length <= 80, 'Từ khóa quá dài.');
        requireThat(!setup.wordPool || (Array.isArray(setup.wordPool) && setup.wordPool.length <= 500 && setup.wordPool.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(w => isShortSpyWord(w)) && pair[0].trim().toLocaleLowerCase('vi') !== pair[1].trim().toLocaleLowerCase('vi'))), 'Kho từ không hợp lệ.');
        game.spy = spy.startSpyOnlineGame(setup,players.map(p => ({ ...p, score: p.score ?? 0, active: true })));
      }
      synchronize(game); move(game); break;
    }
    case 'seen': {
      const id = actor.host ? cmd.actorId : actor.id;
      requireThat(game.phase === 'deal' && game.players.some(p => p.id === id && !p.host), 'Chưa đến bước nhận thẻ.');
      requireThat(!game.bingo || game.bingo.players.some(player => player.id === id), 'Bạn không được chọn tham gia ván Bingo này.');
      if (!game.seen.includes(id!)) game.seen.push(id!);
      if (game.spy) game.spy = spy.viewSpyCard(game.spy, id!);
      if (game.bingo) {
        const player = game.bingo.players.find(item => item.id === id);
        if (player) player.cardOpen = true;
      }
      break;
    }
    case 'action': {
      const id = actor.host ? cmd.actorId : actor.id;
      requireThat(typeof id === 'string', 'Chọn người thực hiện.');
      const firstVote = game.gameId === 'werewolf' && game.phase === 'vote' && !game.choices[id];
      submitChoice(game, id, { targets: cmd.targets ?? [], kind: cmd.kind });
      if (firstVote && game.memes?.enabled !== false) {
        const memes = game.memes ??= { enabled:true, events:[], nextSendAt:{} };
        const eventId = `vote:${game.phaseId}:${id}`;
        memes.events = [...memes.events.filter(event=>event.expiresAt>now), { id:eventId, memeId:reactionMeme(eventId), senderId:id, caption:'Đã gửi phiếu', expiresAt:now+MEME_DURATION }].slice(-2);
      }
      break;
    }
    case 'clue': {
      requireThat(game.spy?.phase === 'clues', 'Chưa đến lượt gợi ý.');
      const speaker = game.spy.order[game.spy.spoken.length];
      const id = actor.host ? cmd.actorId ?? speaker : actor.id;
      requireThat(actor.host || actor.id === speaker, 'Chưa đến lượt nói của bạn.');
      requireThat(game.spy.order.includes(id) && game.spy.players.some(p => p.id === id && p.alive), 'Người này không tham gia vòng gợi ý hiện tại.');
      requireThat(typeof cmd.text === 'string' && cmd.text.length <= 240, 'Gợi ý tối đa 240 ký tự.');
      requireThat(actor.host||!!cmd.text.trim(),'Nhập gợi ý trước khi gửi.');
      game.spy = spy.noteSpyClue(game.spy, id, game.spy.clueRound, cmd.text);
      if(!actor.host){game.spy=spy.finishSpySpeaker(game.spy);move(game);}
      break;
    }
    case 'guess': {
      requireThat(game.spy?.phase === 'white-guess', 'Chưa đến lượt đoán.');
      requireThat(actor.host || game.spy.whiteQueue[0] === actor.id, 'Chưa đến lượt đoán của bạn.');
      requireThat(typeof cmd.text === 'string' && cmd.text.length <= 80, 'Câu trả lời tối đa 80 ký tự.');
      game.spy = spy.guessSpyWhite(game.spy, cmd.text); move(game); break;
    }
    case 'bingo-publish': {
      requireThat(game.bingo && game.bingo.phase === 'publications', 'Chưa đến lượt công bố gợi ý.');
      const currentSpeaker = currentBingoSpeakerId(game.bingo);
      const targetId = actor.host ? (cmd.bingoPlayerId ?? currentSpeaker) : actor.id;
      requireThat(currentSpeaker === targetId, 'Chưa đến lượt công bố của bạn.');
      const player = game.bingo.players.find(item => item.id === targetId);
      requireThat(player, 'Chọn người chơi để công bố.');
      requireThat(!game.bingo.publications.some(item => item.playerId === player.id), 'Người chơi này đã công bố gợi ý trong ván.');
      requireThat(cmd.bingoFakeIndex === undefined || cmd.bingoFakeIndex === 0 || cmd.bingoFakeIndex === 1, 'Lựa chọn gợi ý giả không hợp lệ.');
      if (cmd.bingoFakeIndex !== undefined) requireThat(typeof cmd.text === 'string' && cmd.text.trim() && cmd.text.length <= 240, 'Nhập gợi ý giả tối đa 240 ký tự.');
      const publication = publishBingo(player, cmd.bingoFakeIndex, cmd.text);
      game.bingo.publications.push(publication);
      game.bingo.log.push(`${player.name} đã công bố 2 gợi ý.`);
      if (game.bingo.publications.length >= game.bingo.players.length) {
        game.bingo.phase = 'discussion';
        game.bingo.log.push('Tất cả người chơi đã công bố. Bắt đầu thảo luận tự do và mở quyền BINGO!');
        move(game);
      } else {
        const order = game.bingo.speakerOrder?.length ? game.bingo.speakerOrder : game.bingo.players.map(item => item.id);
        const idx = order.indexOf(player.id);
        if (idx >= 0) game.bingo.speakerIndex = (idx + 1) % order.length;
      }
      break;
    }
    case 'bingo-guess': {
      requireThat(game.bingo && game.bingo.phase === 'discussion', 'Quyền BINGO chỉ mở sau khi tất cả công bố gợi ý xong.');
      requireThat(!game.bingo.pendingGuess, 'Đang chờ quản trò xác nhận câu BINGO trước đó.');
      const targetId = actor.host ? cmd.bingoPlayerId : actor.id;
      requireThat(targetId, 'Chọn người BINGO.');
      requireThat(typeof cmd.text === 'string' && cmd.text.trim() && cmd.text.trim().length <= 80, 'Nhập đáp án tối đa 80 ký tự.');
      const target = game.bingo.players.find(player => player.id === targetId);
      requireThat(target, 'Người chơi không hợp lệ.');
      requireThat(target.attempts > 0, 'Người này đã hết 3 lượt BINGO.');
      requireThat(!target.bingoLocked, 'Bạn vừa BINGO sai, hãy đợi ít nhất 1 người khác BINGO rồi mới được đoán tiếp.');
      game.bingo.pendingGuess = {
        playerId: target.id,
        playerName: target.name,
        answer: cmd.text.trim(),
      };
      break;
    }
    case 'bingo-confirm': {
      requireThat(actor.host && game.bingo?.phase === 'discussion', 'Chỉ quản trò xác nhận câu BINGO.');
      requireThat(game.bingo.pendingGuess, 'Không có câu BINGO nào đang chờ xác nhận.');
      requireThat(['correct', 'close', 'wrong'].includes(cmd.bingoVerdict ?? ''), 'Chọn kết quả đúng, gần đúng hoặc sai.');
      const pending = game.bingo.pendingGuess;
      delete game.bingo.pendingGuess;
      game.bingo = submitBingoGuess(game.bingo, pending.playerId, pending.answer, now, cmd.bingoVerdict);
      if (game.bingo.phase === 'ended') move(game);
      break;
    }
    case 'bingo-evaluate': {
      throw Error('Đánh giá Gemini chỉ được xử lý trên máy chủ.');
    }
    case 'bingo-extra': {
      requireThat(actor.host && game.bingo, 'Chỉ quản trò mở gợi ý bổ sung.');
      requireThat(game.bingo.phase === 'discussion', 'Chỉ mở gợi ý bổ sung trong lượt chơi.');
      requireThat(game.bingo.extraIndex < game.bingo.extras.length, 'Đã mở hết gợi ý bổ sung.');
      game.bingo.extraIndex++;
      game.bingo.log.push(`Mở gợi ý bổ sung ${game.bingo.extraIndex}/${game.bingo.extras.length}: ${game.bingo.extras[game.bingo.extraIndex - 1]}`);
      break;
    }
    case 'bingo-end': {
      requireThat(actor.host && game.bingo, 'Chỉ quản trò kết thúc ván.');
      requireThat(game.bingo.phase !== 'ended', 'Ván đã kết thúc.');
      delete game.bingo.pendingGuess;
      game.bingo.phase = 'ended';
      game.bingo.endedWithoutWinner = true;
      game.bingo.log.push(`Hết thời gian thảo luận. Chưa có người đoán đúng — Đáp án là: ${game.bingo.keyword}.`);
      move(game);
      break;
    }
    case 'bingo-reward': {
      requireThat(game.bingo && game.bingo.phase === 'ended' && !!game.bingo.winnerId, 'Chỉ chọn hình phạt vui khi đã có người thắng.');
      requireThat(actor.host || actor.id === game.bingo.winnerId, 'Chỉ người chiến thắng hoặc quản trò được chọn hình phạt vui.');
      requireThat(typeof cmd.text === 'string' && cmd.text.trim() && cmd.text.trim().length <= 240, 'Nhập nội dung tối đa 240 ký tự.');
      game.bingo.reward = cmd.text.trim();
      game.bingo.log.push(`Hình phạt vui: ${game.bingo.reward}`);
      break;
    }
    case 'next': {
      if (game.phase === 'deal') {
        const dealPlayers = game.bingo
          ? game.bingo.players
          : game.players.filter(player => !player.host);
        requireThat(dealPlayers.every(player => game.seen.includes(player.id)), 'Vẫn còn người chưa xem thẻ.');
        if (game.spy) game.spy = spy.startSpyClues(game.spy);
        else if (game.bingo) {
          game.bingo.phase = 'publications';
          game.phase = 'publications';
        }
        else game.phase = 'night';
      } else if (game.bingo && game.phase === 'publications') {
        throw new Error('Cần tất cả người chơi công bố trước khi thảo luận.');
      } else if (game.wolf) {
        if (game.phase === 'night') {
          if (wolf.slotRole(game.wolf) === 'wolf') {
            const ranked = Object.entries(tally(game).votes).sort((a, b) => b[1] - a[1]);
            const leaders = ranked.filter(([, count]) => count === ranked[0]?.[1]);
            let target: string | undefined;
            if (cmd.targets !== undefined) {
              requireThat(Array.isArray(cmd.targets) && cmd.targets.length <= 1, 'Chọn một mục tiêu hoặc bỏ lượt.');
              const eligible = nightActors(game).flatMap(id => onlineTask(game, id)?.targets ?? []);
              requireThat(cmd.targets.every(id => eligible.includes(id)), 'Mục tiêu không thể được chọn.');
              target = cmd.targets[0];
            } else if (leaders.length) {
              // Only submitted targets count. Missing/offline seats do not invent votes.
              target = leaders[spy.randomSpyIndex(leaders.length)][0];
            }
            if (target) {
              game.wolf = wolf.nightAction(game.wolf, { targets: [target] });
              const name = game.players.find(p => p.id === target)!.name;
              game.wolf.log.push(`Sói chốt cắn ${name} · ${cmd.targets !== undefined ? 'quản trò chọn' : leaders.length > 1 ? `ngẫu nhiên trong ${leaders.length} người đồng phiếu cao nhất` : `${ranked[0][1]} phiếu cao nhất`}.`);
            } else game.wolf.log.push('Sói bỏ lượt · Không có mục tiêu được chốt.');
          }
          if (!nightActors(game).length) game.wolf.log.push(`Đêm ${game.wolf.day}: ${wolf.roleLabel[wolf.slotRole(game.wolf)!]} đã chết, không thực hiện kỹ năng.`);
          game.wolf = wolf.nextSlot({ ...game.wolf, slot: nextNightSlot(game.wolf) - 1 });
        } else if (game.phase === 'day') { game.wolf = wolf.beginVote(game.wolf); delete game.voteOutcome; }
        else if (game.phase === 'vote') {
          const { votes, blank } = tally(game);
          const targetId = wolf.voteResult(game.wolf, votes, blank);
          const day = game.wolf.day, top = Math.max(0, ...Object.values(votes));
          game.wolf = wolf.hang(game.wolf, targetId);
          const target = game.wolf.players.find(p => p.id === targetId);
          const eliminated = !!target && !target.alive;
          const reason = top === 0 ? 'Không có phiếu treo cổ.' : blank >= top ? 'Phiếu trắng bằng hoặc nhiều hơn số phiếu treo cao nhất.' : 'Nhiều người cùng có số phiếu treo cao nhất.';
          game.voteOutcome = { day, targetId: targetId ?? undefined, eliminated, votes: top, blank,
            text: target ? eliminated ? `${target.name} bị treo cổ với ${top} phiếu.` : `${target.name} nhận ${top} phiếu treo nhưng vẫn còn sống.` : `Không ai bị treo cổ. ${reason}` };
          if (eliminated) game.lynchedIds = [...(game.lynchedIds ?? []), targetId!];
          // Vote deaths are public immediately, even though hang() has entered the next night.
          for (const p of game.players) { const actual = game.wolf.players.find(w => w.id === p.id); if (actual) p.alive = actual.alive; }
        } else throw Error('Không thể chuyển bước này.');
      } else if (game.spy) {
        switch (game.spy.phase) {
          case 'clues': game.spy = spy.finishSpySpeaker(game.spy); break;
          case 'discussion':
            game.spy = cmd.spyAction === 'clues'
              ? spy.beginSpyClueRound(game.spy)
              : spy.beginSpyVote(game.spy,cmd.spyVoteCount);
            break;
          case 'vote': {
            // Moderator resolves ties after the group's defense, using the actual house rules.
            requireThat(Array.isArray(cmd.targets), 'Quản trò chọn người bị loại hoặc chọn không loại ai.');
            game.spy = cmd.targets.length ? spy.commitSpyVote(game.spy, cmd.targets) : spy.tieSpyVote(game.spy);
            break;
          }
          case 'reveal': game.spy = spy.continueSpyReveal(game.spy); break;
          default: throw Error('Chưa thể chuyển bước.');
        }
      } else throw Error('Chưa bắt đầu ván.');
      move(game); break;
    }
    case 'pause': {
      const paused = pauseOnline(game, 'manual', now);
      paused.processed = [...paused.processed, key].slice(-500);
      return paused;
    }
    case 'resume': {
      requireThat(game.paused, 'Ván đang hoạt động.');
      game.paused = false; delete game.pauseReason;
      game.deadline = game.remainingMs > 0 ? now + game.remainingMs : null; break;
    }
    case 'timer': {
      requireThat(Number.isInteger(cmd.seconds) && cmd.seconds! >= 0 && cmd.seconds! <= 3600, 'Thời gian từ 0 đến 3600 giây.');
      game.remainingMs = cmd.seconds! * 1000;
      game.deadline = cmd.seconds ? now + game.remainingMs : null; break;
    }
    case 'clue-limit': {
      requireThat(game.spy?.flexibleOnline && ['deal','discussion'].includes(game.phase), 'Chỉ có thể đổi số lượt gợi ý trước hoặc giữa các vòng.');
      requireThat([1,2,3].includes(cmd.spyClueRoundLimit ?? 0) && cmd.spyClueRoundLimit! >= game.spy.clueRound,
        'Số lượt gợi ý phải từ vòng hiện tại đến tối đa 3.');
      game.spy.setup.clueRoundLimit = cmd.spyClueRoundLimit; break;
    }
    case 'remove': {
      requireThat(game.phase === 'lobby', 'Chỉ xóa người trong phòng chờ.');
      const id = cmd.targets?.[0];
      requireThat(game.players.some(p => p.id === id && !p.host), 'Không thể xóa người này.');
      game.players = game.players.filter(p => p.id !== id); break;
    }
    case 'reset': {
      if (game.memes) game.memes = { enabled: game.memes.enabled, events: [], nextSendAt: {} };
      delete game.wolf; delete game.spy; delete game.bingo; delete game.winner;
      delete game.knownWolfIds;
      delete game.voteOutcome; delete game.lynchedIds;
      game.players.forEach(p => p.alive = true);
      game.phase = 'lobby'; game.paused = false; delete game.pauseReason;
      game.seen = []; game.choices = {}; game.messages = {}; move(game); break;
    }
    default: throw Error('Thao tác không được hỗ trợ.');
  }
  synchronize(game);
  game.version++;
  game.processed = [...game.processed, key].slice(-500);
  return game;
}

export function onlineView(game: OnlineGame, id: string, online: Set<string>): OnlineView {
  const me = game.players.find(p => p.id === id)!;
  const state = game.wolf;
  const player = state?.players.find(p => p.id === id);
  const spyPlayer = game.spy?.players.find(p => p.id === id);
  const bingoPlayer = game.bingo?.players.find(p => p.id === id);
  const task = onlineTask(game, id);
  const role = state && wolf.slotRole(state);
  const phaseLabels: Record<string, string> = { lobby: 'Phòng chờ', deal: 'Nhận thẻ riêng', night: 'Đêm · Cả làng ngủ', day: 'Trời sáng · Thảo luận',
    clues: 'Vòng gợi ý', discussion: 'Thảo luận Bingo', publications: 'Công bố gợi ý', vote: 'Biểu quyết', reveal: 'Công bố người bị loại', 'white-guess': 'Kẻ Trắng đoán từ', ended: 'Kết thúc ván' };
  let secret: OnlineView['secret'];
  // Day ballots are public. Night wolf ballots stay within the wolf team and host.
  const showVotes=game.phase==='vote'||(game.phase==='night'&&state&&wolf.slotRole(state)==='wolf'&&(me.host||(player&&wolf.faction(state,player)==='wolf')));
  const votesByTarget:OnlineView['votesByTarget']=showVotes?{}:undefined;
  if(votesByTarget)for(const [voter,choice] of Object.entries(game.choices))for(const target of choice.targets)(votesByTarget[target]??=[]).push(voter);
  if (player?.role) {
    // Legacy rooms without a snapshot conservatively hide converted half-wolves until night.
    const known = game.knownWolfIds ?? state!.players.filter(p => wolf.faction(state!, p) === 'wolf' && (p.role !== 'halfWolf' || game.phase === 'night')).map(p => p.id);
    const allies = known.includes(id) ? state!.players.filter(p => p.id !== id && known.includes(p.id)) : [];
    const lover = state!.lovers?.includes(id) ? state!.players.find(p => p.id === state!.lovers!.find(other => other !== id)) : undefined;
    const publicPerson = (p: wolf.MPlayer) => ({ id:p.id, name:p.name, alive:game.players.find(q=>q.id===p.id)?.alive ?? p.alive });
    secret = { title: wolf.roleLabel[player.role], image: `/art/roles/${player.role}.webp`, role: player.role,
      allies: { wolves:allies.map(publicPerson), lover:lover ? publicPerson(lover) : undefined }, history:game.messages[id] ?? [],
      detail: [known.includes(id) ? 'Phe Sói.' : '',
        player.role === 'halfWolf' ? (known.includes(id) ? 'Bạn đã trở thành Sói.' : 'Bạn chưa nhận thông báo hóa Sói.') : '',
        state!.blocked === id && game.phase === 'night' ? 'Kỹ năng của bạn bị khóa trong đêm này.' : ''].filter(Boolean).join(' ') };
  }
  if (spyPlayer?.role && game.spy?.words) secret = {
    title: spyPlayer.role === 'white' ? 'Kẻ Trắng' : game.spy.words[spyPlayer.role], image: '/spy.jpg',
    detail: spyPlayer.role === 'white' ? 'Bạn không có từ khóa. Lắng nghe để suy luận.' : 'Ghi nhớ từ khóa và đưa gợi ý khi đến lượt.',
  };
  if (bingoPlayer && game.bingo) secret = {
    title: 'Thẻ gợi ý bí mật',
    image: bingoCoverImage(game.bingo, bingoPlayer),
    detail: `${bingoPlayer.hints[0]} · ${bingoPlayer.hints[1]}`,
    hints: bingoPlayer.hints,
  };
  const bingoEnded = game.bingo?.phase === 'ended';
  const reviewCards = me.host && bingoEnded;
  const answerTerms = game.bingo ? [game.bingo.keyword, ...game.bingo.synonyms].map(normalizeBingoAnswer).filter(Boolean) : [];
  const publicText = (value: string) => !me.host && answerTerms.some(term =>
    ` ${normalizeBingoAnswer(value)} `.includes(` ${term} `)) ? '•••' : value;
  const publicBingo: PublicBingoView | undefined = game.bingo ? {
    phase: game.bingo.phase,
    id: game.bingo.id,
    difficulty: game.bingo.difficulty && publicText(game.bingo.difficulty),
    extraTotal: game.bingo.extras.length,
    extraIndex: game.bingo.extraIndex,
    revealedExtras: game.bingo.extras.slice(0, game.bingo.extraIndex).map(publicText),
    speakerId: currentBingoSpeakerId(game.bingo),
    publications: game.bingo.publications.map(item => ({
      playerId: item.playerId,
      playerName: item.playerName,
      first: publicText(item.first),
      second: publicText(item.second),
      ...(reviewCards ? { fakeIndex: item.fakeIndex } : {}),
    })),
    guesses: (game.bingo.guesses ?? []).map(guess => ({ ...guess, answer: publicText(guess.answer) })),
    players: game.bingo.players.map(player => ({
      id: player.id,
      name: player.name,
      attempts: player.attempts,
      bingoLocked: player.bingoLocked,
      avatarId: player.avatarId,
      published: game.bingo!.publications.some(item => item.playerId === player.id),
      ...(reviewCards ? { hints: player.hints } : {}),
    })),
    ...(reviewCards ? { keyword: game.bingo.keyword, synonyms: game.bingo.synonyms } : {}),
    winnerId: game.bingo.winnerId,
    endedWithoutWinner: game.bingo.endedWithoutWinner,
    reward: game.bingo.reward && publicText(game.bingo.reward),
  } : undefined;
  const players = game.players.map(p => {
    const w = state?.players.find(q => q.id === p.id), s = game.spy?.players.find(q => q.id === p.id);
    const reveal = me.host || game.phase === 'ended' || game.spy?.eliminations.some(e => e.id === p.id && e.revealed);
    return { ...p, online: online.has(p.id), seen: game.seen.includes(p.id),
      role: reveal ? (w?.role ? wolf.roleLabel[w.role] : s?.role ? spyRoleLabel[s.role] : undefined) : undefined,
      word: (me.host || game.phase === 'ended') && s?.role ? s.role === 'white' ? 'Không có từ khóa' : game.spy?.words?.[s.role] : undefined };
  });
  const publicLog = state ? game.phase === 'ended' ? state.log : state.log.filter(line => /^Sáng ngày|bị treo cổ|Hủy treo cổ/.test(line) || line.includes('bị treo cổ.') || line.includes('bị treo nhưng vẫn sống.')) : game.spy?.log ?? [];
  const announcements: string[] = [];
  if (state && ['day', 'vote', 'ended'].includes(game.phase)) {
    if (state.shamanTarget) announcements.push(`${state.players.find(p => p.id === state.shamanTarget)?.name} được phong ấn, không thể bị chọn đến đêm sau.`);
    if (state.counts.arsonist) announcements.push(`Đã tẩm dầu ${state.players.filter(p => p.alive && state.oiled.includes(p.id)).length}/${state.players.filter(p => p.alive).length} người sống.`);
    if (state.deathsLastNight.some(id => state.players.find(p => p.id === id)?.role === 'arsonist')) announcements.push('Kẻ tẩm dầu đã chết.');
  }
  return { protocol: 2, gameId: game.gameId, code: game.code, phase: game.phase, phaseId: game.phaseId, version: game.version,
    paused: game.paused, pauseReason: game.pauseReason, remainingMs: game.remainingMs, deadline: game.deadline, serverTime: Date.now(),
    me, players, secret, votesByTarget, task, choice: game.choices[id], messages: game.messages[id] ?? [],
    voteOutcome: game.gameId === 'werewolf' ? game.voteOutcome : undefined,
    eliminatedByVote: game.gameId === 'werewolf' ? game.lynchedIds?.includes(id) ?? false : undefined,
    morning: state && (['day','vote'].includes(game.phase) || (game.phase==='ended' && state.log.at(-1)?.startsWith(`Sáng ngày ${state.day}:`))) && state.log.some(line=>line.startsWith(`Sáng ngày ${state.day}:`)) ? {day:state.day,deaths:state.deathsLastNight.length,text:state.log.filter(line=>line.startsWith(`Sáng ngày ${state.day}:`)).at(-1)!} : undefined,
    nightTransition: me.host && game.phase === 'night' && state && role ? { current:role, next:wolf.roleOrder[nextNightSlot(state)], currentDead:deadSlot(state), nextDead:nextNightSlot(state)<wolf.roleOrder.length && deadSlot({ ...state, slot:nextNightSlot(state) }) } : undefined,
    memes: game.gameId === 'werewolf' ? { enabled: game.memes?.enabled ?? true, events: game.memes?.enabled === false ? [] : (game.memes?.events ?? []).filter(event => event.expiresAt > Date.now()), nextSendAt: game.memes?.nextSendAt[id] ?? 0 } : undefined,
    phaseLabel: game.phase === 'night' && me.host && role ? `Đêm · ${wolf.roleLabel[role]}` : game.gameId === 'bingo' && game.phase === 'discussion' ? 'Thảo luận & BINGO' : phaseLabels[game.phase] ?? game.phase,
    round: state?.day ?? game.spy?.clueRound ?? 0, winner: game.winner,
    recap: game.phase === 'ended' ? state ? summarizeModeratorGame(state) : game.spy ? spy.spyRecap(game.spy) : game.bingo ? (game.bingo.winnerId ? `${game.winner} BINGO chính xác!` : 'Chưa có người đoán đúng') : undefined : undefined,
    choices: me.host ? game.choices : undefined, actors: me.host ? nightActors(game) : undefined,
    hostWolf: me.host ? state : undefined, hostSpy: me.host ? game.spy : undefined, hostBingo: me.host ? game.bingo : undefined, bingo: publicBingo,
    bingoGuessPending: game.bingo?.pendingGuess?.playerId === id,
    bingoAwaitingConfirmation: !!game.bingo?.pendingGuess,
    speaker: game.spy?.phase === 'white-guess' ? game.spy.whiteQueue[0] : game.spy?.order[game.spy.spoken.length],
    clueNotes: game.spy?.clueNotes, quota: game.spy ? spy.spyVoteQuota(game.spy) : 1,
    spyFlexible: game.spy?.flexibleOnline ?? false,
    spyVoteCapacity: me.host && game.spy ? spy.spyVoteCapacity(game.spy) : 0,
    spyMaxEliminations: me.host && game.spy ? spy.spyMaxEliminations(game.spy) : 0,
    spyEliminationsUsed: me.host ? game.spy?.eliminatedCount ?? 0 : 0,
    clueRoundsCompleted: game.spy?.completedClueRounds ?? 0,
    clueRoundLimit: game.spy?.setup.clueRoundLimit ?? 3,
    canStartClueRound: !!game.spy?.flexibleOnline &&
      game.spy.clueRound < (game.spy.setup.clueRoundLimit ?? 3),
    announcements, log: me.host ? state?.log ?? game.spy?.log ?? game.bingo?.log ?? [] : publicLog };
}
