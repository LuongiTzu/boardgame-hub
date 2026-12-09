import { bingoAvatars, memeCatalog, reactionMeme } from '../memes';

export type BingoDifficulty = 'hard' | 'medium' | 'easy';

export type BingoHintItem = {
  text: string;
  difficulty?: BingoDifficulty;
  explanation?: string;
};

export type BingoPlayer = {
  avatarId?: string;
  coverId?: string;
  id: string;
  name: string;
  hints: [string, string];
  hintExplanations?: [string, string];
  hintDifficulties?: [BingoDifficulty, BingoDifficulty];
  attempts: number;
  bingoLocked: boolean;
  cardOpen: boolean;
};

export type BingoPublication = {
  playerId: string;
  playerName: string;
  first: string;
  second: string;
  fakeIndex?: 0 | 1;
};

export type BingoGuessRecord = {
  id: string;
  playerId: string;
  playerName: string;
  answer: string;
  correct: boolean;
  verdict: BingoGuessVerdict;
  attemptsLeft: number;
  at: number;
};

export type BingoGuessVerdict = 'correct' | 'close' | 'wrong';

export type BingoPendingGuess = {
  playerId: string;
  playerName: string;
  answer: string;
  aiVerdict?: BingoGuessVerdict;
  aiPending?: boolean;
  aiError?: string;
};

export type BingoSetup = {
  count: number;
  topic?: string;
  difficulty?: string;
  keyword: string;
  synonyms: string[];
  hints: string[];
  hintDetails?: BingoHintItem[];
  extras: string[];
  riskReview?: string;
  players: { id: string; name: string; avatarId?: string }[];
  hintsShuffled?: boolean;
};

export type BingoGame = {
  id: string;
  phase: 'deal' | 'publications' | 'discussion' | 'ended';
  topic?: string;
  difficulty?: string;
  keyword: string;
  synonyms: string[];
  extras: string[];
  extraIndex: number;
  riskReview?: string;
  players: BingoPlayer[];
  publications: BingoPublication[];
  speakerOrder: string[];
  speakerIndex: number;
  guesses: BingoGuessRecord[];
  pendingGuess?: BingoPendingGuess;
  winnerId?: string;
  endedWithoutWinner?: boolean;
  reward?: string;
  log: string[];
};

export type BingoSession = {
  version: 1;
  setup: BingoSetup;
  game?: BingoGame;
  undo: BingoSession[];
};

export const BINGO_REWARD_SUGGESTIONS = [
  'Cả nhóm vào nhóm chat khen người thắng là "Đại ca".',
  'Quay video cả nhóm đồng thanh khen người thắng.',
  'Mỗi người nghĩ một câu khen độc đáo, không được trùng.',
  'Cả nhóm đổi biệt danh trong nhóm chat theo yêu cầu người thắng.',
] as const;

export function defaultBingoSetup(): BingoSetup {
  return { count: 7, topic: '', difficulty: 'Trung bình', keyword: '', synonyms: [], hints: [], extras: [], players: [] };
}

export function cleanBingoSetup(setup: BingoSetup): BingoSetup {
  const hints = setup.hints.map(hint => hint.trim());
  const hintDetails = setup.hintDetails?.slice(0, setup.count * 2).map((detail, index) => ({
    text: hints[index] ?? detail.text.trim(),
    difficulty: detail.difficulty,
    explanation: detail.explanation?.trim() || undefined,
  }));
  return {
    ...setup,
    topic: setup.topic?.trim() || undefined,
    difficulty: setup.difficulty?.trim() || undefined,
    keyword: setup.keyword.trim(),
    synonyms: setup.synonyms.map(value => value.trim()).filter(Boolean),
    hints,
    hintDetails,
    extras: setup.extras.map(value => value.trim()).filter(Boolean),
    riskReview: setup.riskReview?.trim() || undefined,
  };
}

