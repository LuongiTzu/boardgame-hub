export const games = {
  jigsaw: 'Ghép Tranh',
  bricks: 'Xếp Gạch',
  tubes: 'Rót Nước',
  memory: 'Lật Thẻ',
} as const;
export type Mini = keyof typeof games;
export type Level = 0 | 1 | 2;
export type Round = {
  game: Mini;
  level: Level;
  seconds: number;
  eliminate: number;
};
export const levels = ['Dễ', 'Trung bình', 'Khó'];
export const sizes = {
  jigsaw: [5, 6, 7],
  bricks: [15, 20, 25],
  tubes: [6, 8, 10],
  memory: [12, 16, 20],
};
export const fallMs = [900, 700, 500];
// Recommended time in seconds for each puzzle size; hosts can still adjust it.
export const recommendedSeconds: Record<Mini, readonly [number, number, number]> = {
  jigsaw: [300, 420, 540],
  bricks: [600, 900, 1200],
  tubes: [240, 360, 480],
  memory: [180, 240, 300],
};
export function recommendedTime(game: Mini, level: Level) {
  return recommendedSeconds[game][level];
}
export function preset(game: Mini, level: Level) {
  const n = sizes[game][level];
  if (game === 'jigsaw') return n + '×' + n + ' · ' + n * n + ' mảnh';
  if (game === 'memory') return n + ' cặp · ' + n * 2 + ' thẻ';
  return n + ' ' + (game === 'bricks' ? 'hàng' : 'màu');
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function shuffle<T>(items: T[], rand: () => number) {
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
export function pour(tubes: number[][], from: number, to: number) {
  const a = tubes[from],
    b = tubes[to];
  if (
    !a?.length ||
    !b ||
    a === b ||
    b.length === 4 ||
    (b.length && b.at(-1) !== a.at(-1))
  )
    return false;
  const color = a.at(-1)!;
  while (a.at(-1) === color && b.length < 4) b.push(a.pop()!);
  return true;
}
// Every reverse step is checked by replaying its forward pour.
export function tubePuzzle(level: Level, seed: number) {
  const count = sizes.tubes[level],
    empty = level === 2 ? 1 : 2,
    rand = random(seed);
  let best: number[][] = [],
    bestScore = -1;
  for (let attempt = 0; attempt < 4; attempt++) {
    let tubes = Array.from({ length: count + empty }, (_, i) =>
      i < count ? Array<number>(4).fill(i) : [],
    );
    for (let step = 0; step < count * 8; step++) {
      const moves: { from: number; to: number; n: number; score: number }[] =
        [];
      for (let from = 0; from < tubes.length; from++)
        for (let to = 0; to < tubes.length; to++) {
          const a = tubes[from],
            b = tubes[to],
            color = a.at(-1);
          if (from === to || color === undefined || b.at(-1) === color)
            continue;
          for (let n = 1; n <= 4 - b.length && a[a.length - n] === color; n++) {
            if (a.length === n && !b.length) continue;
            if (a.length !== n && a[a.length - n - 1] !== color) continue;
            moves.push({ from, to, n, score: rand() + (b.length ? 0.3 : 0) });
          }
        }
      if (!moves.length) break;
      const m = moves.reduce((a, b) => (a.score > b.score ? a : b));
      const before = tubes,
        next = tubes.map((t) => [...t]);
      next[m.to].push(...next[m.from].splice(-m.n));
      const check = next.map((t) => [...t]);
      if (
        !pour(check, m.to, m.from) ||
        check.some((t, i) => t.join() !== before[i].join())
      )
        throw Error('Đề rót không hợp lệ');
      tubes = next;
      const score = tubes.reduce(
        (sum, t) => sum + t.filter((v, i) => i > 0 && v !== t[i - 1]).length,
        0,
      );
      if (
        tubes.filter((t) => !t.length).length === empty &&
        score > bestScore
      ) {
        best = tubes;
        bestScore = score;
      }
    }
  }
  // A reversible exchange gives a mixed board with the requested empty tubes.
  if (bestScore < 1) {
    best = Array.from({ length: count + empty }, (_, i) =>
      i < count ? Array<number>(4).fill(i) : [],
    );
    for (let i = 0; i < count; i++) best[i][3] = (i + 1) % count;
  }
  return shuffle(best, rand);
}
export type Memory = {
  kind: 'memory';
  faces: Record<number, number>;
  matched: number[];
  open: number[];
  hideAt: number;
};
export type Tubes = { kind: 'tubes'; tubes: number[][]; initial: number[][] };
export type Jigsaw = {
  kind: 'jigsaw';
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
export type Board = Memory | Tubes | Jigsaw | Bricks;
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
    case 'memory':
      return { kind: 'memory', faces: {}, matched: [], open: [], hideAt: 0 };
    case 'tubes': {
      const initial = tubePuzzle(round.level, seed);
      return { kind: 'tubes', initial, tubes: initial.map((t) => [...t]) };
    }
    case 'jigsaw':
      return {
        kind: 'jigsaw',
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
    case 'tubes':
      if (a === -1 && b.initial) {
        b.tubes = b.initial.map((t) => [...t]);
        return true;
      }
      return (
        target !== undefined &&
        Number.isInteger(target) &&
        pour(b.tubes, a, target)
      );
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
