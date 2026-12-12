import { blocks, play, pour, sizes } from '../shared/arena-games.ts';

// A pour can merge at most one pair of color runs. Each color needs one final run.
export function tubeMoveLowerBound(tubes) {
  const colors = new Set();
  let runs = 0;
  for (const tube of tubes) {
    for (let i = 0; i < tube.length; i++) {
      colors.add(tube[i]);
      if (tube[i] !== tube[i - 1]) runs++;
    }
  }
  return runs - colors.size;
}

// Offline generation can limit search work and discard unproven candidates.
export function tubeSolution(initial, smallTube, maxMoves = Infinity, maxStates = Infinity) {
  const seen = new Map(), path = [];
  let visited = 0;
  function search(tubes) {
    if (tubes.every(t => !t.length || (t.length === 4 && t.every(v => v === t[0]))))
      return true;
    if (visited >= maxStates || path.length + tubeMoveLowerBound(tubes) > maxMoves ||
        path.length >= maxMoves) return false;
    const key = tubes.filter((_, i) => i !== smallTube).map(t => t.join('.')).sort().join('|')
      + ':' + (tubes[smallTube]?.join('.') ?? '');
    const remaining = maxMoves - path.length;
    if (seen.has(key) && seen.get(key) >= remaining) return false;
    seen.set(key, remaining);
    visited++;
    const moves = [];
    for (let from = 0; from < tubes.length; from++) {
      const a = tubes[from];
      if (!a.length) continue;
      const uniform = a.every(v => v === a[0]);
      if (uniform && a.length === 4) continue;
      for (let to = 0; to < tubes.length; to++) {
        const b = tubes[to];
        if (!b.length && uniform && from !== smallTube && to !== smallTube) continue;
        const next = tubes.map(t => [...t]);
        if (pour(next, from, to, smallTube)) moves.push({
          from, to, next, score: (b.length ? 4 : 0) + (next[from].length ? 0 : 2),
        });
      }
    }
    for (const m of moves.sort((a, b) => b.score - a.score)) {
      path.push([m.from, m.to]);
      if (search(m.next)) return true;
      path.pop();
    }
    return false;
  }
  if (search(initial)) return path;
  if (Number.isFinite(maxMoves) || Number.isFinite(maxStates)) return null;
  throw Error('No solution found for generated tubes');
}
// Evaluate reachable landings by cleared lines, holes, column heights and roughness.
function brickInputs(b, round) {
  let best = Infinity,
    result = [4];
  for (let rotation = 0; rotation < 4; rotation++) {
    const rotated = structuredClone(b),
      inputs = [];
    for (let i = 0; i < rotation; i++) {
      if (!play(rotated, round, { a: 2 }, rotated.tick)) break;
      inputs.push(2);
    }
    const width =
      1 + Math.max(...blocks(rotated.piece, rotated.rotation).map((p) => p[0]));
    for (let x = 0; x <= 10 - width; x++) {
      const candidate = structuredClone(rotated),
        steps = [...inputs],
        direction = x < candidate.x ? 0 : 1;
      while (
        candidate.x !== x &&
        play(candidate, round, { a: direction }, candidate.tick)
      )
        steps.push(direction);
      if (candidate.x !== x) continue;
      play(candidate, round, { a: 4 }, candidate.tick);
      const heights = [];
      let holes = 0;
      for (let col = 0; col < 10; col++) {
        const first = candidate.field.findIndex((row) => row[col] > 0);
        heights.push(first < 0 ? 0 : 20 - first);
        if (first >= 0)
          for (let row = first; row < 20; row++)
            if (!candidate.field[row][col]) holes++;
      }
      const rough = heights
        .slice(1)
        .reduce((s, h, i) => s + Math.abs(h - heights[i]), 0);
      const score =
        holes * 8 +
        heights.reduce((a, b) => a + b, 0) * 0.55 +
        rough * 0.45 -
        (candidate.lines - b.lines) * 2 +
        (candidate.dead ? 10000 : 0);
      if (score < best) {
        best = score;
        result = [...steps, 4];
      }
    }
  }
  return result;
}
export async function solveBoard(c, move, sleep) {
  const active = () =>
    c.room.phase === 'playing' &&
    c.room.players.find((p) => p.id === c.session.playerId).status ===
      'playing';
  const round = c.room.rounds[c.room.index];
  if (round.game === 'jigsaw') {
    for (let tile = 0; tile < c.board.cells.length && active(); tile++)
      await move(c, tile, tile);
  } else if (round.game === 'tubes') {
    // Earlier practice pours may have used the only empty tube.
    await move(c, -1);
    for (const [from, to] of tubeSolution(c.board.tubes, c.board.smallTube)) {
      if (!active()) break;
      await move(c, from, to);
    }
  } else if (round.game === 'memory') {
    const known = new Map(
        Object.entries(c.board.faces).map(([i, color]) => [Number(i), color]),
      ),
      n = sizes.memory[round.level] * 2;
    if (c.board.hideAt) await sleep(670);
    while (active()) {
      const matched = new Set(c.board.matched),
        available = Array.from({ length: n }, (_, i) => i).filter(
          (i) => !matched.has(i),
        );
      if (!available.length) break;
      const alreadyOpen = !c.board.hideAt && c.board.open.length === 1;
      const first = alreadyOpen
        ? c.board.open[0]
        : (available.find(
            (i) =>
              known.has(i) &&
              available.some((j) => i !== j && known.get(i) === known.get(j)),
          ) ?? available.find((i) => !known.has(i)));
      if (first === undefined) throw Error('No memory move');
      if (!alreadyOpen) await move(c, first);
      if (!active()) break;
      known.set(first, c.board.faces[first]);
      const second =
        available.find(
          (i) =>
            i !== first && known.has(i) && known.get(i) === known.get(first),
        ) ?? available.find((i) => i !== first && !known.has(i));
      if (second === undefined) throw Error('No second card');
      await move(c, second);
      if (c.board.faces[second] !== undefined)
        known.set(second, c.board.faces[second]);
      if (c.board.hideAt) await sleep(670);
    }
  } else {
    while (
      active() &&
      !c.board.dead &&
      c.board.lines < sizes.bricks[round.level]
    ) {
      const index = c.board.index;
      for (const a of brickInputs(c.board, round)) {
        if (!active() || c.board.index !== index) break;
        await move(c, a);
      }
    }
  }
}
