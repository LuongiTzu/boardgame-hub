/** Local integration table. SOAK_SECONDS adds gameplay before each round's finish. */
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
const base =
  'http://127.0.0.1:' + Number(process.env.ARENA_LOCAL_PORT ?? 8791) + '/api';
const count = Number(process.env.TABLE_SEATS ?? 20),
  hostPlays = process.env.HOST_PLAYS !== '0';
const mixed = process.env.MIXED_TABLE === '1';
const soak = Number(process.env.SOAK_SECONDS ?? 0);
const latencies = [];
async function post(path, data, token) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(data),
  });
  const body = await res.json();
  assert.ok(res.ok, JSON.stringify(body));
  return body;
}
async function until(check, ms = 12000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw Error('Timed out waiting for room');
    await sleep(15);
  }
}
async function connect(session) {
  const { id, ticket } = await post(
    '/arena/' + session.code + '/ticket',
    {},
    session.token,
  );
  const ws = new WebSocket(
    base.replace('http:', 'ws:') +
      '/arena/' +
      session.code +
      '/ws?id=' +
      id +
      '&ticket=' +
      ticket,
  );
  const client = { ws, session, seq: 0, room: null, board: null, error: null };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.room) {
      client.room = m.room;
      if (m.type === 'snapshot') {
        client.board = m.board;
        client.seq = m.room.players.find((p) => p.id === id).seq;
      }
    }
    if (m.type === 'ack' || m.type === 'physics') {
      client.seq = m.seq;
      client.board = m.board;
    }
    if (m.type === 'error') client.error = m.error;
  };
  await until(() => client.room);
  return client;
}
const send = (c, msg) => c.ws.send(JSON.stringify(msg));
async function move(c, a, b) {
  const seq = c.seq + 1,
    index = c.room.index,
    t = performance.now();
  send(c, { type: 'move', index, seq, move: { a, b } });
  await until(
    () =>
      c.seq >= seq ||
      c.room.phase !== 'playing' ||
      c.room.index !== index ||
      c.error,
  );
  assert.equal(c.error, null);
  if (c.seq >= seq) latencies.push(performance.now() - t);
}
const hostSession = await post('/rooms', {
  name: 'Chủ phòng',
  gameId: 'arena',
  protocol: 2,
});
const seats = [await connect(hostSession)];
try {
  const joined = await Promise.all(
    Array.from({ length: count - (hostPlays ? 1 : 0) }, (_, i) =>
      post('/arena/' + hostSession.code + '/join', {
        name: 'Người ' + (i + 1),
      }),
    ),
  );
  seats.push(...(await Promise.all(joined.map(connect))));
  const host = seats[0];
  const seconds = Math.max(30, Math.min(900, Math.ceil(soak / 3) + 60));
  const rounds = mixed
    ? ['jigsaw', 'tubes', 'memory', 'bricks'].map((game, i) => ({
        game,
        level: 2,
        seconds: Math.max(180, seconds),
        eliminate: [count - 6, 2, 2, 1][i],
      }))
    : [count - 4, 2, 1].map((eliminate) => ({
        game: 'jigsaw',
        level: 2,
        seconds,
        eliminate,
      }));
  send(host, { type: 'start', rounds, hostPlays });
  await until(() => host.room.phase === 'countdown' || host.error);
  assert.equal(host.error, null);
  send(host, { type: 'pause', phase: 'countdown', index: 0 });
  await until(() => seats.every((c) => c.room.pausedAt));
  send(host, { type: 'resume', phase: 'countdown', index: 0 });
  for (let index = 0; index < rounds.length; index++) {
    await until(() =>
      seats.every((c) => c.room.index === index && c.room.phase === 'playing'),
    );
    const racers = seats.filter(
      (c) =>
        c.room.players.find((p) => p.id === c.session.playerId).status ===
        'playing',
    );
    const returning = racers.at(-1),
      pos = seats.indexOf(returning);
    if (!mixed || index === 0) await move(returning, 0, 0);
    returning.ws.close();
    const restored = await connect(returning.session);
    if (!mixed || index === 0) assert.equal(restored.board.cells[0], 0);
    seats[pos] = restored;
    racers[racers.length - 1] = restored;
    // Keep the timed falling-block final live. Exercise the three puzzle
    // rounds for the requested duration, then race the entire final normally.
    const stopAt = Date.now() + (index < 3 ? (soak * 1000) / 3 : 0);
    while (Date.now() < stopAt) {
      await Promise.all(
        racers.map((c) => {
          if (c.board.kind === 'tubes') {
            const empty = c.board.tubes.findIndex((t) => !t.length);
            return empty >= 0 &&
              c.board.tubes.every((t) => t.length === 0 || t.length === 4)
              ? move(
                  c,
                  c.board.tubes.findIndex((t) => t.length),
                  empty,
                )
              : move(c, -1);
          }
          if (c.board.kind === 'memory') {
            const next =
              Array.from({ length: 40 }, (_, i) => i).find(
                (i) =>
                  !c.board.matched.includes(i) && !c.board.open.includes(i),
              ) ?? 0;
            // After a mismatch, the server hides both faces on the next input.
            return move(c, c.board.hideAt ? c.board.open[0] : next);
          }
          return move(c, 0, c.board.cells[0] === 0 ? -1 : 0);
        }),
      );
      await sleep(1000);
    }
    await Promise.all(
      racers.map(async (c) => {
        if (mixed) {
          const { solveBoard } = await import('./arena-players.mjs');
          await solveBoard(c, move, sleep);
          return;
        }
        for (let tile = 0; tile < 49 && c.room.phase === 'playing'; tile++)
          await move(c, tile, tile);
      }),
    );
    await until(() =>
      seats.every((c) => ['ended', 'results'].includes(c.room.phase)),
    );
    for (const c of seats) assert.deepEqual(c.room.passed, host.room.passed);
    assert.equal(
      host.room.passed.length,
      (mixed ? [6, 4, 2, 1] : [4, 2, 1])[index],
    );
  }
  assert.ok(host.room.winner);
  console.log(
    JSON.stringify({
      competitors: count,
      connections: seats.length,
      hostPlays,
      rounds: rounds.length,
      acknowledged: latencies.length,
      p95ms: Math.round(
        latencies.sort((a, b) => a - b)[Math.floor(latencies.length * 0.95)],
      ),
      soakSeconds: soak,
    }),
  );
} finally {
  for (const c of seats) c.ws.close();
}
