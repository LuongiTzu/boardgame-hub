import { expect, it } from 'vitest';
import { makeBoard, mineCounts, minefield, sizes, play, progress, type Round } from '../../shared/arena-games';

it.each([0, 1, 2] as const)('keeps mines secret, handles flags, and resolves a round at level %i', level => {
  const round: Round = {game: 'mines', level, seconds: 300, eliminate: 0};
  const start = 0;
  const hidden = minefield(level, 123, start);
  expect(new Set(hidden).size).toBe(mineCounts[level]);
  expect(hidden).toEqual(minefield(level, 123, start));
  const board = makeBoard(round, 123);
  if (board.kind !== 'mines') throw Error();
  expect(board).toEqual({kind:'mines', n:board.n, flags:[], clues:{}});
  expect(play(board, round, {a:start, b:1}, 0, hidden)).toBe(false);
  expect(play(board, round, {a:start}, 0, hidden)).toBe(true);
  expect(board.clues[start]).toBe(0);
  expect(Object.keys(board.clues).length).toBeGreaterThanOrEqual(4);
  expect(play(board, round, {a:hidden[0], b:1}, 0, hidden)).toBe(true);
  expect(play(board, round, {a:hidden[0]}, 0, hidden)).toBe(false);
  expect(play(board, round, {a:hidden[0], b:1}, 0, hidden)).toBe(true);
  const lost = structuredClone(board);
  expect(play(lost, round, {a:hidden[0]}, 0, hidden)).toBe(true);
  expect(lost.hit).toBe(hidden[0]);
  expect(play(lost, round, {a:0}, 0, hidden)).toBe(false);
  expect(lost.revealedMines).toEqual(hidden);
  expect(play(lost, round, {a:-1}, 0, hidden)).toBe(true);
  expect(lost).toEqual({kind:'mines', n:board.n, flags:[], clues:{}, attempt:1});
  expect(minefield(level,123,start,lost.attempt)).not.toEqual(hidden);
  for (let i = 0; i < board.n ** 2; i++)
    if (!hidden.includes(i)) play(board, round, {a:i}, 0, hidden);
  expect(progress(board, round)).toBe(1);
  for (const mine of hidden) expect(board.clues[mine]).toBeUndefined();
});

it.each([0,1,2] as const)('opens every available neighbor for every starting cell at level %i', level => {
  const round: Round = { game:'mines', level, seconds:180, eliminate:0 };
  const n = sizes.mines[level];
  for (let first = 0; first < n*n; first++) {
    const b = makeBoard(round, 31);
    if (b.kind !== 'mines') throw Error();
    expect(play(b, round, {a:first}, 0, minefield(level,31,first))).toBe(true);
    expect(b.clues[first]).toBe(0);
    for (let i = 0; i < n*n; i++)
      if (Math.abs(first%n-i%n) <= 1 && Math.abs(Math.floor(first/n)-Math.floor(i/n)) <= 1)
        expect(b.clues[i]).toBeDefined();
  }
});