export function canStartBingo(rawSetup: BingoSetup) {
  const setup = cleanBingoSetup(rawSetup);
  if (!Number.isInteger(setup.count) || setup.count < 4 || setup.count > 20) return 'Cần từ 4 đến 20 người chơi.';
  if (setup.players.length !== setup.count || setup.players.some(player => !player.name.trim() || !player.id) ||
      new Set(setup.players.map(player => player.id)).size !== setup.count) return `Cần nhập đủ ${setup.count} tên người chơi.`;
  return validateBingoClues(setup);
}

export function validateBingoClues(setup: Pick<BingoSetup, 'keyword' | 'synonyms' | 'count' | 'hints' | 'extras'>) {
  if (!normalizeBingoAnswer(setup.keyword)) return 'Nhập từ khóa bí mật.';
  if (setup.hints.length !== setup.count * 2) return `Cần đúng ${setup.count * 2} gợi ý chính (2 gợi ý/người).`;
  if (setup.extras.length < 3 || setup.extras.length > 4) return 'Chuẩn bị từ 3 đến 4 gợi ý bổ sung.';
  const answers = [setup.keyword, ...setup.synonyms].map(normalizeBingoAnswer).filter(Boolean);
  const seen = new Set<string>();
  for (const [index, clue] of [...setup.hints, ...setup.extras].entries()) {
    const normalized = normalizeBingoAnswer(clue);
    if (!normalized) return 'Không để trống gợi ý.';
    if (index < setup.hints.length && normalized.split(' ').length > 3) return 'Mỗi gợi ý chính phải tối đa 3 từ.';
    if (seen.has(normalized)) return 'Các gợi ý không trùng lặp.';
    if (answers.some(answer => ` ${normalized} `.includes(` ${answer} `))) return 'Gợi ý không được chứa từ khóa hoặc tên gọi tương đương.';
    seen.add(normalized);
  }
  return '';
}

export function canStartBingoOnline(rawSetup: BingoSetup, availablePlayers: { id: string; name: string }[]) {
  const setup = cleanBingoSetup(rawSetup);
  if (!setup.keyword) return 'Nhập từ khóa bí mật.';
  if (!Number.isInteger(setup.count) || setup.count < 4 || setup.count > availablePlayers.length || setup.count > 20) {
    return `Số người chơi cần từ 4 đến ${Math.min(20, availablePlayers.length)} người.`;
  }
  if (setup.players.length !== setup.count) return `Chọn đúng ${setup.count} người chơi cho ván.`;
  const availableIds = new Set(availablePlayers.map(player => player.id));
  const selectedIds = setup.players.map(player => player.id);
  if (new Set(selectedIds).size !== selectedIds.length || selectedIds.some(id => !availableIds.has(id))) {
    return 'Danh sách người chơi Bingo không hợp lệ.';
  }
  return canStartBingo(setup);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [list[index], list[other]] = [list[other], list[index]];
  }
  return list;
}

type IndexedHint = { text: string; difficulty?: BingoDifficulty; explanation?: string };

function shuffleAndDealHints(setup: BingoSetup, random: () => number): [IndexedHint, IndexedHint][] {
  const items: IndexedHint[] = setup.hints.map((text, index) => ({
    text: text.trim(),
    difficulty: setup.hintDetails?.[index]?.difficulty,
    explanation: setup.hintDetails?.[index]?.explanation?.trim() || undefined,
  }));
  const ordered = setup.hintsShuffled ? items : shuffle(items, random);
  return Array.from({ length: setup.count }, (_, index) =>
    [ordered[index * 2], ordered[index * 2 + 1]] as [IndexedHint, IndexedHint]);
}

export function bingoCoverImage(game: BingoGame, player: BingoPlayer) {
  const id = player.coverId ?? reactionMeme(`${game.id}:${player.id}`);
  return (memeCatalog.find(meme => meme.id === id) ?? memeCatalog[0]).src;
}

