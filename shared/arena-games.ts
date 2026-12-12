import tubeLayouts from './tube-layouts.json' with { type: 'json' };

export const games = {
  jigsaw: 'Ghép Tranh',
  bricks: 'Xếp Gạch',
  tubes: 'Rót Nước',
  memory: 'Lật Thẻ',
  mines: 'Dò Mìn',
} as const;
export type Mini = keyof typeof games;
export type Level = 0 | 1 | 2;
export type Round = {
  game: Mini;
  level: Level;
  seconds: number;
  roleArt?: boolean;
  closeMode?: 'timed' | 'quota';
  eliminate: number;
  imageId?: string;
};
export const levels = ['Dễ', 'Trung bình', 'Khó'];
export const sizes = {
  jigsaw: [5, 6, 7],
  bricks: [10, 15, 20],
  tubes: [6, 8, 10],
  memory: [12, 16, 20],
  mines: [8, 10, 12],
};
export const mineCounts = [8, 16, 28];
export const fallMs = [900, 700, 500];
// Recommended time in seconds for each puzzle size; hosts can still adjust it.
export const recommendedSeconds: Record<Mini, readonly [number, number, number]> = {
  jigsaw: [300, 420, 540],
  bricks: [600, 900, 1200],
  tubes: [240, 360, 480],
  memory: [180, 240, 300],
  mines: [180, 300, 480],
};
export function recommendedTime(game: Mini, level: Level) {
  return recommendedSeconds[game][level];
}
export function preset(game: Mini, level: Level) {
  const n = sizes[game][level];
  if (game === 'jigsaw') return n + '×' + n + ' · ' + n * n + ' mảnh';
  if (game === 'mines') return n + '×' + n + ' · ' + mineCounts[level] + ' mìn';
  if (game === 'memory') return n + ' cặp · ' + n * 2 + ' thẻ';
  return n + ' ' + (game === 'bricks' ? 'hàng' : 'màu');
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function shuffle<T>(items: T[], rand: () => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
export function deck(level: Level, seed: number) {
  return shuffle(
    Array.from({ length: sizes.memory[level] * 2 }, (_, i) =>
      Math.floor(i / 2),
    ),
    random(seed),
  );
}
export type Mines = {
  kind: 'mines';
  n: number;
  clues: Record<number, number>;
  flags: number[];
  hit?: number;
  first?: number;
  attempt?: number;
  revealedMines?: number[];
};

export function mineStart(n: number) {
  return Math.floor(n / 2) * (n + 1);
}

function neighbors(cell: number, n: number) {
  const cells: number[] = [];
  const x = cell % n, y = Math.floor(cell / n);
  for (let row = Math.max(0, y - 1); row <= Math.min(n - 1, y + 1); row++)
    for (let col = Math.max(0, x - 1); col <= Math.min(n - 1, x + 1); col++)
      if (row * n + col !== cell) cells.push(row * n + col);
  return cells;
}

// Only the server derives the hidden mine positions from the round seed.
export function minefield(level: Level, seed: number, opening?: number, attempt = 0) {
  const n = sizes.mines[level], start = opening ?? mineStart(n);
  const safe = new Set([start, ...neighbors(start, n)]);
  return shuffle(Array.from({ length: n * n }, (_, i) => i).filter(i => !safe.has(i)), random(seed ^ Math.imul(attempt, 0x9e3779b1)))
    .slice(0, mineCounts[level]);
}

function playMines(board: Mines, cell: number, action: number | undefined, hidden: number[], level: Level) {
  if (cell === -1 && action === undefined && board.hit !== undefined) {
    board.clues = {};
    board.flags = [];
    board.attempt = (board.attempt ?? 0) + 1;
    delete board.hit;
    delete board.first;
    delete board.revealedMines;
    return true;
  }
  if (cell < 0 || cell >= board.n ** 2 || board.hit !== undefined ||
      board.clues[cell] !== undefined || hidden.length !== mineCounts[level]) return false;
  const opening = !Object.keys(board.clues).length;
  if (opening && action === 1) return false;
  const flag = board.flags.indexOf(cell);
  if (action === 1) {
    if (flag >= 0) board.flags.splice(flag, 1);
    else if (board.flags.length < mineCounts[level]) board.flags.push(cell);
    else return false;
    return true;
  }
  if (flag >= 0 || action !== undefined) return false;
  const mines = new Set(hidden);
  if (opening) board.first = cell;
  if (mines.has(cell)) {
    board.revealedMines = [...hidden];
    board.hit = cell;
    return true;
  }
  const queue = [cell];
  while (queue.length) {
    const next = queue.pop()!;
    if (board.clues[next] !== undefined || board.flags.includes(next)) continue;
    const around = neighbors(next, board.n);
    const count = around.filter(i => mines.has(i)).length;
    board.clues[next] = count;
    if (!count) queue.push(...around);
  }
  return true;
}

export function pour(tubes: number[][], from: number, to: number, smallTube?: number) {
  const capacity = to === smallTube ? 2 : 4;
  const a = tubes[from],
    b = tubes[to];
  if (
    !a?.length ||
    !b ||
    a === b ||
    b.length >= capacity ||
    (b.length && b.at(-1) !== a.at(-1))
  )
    return false;
  const color = a.at(-1)!;
  while (a.at(-1) === color && b.length < capacity) b.push(a.pop()!);
  return true;
}
export function tubePuzzle(level: Level, seed: number) {
  const rand = random(seed);
  const layouts = tubeLayouts[level];
  const layout = layouts[Math.floor(rand() * layouts.length)];
  const palette = shuffle(Array.from({length: sizes.tubes[level]}, (_, i) => i), rand);
  // Renaming colors and permuting tubes preserve every step of a solution.
  const tubes = layout.split(' ').map(stack => Array.from(stack, digit => palette[Number(digit)]));
  tubes.push([], []);
  return shuffle(tubes, rand);
}
export type Memory = {
  kind: 'memory';
  faces: Record<number, number>;
  matched: number[];
  open: number[];
  hideAt: number;
};
export type Tubes = { kind: 'tubes'; tubes: number[][]; initial: number[][];
  smallTube?: number;
  history?: [from: number, to: number, layers: number][];
};
export type Jigsaw = {
  kind: 'jigsaw';
  cutSeed?: number;
  previews?: number;
  offsets?: Record<number, [number, number]>;
  cells: number[];
  n: number;
  tray: number[];
};
export type Bricks = {
  kind: 'bricks';
  field: number[][];
  piece: number;
  x: number;
  y: number;
  rotation: number;
  lines: number;
  index: number;
  seed: number;
  tick: number;
  dead: boolean;
  lastClear?: { rows: number[]; at: number };
};
export type Board = Mines | Memory | Tubes | Jigsaw | Bricks;
export type Move = { a: number; b?: number; dx?: number; dy?: number };
const shapes = [
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  [
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
];
export function blocks(piece: number, r: number) {
  let p = shapes[piece];
  for (let i = 0; i < r; i++) {
    const max = Math.max(...p.map((v) => v[1]));
    p = p.map(([x, y]) => [max - y, x]);
  }
  return p;
}
export function pieceAt(seed: number, index: number) {
  return shuffle([0, 1, 2, 3, 4, 5, 6], random(seed + Math.floor(index / 7)))[
    index % 7
  ];
}
export function makeBoard(round: Round, seed: number): Board {
  const n = sizes[round.game][round.level];
  switch (round.game) {
    case 'mines': return { kind: 'mines', n, flags: [], clues: {} };
    case 'memory':
      return { kind: 'memory', faces: {}, matched: [], open: [], hideAt: 0 };
    case 'tubes': {
      const initial = tubePuzzle(round.level, seed);
      return { kind: 'tubes', initial, tubes: initial.map((t) => [...t]),
        smallTube: round.level === 2 ? initial.findIndex(t => !t.length) : undefined };
    }
    case 'jigsaw':
      return {
        kind: 'jigsaw',
        cutSeed: seed,
        n,
        cells: Array(n * n).fill(-1),
        tray: shuffle(
          Array.from({ length: n * n }, (_, i) => i),
          random(seed),
        ),
      };
    case 'bricks':
      return {
        kind: 'bricks',
        field: Array.from({ length: 20 }, () => Array(10).fill(0)),
        piece: pieceAt(seed, 0),
        seed,
        index: 0,
        x: 3,
        y: 0,
        rotation: 0,
        lines: 0,
        tick: 0,
        dead: false,
      };
  }
}
function fits(b: Bricks, x: number, y: number, r: number) {
  return blocks(b.piece, r).every(
    ([dx, dy]) =>
      x + dx >= 0 && x + dx < 10 && y + dy < 20 && !b.field[y + dy][x + dx],
  );
}
export function landingY(b: Bricks) {
  let y = b.y;
  while (fits(b, b.x, y + 1, b.rotation)) y++;
  return y;
}
function drop(b: Bricks, elapsed: number) {
  if (fits(b, b.x, b.y + 1, b.rotation)) {
    b.y++;
    return;
  }
  for (const [x, y] of blocks(b.piece, b.rotation))
    b.field[b.y + y][b.x + x] = b.piece + 1;
  const rows = b.field.flatMap((row, i) => row.includes(0) ? [] : [i]);
  if (rows.length) b.lastClear = { rows, at: elapsed };
  b.field = b.field.filter((row) => row.includes(0));
  b.lines += 20 - b.field.length;
  while (b.field.length < 20) b.field.unshift(Array(10).fill(0));
  b.index++;
  b.piece = pieceAt(b.seed, b.index);
  b.x = 3;
  b.y = 0;
  b.rotation = 0;
  b.dead = !fits(b, 3, 0, 0);
}
export function advanceBoard(b: Board, round: Round, elapsed: number) {
  if (b.kind === 'memory' && b.hideAt && elapsed >= b.hideAt) {
    for (const i of b.open) delete b.faces[i];
    b.open = [];
    b.hideAt = 0;
  }
  if (b.kind === 'bricks') {
    const speed = fallMs[round.level];
    while (
      !b.dead &&
      b.lines < sizes.bricks[round.level] &&
      b.tick + speed <= elapsed
    ) {
      b.tick += speed;
      drop(b, b.tick);
    }
  }
}
export function cluster(b: Jigsaw, i: number) {
  const found = new Set([i]),
    queue = [i];
  while (queue.length) {
    const t = queue.pop()!,
      cell = b.cells[t];
    if (cell < 0) continue;
    for (const d of [-1, 1, -b.n, b.n]) {
      const j = t + d;
      if (
        j < 0 ||
        j >= b.cells.length ||
        found.has(j) ||
        b.cells[j] < 0 ||
        b.cells[j] !== cell + d
      )
        continue;
      if (
        Math.abs(d) === 1 &&
        (Math.floor(t / b.n) !== Math.floor(j / b.n) ||
          Math.floor(cell / b.n) !== Math.floor((cell + d) / b.n))
      )
        continue;
      found.add(j);
      queue.push(j);
    }
  }
  return [...found];
}
export function play(
  b: Board,
  round: Round,
  move: Move,
  elapsed: number,
  hidden: number[] = [],
) {
  advanceBoard(b, round, elapsed);
  const { a, b: target } = move;
  if (!Number.isInteger(a)) return false;
  switch (b.kind) {
    case 'mines': return playMines(b, a, target, hidden, round.level);
    case 'memory': {
      if (b.hideAt || a < 0 || a >= hidden.length || b.faces[a] !== undefined)
        return false;
      b.faces[a] = hidden[a];
      b.open.push(a);
      if (b.open.length === 2) {
        if (hidden[b.open[0]] === hidden[a]) {
          b.matched.push(...b.open);
          b.open = [];
        } else b.hideAt = elapsed + 320;
      }
      return true;
    }
    case 'tubes': {
      if (a === -1 && b.initial) {
        // Older hard rounds were created with just one spare tube.
        if (b.initial.length === sizes.tubes[round.level] + 1) b.initial.push([]);
        b.tubes = b.initial.map((t) => [...t]);
        if (round.level === 2) b.smallTube ??= b.initial.findIndex(t => !t.length);
        b.history = [];
        return true;
      }
      if (a === -2) {
        const last = b.history?.pop();
        if (!last) return false;
        const [from, to, layers] = last;
        b.tubes[from].push(...b.tubes[to].splice(-layers));
        return true;
      }
      if (target === undefined || !Number.isInteger(target) || !b.tubes[a]) return false;
      const before = b.tubes[a].length;
      if (!pour(b.tubes, a, target, b.smallTube)) return false;
      const history = b.history ??= [];
      history.push([a, target, before - b.tubes[a].length]);
      if (history.length > 64) history.shift();
      return true;
    }
    case 'jigsaw': {
      if (a === -1) {
        if ((b.previews ?? 0) >= 4) return false;
        b.previews = (b.previews ?? 0) + 1;
        return true;
      }
      if (
        a < 0 ||
        a >= b.cells.length ||
        target === undefined ||
        !Number.isInteger(target) ||
        target < -1 ||
        target >= b.cells.length
      )
        return false;
      const { dx = 0, dy = 0 } = move;
      if (![dx, dy].every(v => Number.isFinite(v) && Math.abs(v) <= 0.5)) return false;
      b.cells[a] = target;
      b.offsets ??= {};
      if (target === -1 || (dx === 0 && dy === 0) || (target === a && Math.hypot(dx, dy) <= 0.45))
        delete b.offsets[a];
      else b.offsets[a] = [dx, dy];
      return true;
    }
    case 'bricks': {
      if (a === 5) return true; // Gravity-only update from the local clock.
      if (b.dead || a < 0 || a > 4) return false;
      if (a === 3) {
        drop(b, elapsed);
        return true;
      }
      if (a === 4) {
        b.y = landingY(b);
        drop(b, elapsed);
        return true;
      }
      const x = b.x + (a === 0 ? -1 : a === 1 ? 1 : 0),
        r = a === 2 ? (b.rotation + 1) % 4 : b.rotation;
      if (!fits(b, x, b.y, r)) return false;
      b.x = x;
      b.rotation = r;
      return true;
    }
  }
}
export function progress(b: Board, r: Round) {
  if (b.kind === 'mines') return Object.keys(b.clues).length / (b.n ** 2 - mineCounts[r.level]);
  if (b.kind === 'memory')
    return b.matched.length / (2 * sizes.memory[r.level]);
  if (b.kind === 'bricks') return Math.min(1, b.lines / sizes.bricks[r.level]);
  if (b.kind === 'tubes')
    return (
      b.tubes.filter((t) => t.length === 4 && t.every((c) => c === t[0]))
        .length / sizes.tubes[r.level]
    );
  return b.cells.filter((cell, id) => cell === id && !b.offsets?.[id]).length / b.cells.length;
}
