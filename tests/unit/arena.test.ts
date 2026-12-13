import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { roleFaces, singleRoles, tileNames } from '../../src/arena/role-tiles';
import tubeLayouts from '../../shared/tube-layouts.json';
import { tubeMoveLowerBound, tubeSolution } from '../../scripts/arena-players.mjs';
import {
  beginRound,
  closeRound,
  defaultRound,
  finish,
  validateRounds,
  type Arena,
} from '../../shared/arena';
import {
  advanceBoard,
  blocks,
  cluster,
  deck,
  makeBoard,
  play,
  pour,
  progress,
  sizes,
  recommendedTime,
  tubePuzzle,
  type Board,
  type Level,
  type Mini,
  type Round,
} from '../../shared/arena-games';
const round = (game: Mini, level: Level = 0): Round => ({
  ...defaultRound(),
  game,
  level,
});
it('validates optional role art and provides a distinct image for every pair and piece', () => {
  for (const game of ['bricks', 'memory'] as const) {
    for (const level of [0, 1, 2] as const) {
      const setup = { ...round(game, level), roleArt: true };
      validateRounds([setup]);
      expect(makeBoard(setup, 11)).toEqual(makeBoard(round(game, level), 11));
      if (game === 'memory') {
        const faces = roleFaces(91, sizes.memory[level]);
        expect(faces).toEqual(roleFaces(91, sizes.memory[level]));
        if (level < 2) expect(Math.max(...faces)).toBeLessThan(18);
        const names = deck(level, 11).map(face => tileNames[faces[face]]);
        expect(names).not.toContain(undefined);
        expect(new Set(names).size).toBe(sizes.memory[level]);
        for (const name of new Set(names)) expect(names.filter(n => n === name)).toHaveLength(2);
      }
    }
  }
  const eligible = readdirSync('public/art/roles').filter(file => file.endsWith('.webp'))
    .map(file => file.slice(0, -5)).filter(role => !role.includes('2') && !['day', 'night'].includes(role)).sort();
  expect(singleRoles).toEqual(eligible);
  const brickFaces = roleFaces(43, 7);
  expect(brickFaces).toEqual(roleFaces(43, 7));
  expect(brickFaces).not.toEqual(roleFaces(51, 7));
  expect(Math.max(...brickFaces)).toBeLessThan(18);
  expect(new Set(brickFaces.map(face => tileNames[face])).size).toBe(7);
  expect(() => validateRounds([{ ...round('jigsaw'), roleArt: true }])).toThrow();
  expect(() => validateRounds([{ ...round('memory'), roleArt: 'yes' } as unknown as Round])).toThrow();
});
function table(): Arena {
  return {
    code: 'TESTROOM',
    host: '0',
    hostPlays: true,
    rounds: [2, 2, 2, 1].map((eliminate) => ({ ...defaultRound(), eliminate })),
    players: Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: 'Player ' + i,
      status: 'playing',
      pct: 0,
      seq: 0,
    })),
    phase: 'lobby',
    pausedAt: 0,
    deadline: 0,
    index: -1,
    quota: 0,
    passed: [],
    winner: null,
    version: 0,
  };
}
describe('Ai đỉnh nhất???', () => {
  it('caps the short hard-mode tube at three layers and undoes a partial pour', () => {
    const r = round('tubes',2);
    const initial = [[3,3,3],[3],[3]];
    const b: Extract<Board,{kind:'tubes'}> = { kind:'tubes', initial, tubes:structuredClone(initial), smallTube:2 };
    expect(play(b,r,{a:0,b:2},0)).toBe(true);
    expect(b.tubes).toEqual([[3],[3],[3,3,3]]);
    expect(play(b,r,{a:1,b:2},0)).toBe(false);
    expect(play(b,r,{a:-2},0)).toBe(true);
    expect(b.tubes).toEqual(initial);
  });
  it.each([0, 1, 2] as const)('verifies every banked layout at level %i with server rules', level => {
    const r = round('tubes', level);
    const [min, max] = [[12, 19], [20, 26], [27, 45]][level];
    expect(new Set(tubeLayouts[level]).size).toBe(tubeLayouts[level].length);
    expect(tubeLayouts[level].length).toBeGreaterThan(6);
    for (const layout of tubeLayouts[level]) {
      const stacks = layout.split(' ').map(t => Array.from(t, Number));
      const initial = [...stacks, [], []];
      const board: Extract<Board, {kind: 'tubes'}> = {
        kind: 'tubes', initial, tubes: structuredClone(initial),
        smallTube: level === 2 ? stacks.length : undefined,
      };
      expect(tubeMoveLowerBound(initial)).toBeGreaterThanOrEqual(min);
      const path = tubeSolution(initial, board.smallTube, max, 500);
      expect(path).toBeTruthy();
      for (const [a, target] of path)
        expect(play(board, r, {a, b: target}, 0)).toBe(true);
      expect(progress(board, r)).toBe(1);
    }
  });
  it.each([
    ['4581','659A','','1282','A765','1342','A138','6484','97A6','5327','9973'],
    ['47A2','1939','7585','26A8','4816','','5A95','3A83','4661','4327','1279'],
  ].map(photo => ({photo})))('can finish the photographed hard board and recover after a wrong turn', ({photo}) => {
    const r = round('tubes', 2);
    const initial = photo.map(t => Array.from(t, c => parseInt(c, 16) - 1).reverse());
    const b: Extract<Board, {kind:'tubes'}> = {kind:'tubes', initial, tubes:structuredClone(initial)};
    for (const [a, target] of tubeSolution(initial)) expect(play(b,r,{a,b:target},0)).toBe(true);
    expect(progress(b,r)).toBe(1);
    play(b,r,{a:-1},0);
    expect(b.tubes).toHaveLength(12);
    const reset = structuredClone(b.tubes);
    expect(play(b,r,{a:0,b:11},0)).toBe(true);
    expect(play(b,r,{a:-2},0)).toBe(true);
    expect(b.tubes).toEqual(reset);
    expect(play(b,r,{a:-2},0)).toBe(false);
  });
  it('uses seven tetrominoes with nineteen distinct rotated shapes', () => {
    const shapes = new Set<string>();
    for (let piece = 0; piece < 7; piece++)
      for (let rotation = 0; rotation < 4; rotation++) {
        const cells = blocks(piece, rotation);
        expect(new Set(cells.map(cell => cell.join(','))).size).toBe(4);
        shapes.add(cells.map(cell => cell.join(',')).sort().join(';'));
      }
    expect(shapes.size).toBe(19);
  });
  it('allows one player and zero eliminations across rounds', () => {
    const a = table();
    a.players = [a.players[0]];
    a.rounds = [0, 0].map((eliminate) => ({ ...defaultRound(), eliminate }));
    validateRounds(a.rounds, 1);
    beginRound(a, 0);
    a.phase = 'playing';
    finish(a, a.players[0], 10);
    expect(a.phase).toBe('results');
    beginRound(a, 8000);
    a.phase = 'playing';
    finish(a, a.players[0], 8010);
    expect(a.phase).toBe('ended');
    expect(a.winner).toBe(a.host);
  });
  it('reserves mine round places by finish order and eliminates remaining players at timeout', () => {
    const room = table();
    room.rounds = [{ ...defaultRound(), game:'mines', eliminate:7 }];
    beginRound(room, 0);
    room.phase = 'playing';
    finish(room, room.players[0], 10);
    finish(room, room.players[1], 11);
    expect(room.phase).toBe('playing');
    expect(room.passed).toEqual([room.players[0].id]);
    expect(room.players[1].status).toBe('playing');
    closeRound(room, room.deadline);
    expect(room.players[1].status).toBe('out');
    expect(room.winner).toBe(room.players[0].id);
  });
  it('closes an untimed mine round as soon as the last place is taken', () => {
    const room = table();
    room.rounds[0] = { ...defaultRound(), game: 'mines', closeMode: 'quota', eliminate: 6 };
    beginRound(room, 0);
    room.phase = 'playing';
    room.deadline = 0;
    finish(room, room.players[0], 500_000);
    expect(room.phase).toBe('playing');
    finish(room, room.players[1], 600_000);
    expect(room.phase).toBe('results');
    expect(room.passed).toEqual(room.players.slice(0, 2).map(p => p.id));
  });
  it('offers longer recommended time as each game gets harder', () => {
    for (const game of ['memory', 'tubes', 'bricks', 'jigsaw'] as const) {
      expect(recommendedTime(game, 0)).toBeLessThan(recommendedTime(game, 1));
      expect(recommendedTime(game, 1)).toBeLessThan(recommendedTime(game, 2));
    }
  });
  it('allocates 6 → 4 → 2 → 1 seats including the host, and closes the last seat once', () => {
    const a = table();
    validateRounds(a.rounds, 8);
    for (const quota of [6, 4, 2, 1]) {
      beginRound(a, 0);
      a.phase = 'playing';
      expect(a.quota).toBe(quota);
      for (const p of a.players) {
        finish(a, p, 10);
        finish(a, p, 10);
      }
      expect(a.passed).toHaveLength(quota);
    }
    expect(a.winner).toBe(a.host);
  });
  it('shrinks an underfilled round and rejects late or paused finishers', () => {
    const a = table();
    beginRound(a, 0);
    a.phase = 'playing';
    a.pausedAt = 1;
    finish(a, a.players[0], 20);
    a.pausedAt = 0;
    finish(a, a.players[0], a.deadline);
    expect(a.passed).toEqual([]);
    for (const p of a.players.slice(0, 4)) finish(a, p, 10);
    closeRound(a, 3000);
    beginRound(a, 8000);
    expect(a.quota).toBe(2);
    closeRound(a, 11000);
    expect(a.phase).toBe('ended');
    expect(a.winner).toBeNull();
  });
  it('rejects impossible tournament schedules on the server', () => {
    expect(() => validateRounds(table().rounds, 7)).toThrow();
    expect(() =>
      validateRounds([{ ...defaultRound(), seconds: 29 }], 2),
    ).toThrow();
    expect(() => validateRounds([], 2)).toThrow();
  });
  for (const level of [0, 1, 2] as const) {
    it(
      'handles all memory pairs without sharing the concealed layout at level ' +
        level,
      () => {
        const r = round('memory', level),
          hidden = deck(level, 1321),
          b = makeBoard(r, 1321);
        if (b.kind !== 'memory') throw Error();
        expect(b.faces).toEqual({});
        expect(hidden.length).toBe([24, 32, 40][level]);
        const wrong = hidden.findIndex((x) => x !== hidden[0]);
        play(b, r, { a: 0 }, 0, hidden);
        play(b, r, { a: wrong }, 5, hidden);
        expect(play(b, r, { a: 0 }, 10, hidden)).toBe(false);
        expect(b.hideAt).toBe(325);
        advanceBoard(b, r, 324);
        expect(b.open).toHaveLength(2);
        advanceBoard(b, r, 325);
        expect(b.faces).toEqual({});
        for (const color of new Set(hidden))
          hidden.forEach((v, i) => {
            if (v === color)
              expect(play(b, r, { a: i }, 700, hidden)).toBe(true);
          });
        expect(progress(b, r)).toBe(1);
      },
    );
    it(
      'supports connected clusters, returning to the tray and completing every jigsaw size ' +
        level,
      () => {
        const r = round('jigsaw', level),
          b = makeBoard(r, 21);
        if (b.kind !== 'jigsaw') throw Error();
        expect(b.n).toBe([5, 6, 7][level]);
        play(b, r, { a: 0, b: 0 }, 0);
        play(b, r, { a: 1, b: 1 }, 0);
        expect(cluster(b, 0)).toEqual([0, 1]);
        expect(play(b, r, { a: 0, b: b.n - 1 }, 0)).toBe(true);
        expect(play(b, r, { a: 0, b: -1 }, 0)).toBe(true);
        expect(b.cells[1]).toBe(1);
        for (let i = 0; i < 4; i++) expect(play(b, r, {a: -1}, 0)).toBe(true);
        expect(play(b, r, {a: -1}, 0)).toBe(false);
        for (let i = 0; i < b.cells.length; i++)
          expect(play(b, r, { a: i, b: i }, 0)).toBe(true);
        expect(progress(b, r)).toBe(1);
      },
    );
    it(
      'generates full color sets, the specified empty tubes and repeatable valid pours ' +
        level,
      () => {
        for (const seed of [123, 456, 789]) {
          const t = tubePuzzle(level, seed);
          expect(t).toEqual(tubePuzzle(level, seed));
          expect(t.filter((v) => v.length === 0)).toHaveLength(2);
          for (let c = 0; c < sizes.tubes[level]; c++)
            expect(t.flat().filter((v) => v === c)).toHaveLength(4);
          for (const stack of t.filter(stack => stack.length))
            expect(new Set(stack).size).toBeGreaterThanOrEqual(level === 0 ? 2 : 3);
        }
        expect(pour([[1], [0]], 0, 1)).toBe(false);
        const t = [[2, 1, 1], [1], []];
        expect(pour(t, 0, 1)).toBe(true);
        expect(t).toEqual([[2], [1, 1, 1], []]);
      },
    );
    it(
      'counts a valid completed line against each brick target ' + level,
      () => {
        const r = round('bricks', level),
          b: Board = makeBoard(r, 1);
        if (b.kind !== 'bricks') throw Error();
        expect(sizes.bricks[level]).toBe([10, 15, 20][level]);
        expect(recommendedTime('bricks',level)).toBe([600,900,1200][level]);
        validateRounds([{...r, seconds: recommendedTime('bricks',level), eliminate:0}],1);
        b.lines = sizes.bricks[level] - 1;
        b.piece = 0;
        b.x = 0;
        b.field[19].fill(1, 4);
        play(b, r, { a: 4 }, 0);
        expect(b.lastClear?.rows).toEqual([19]);
        expect(progress(b, r)).toBe(1);
      },
    );
  }
});