export function createBingoGame(rawSetup: BingoSetup, random = Math.random): BingoGame {
  const setup = cleanBingoSetup(rawSetup);
  const error = canStartBingo(setup);
  if (error) throw new Error(error);

  const pairs = shuffleAndDealHints(setup, random);
  const covers = shuffle(memeCatalog, random);
  const players: BingoPlayer[] = setup.players.map((player, index) => {
    const [first, second] = pairs[index];
    return {
      id: player.id,
      name: player.name.trim(),
      avatarId: bingoAvatars.find(avatar => avatar.id === player.avatarId)?.id ?? bingoAvatars[index].id,
      coverId: covers[index].id,
      hints: [first.text, second.text],
      hintExplanations: first.explanation || second.explanation
        ? [first.explanation ?? '', second.explanation ?? '']
        : undefined,
      hintDifficulties: first.difficulty && second.difficulty
        ? [first.difficulty, second.difficulty]
        : undefined,
      attempts: 3,
      bingoLocked: false,
      cardOpen: false,
    };
  });

  return {
    id: crypto.randomUUID(),
    phase: 'deal',
    topic: setup.topic,
    difficulty: setup.difficulty,
    keyword: setup.keyword,
    synonyms: setup.synonyms,
    extras: setup.extras,
    extraIndex: 0,
    riskReview: setup.riskReview,
    players,
    publications: [],
    speakerOrder: players.map(player => player.id),
    speakerIndex: 0,
    guesses: [],
    log: ['Quản trò đã chia thẻ bí mật cho từng người chơi.'],
  };
}

export function currentBingoSpeakerId(game: BingoGame): string | undefined {
  if (game.phase !== 'publications') return undefined;
  const publishedIds = new Set(game.publications.map(item => item.playerId));
  const order = game.speakerOrder?.length ? game.speakerOrder : game.players.map(player => player.id);
  for (let offset = 0; offset < order.length; offset++) {
    const candidate = order[(game.speakerIndex + offset) % order.length];
    if (!publishedIds.has(candidate)) return candidate;
  }
  return undefined;
}

export function publishBingo(player: BingoPlayer, fakeIndex?: 0 | 1, fakeText = ''): BingoPublication {
  if (fakeIndex === undefined) return { playerId: player.id, playerName: player.name, first: player.hints[0], second: player.hints[1] };
  if (fakeIndex === 0) return { playerId: player.id, playerName: player.name, first: fakeText.trim(), second: player.hints[1], fakeIndex };
  return { playerId: player.id, playerName: player.name, first: player.hints[0], second: fakeText.trim(), fakeIndex };
}

export function normalizeBingoAnswer(value: string): string {
  return value
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function submitBingoGuess(
  game: BingoGame,
  playerId: string,
  answer: string,
  now = Date.now(),
  verdict?: BingoGuessVerdict,
): BingoGame {
  const next = structuredClone(game);
  const player = next.players.find(item => item.id === playerId);
  if (!player) throw new Error('Người chơi không hợp lệ.');
  if (next.phase === 'ended') throw new Error('Ván đã kết thúc.');
  if (next.phase !== 'discussion') throw new Error('Chỉ BINGO sau khi tất cả công bố gợi ý.');
  if (player.attempts <= 0) throw new Error('Người này đã hết 3 lượt BINGO.');
  if (player.bingoLocked) throw new Error('Bạn vừa BINGO sai, hãy đợi ít nhất 1 người khác BINGO rồi mới được đoán tiếp.');
  const trimmed = answer.trim();
  if (!trimmed) throw new Error('Nhập đáp án BINGO.');

  const accepted = [next.keyword, ...next.synonyms].map(normalizeBingoAnswer);
  const result = verdict ?? (accepted.includes(normalizeBingoAnswer(trimmed)) ? 'correct' : 'wrong');
  const correct = result === 'correct';
  next.guesses ??= [];

  player.attempts--;
  for (const participant of next.players) participant.bingoLocked = !correct && participant.id === playerId;
  next.guesses.push({
    id: crypto.randomUUID(), playerId, playerName: player.name, answer: trimmed,
    correct, verdict: result, attemptsLeft: player.attempts, at: now,
  });
  if (correct) {
    next.phase = 'ended';
    next.winnerId = player.id;
    next.log.push(`${player.name} BINGO chính xác!`);
  } else {
    const outcome = result === 'close' ? 'Gần đúng' : 'Sai';
    next.log.push(`${player.name} BINGO "${trimmed}" — ${outcome}. Còn ${player.attempts} lượt.`);
  }
  return next;
}
