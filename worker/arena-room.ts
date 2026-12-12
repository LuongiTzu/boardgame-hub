import { DurableObject } from 'cloudflare:workers';
import {
  body,
  hash as digest,
  json,
  nickname,
  secret as key,
} from './room-http';
import {
  beginRound,
  closeRound,
  defaultRound,
  finish,
  roundStart,
  validateRounds,
  type Arena,
  type ConnectionReport,
} from '../shared/arena';
import {
  advanceBoard,
  deck,
  fallMs,
  makeBoard,
  minefield,
  play,
  progress,
  type Board,
  type Move,
  type Round,
} from '../shared/arena-games';

type Credentials = {
  token: string;
  recovery: string;
  connectedBefore?: boolean;
};
type Stored = {
  arena: Arena;
  creds: Record<string, Credentials>;
  seed: number;
  expires: number;
  report?: ConnectionReport;
};
type Identity = { id: string; token: string };

export class EliminationRoom extends DurableObject<unknown> {
  private data?: Stored;
  private boards = new Map<string, Board>();
  private nextAlarm: number | null = null;
  private changedPlayers = new Set<string>();
  private publishAt: number | null = null;
  private get report() {
    return (this.data!.report ??= {
      samples: 0,
      slow: 0,
      reconnects: 0,
      errors: 0,
    });
  }
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.data = await ctx.storage.get('state');
      this.nextAlarm = await ctx.storage.getAlarm();
      // Restore any coalesced progress update after WebSocket hibernation.
      this.boards = await ctx.storage.list<Board>({ prefix: 'board:' });
      if (this.data?.arena.phase === 'playing') {
        this.publishAt = Date.now() + 1000;
        for (const player of this.room.players) this.changedPlayers.add(player.id);
        await this.schedule();
      }
    });
  }
  private get room() {
    return this.data!.arena;
  }
  private player(id: string) {
    return this.room.players.find((player) => player.id === id)!;
  }
  private board(id: string) {
    return this.boards.get('board:' + id);
  }
  private async save() {
    await this.ctx.storage.put('state', this.data!);
  }
  private async schedule() {
    const next = [this.data!.expires];
    if (this.room.deadline && !this.room.pausedAt)
      next.push(this.room.deadline);
    if (this.publishAt !== null) next.push(this.publishAt);
    if (
      this.room.phase === 'playing' &&
      !this.room.pausedAt &&
      this.room.rounds[this.room.index].game === 'bricks'
    ) {
      const r = this.room.rounds[this.room.index],
        start = roundStart(this.room);
      for (const player of this.room.players) {
        const b = this.board(player.id);
        if (player.status === 'playing' && b?.kind === 'bricks' && !b.dead)
          next.push(start + b.tick + fallMs[r.level]);
      }
    }
    const due = Math.min(...next);
    if (this.nextAlarm !== due) {
      await this.ctx.storage.setAlarm(due);
      this.nextAlarm = due;
    }
  }
  private send(ws: WebSocket, data: unknown) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      /* Socket closed during delivery. */
    }
  }
  private broadcast() {
    this.publishAt = null;
    this.changedPlayers.clear();
    const msg = JSON.stringify({
      type: 'room',
      room: this.room,
      now: Date.now(),
    });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        /* Reconnect restores state. */
      }
    }
  }
  private markProgress(id: string, now: number) {
    this.changedPlayers.add(id);
    this.publishAt ??= now + 1000;
  }
  private publishProgress() {
    const changes = this.room.players
      .filter(
        (player) =>
          !this.changedPlayers.size || this.changedPlayers.has(player.id),
      )
      .map((player) => ({ id: player.id, pct: player.pct }));
    const msg = { type: 'progress', index: this.room.index, changes };
    for (const ws of this.ctx.getWebSockets()) this.send(ws, msg);
    this.publishAt = null;
    this.changedPlayers.clear();
  }
  private snapshot(ws: WebSocket, id: string) {
    this.send(ws, {
      type: 'snapshot',
      room: this.room,
      board: this.board(id),
      now: Date.now(),
    });
  }
  private elapsed(now: number) {
    return (this.room.pausedAt || now) - roundStart(this.room);
  }
  private async next(now: number) {
    beginRound(this.room, now);
    this.data!.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const board = makeBoard(this.room.rounds[this.room.index], this.data!.seed);
    const writes: Record<string, Board> = {};
    for (const player of this.room.players) {
      const k = 'board:' + player.id;
      if (player.status === 'playing') {
        writes[k] = structuredClone(board);
        this.boards.set(k, writes[k]);
      } else this.boards.delete(k);
    }
    const stale = this.room.players
      .filter((player) => player.status !== 'playing')
      .map((player) => 'board:' + player.id);
    await this.ctx.storage.transaction(async (tx) => {
      if (stale.length) await tx.delete(stale);
      await tx.put({ state: this.data!, ...writes });
      await tx.setAlarm(this.room.deadline);
    });
    this.nextAlarm = this.room.deadline;
  }
  private async gravity(now: number) {
    const room = this.room,
      r = room.rounds[room.index];
    if (room.phase !== 'playing' || room.pausedAt || r.game !== 'bricks')
      return;
    const start = roundStart(room),
      elapsed = (room.deadline ? Math.min(now, room.deadline - 1) : now) - start;
    const locked: Record<string, Board> = {},
      claims: { id: string; at: number }[] = [];
    let statusChanged = false;
    for (const player of room.players) {
      const b = this.board(player.id);
      if (
        player.status !== 'playing' ||
        b?.kind !== 'bricks' ||
        b.tick + fallMs[r.level] > elapsed
      )
        continue;
      const before = b.index;
      advanceBoard(b, r, elapsed);
      if (b.index === before) continue;
      locked['board:' + player.id] = b;
      const pct = Math.floor(100 * progress(b, r));
      if (pct !== player.pct) {
        player.pct = pct;
        this.markProgress(player.id, now);
      }
      if (pct === 100) claims.push({ id: player.id, at: start + b.tick });
      else if (b.dead) {
        player.toppedOut = true;
        player.status = 'out';
        statusChanged = true;
      }
    }
    if (!Object.keys(locked).length) return;
    for (const claim of claims.sort((x, y) => x.at - y.at))
      finish(room, this.player(claim.id), claim.at);
    if (
      room.phase === 'playing' &&
      room.players.every((player) => player.status !== 'playing')
    )
      closeRound(room, now);
    room.version++;
    await this.ctx.storage.put({ state: this.data!, ...locked });
    for (const player of room.players) {
      const board = locked['board:' + player.id];
      if (!board) continue;
      for (const ws of this.ctx.getWebSockets(player.id))
        this.send(ws, {
          type: 'physics',
          board,
          index: room.index,
          seq: player.seq,
        });
    }
    if (claims.length || statusChanged) this.broadcast();
  }
  private async clock(now: number) {
    await this.gravity(now);
    const room = this.room;
    if (room.pausedAt || !room.deadline || now < room.deadline) return;
    if (room.phase === 'countdown') {
      room.phase = 'playing';
      room.startedAt = now;
      const round = room.rounds[room.index];
      room.deadline = round.closeMode === 'quota' ? 0 : now + round.seconds * 1000;
    } else if (room.phase === 'playing') closeRound(room, now);
    else if (room.phase === 'results') await this.next(now);
    room.version++;
    await this.save();
    this.broadcast();
    if (this.room.phase === 'countdown')
      for (const ws of this.ctx.getWebSockets())
        this.snapshot(ws, (ws.deserializeAttachment() as Identity).id);
    await this.schedule();
  }
  private async issue(id: string) {
    const token = key(),
      recovery = key();
    this.data!.creds[id] = {
      connectedBefore: this.data!.creds[id]?.connectedBefore,
      token: await digest(token),
      recovery: await digest(recovery),
    };
    await this.save();
    return json({
      code: this.room.code,
      gameId: 'arena',
      protocol: 2,
      playerId: id,
      token,
      recovery,
    });
  }
  async fetch(req: Request) {
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        const url = new URL(req.url),
          op = url.pathname.split('/').pop(),
          now = Date.now();
        if (this.data && now >= this.data.expires)
          return json({ error: 'Phòng đã hết hạn.' }, 410);
        if (op === 'image') {
          if (!this.data) return json({ error: 'Không tìm thấy phòng.' }, 404);
          if (req.method === 'GET') {
            const id = url.searchParams.get('id') ?? '';
            if (!/^[a-f0-9]{64}$/.test(id)) return json({ error: 'Mã ảnh không hợp lệ.' }, 400);
            const bytes = await this.ctx.storage.get<Uint8Array>('image:' + id);
            if (!bytes) return json({ error: 'Không tìm thấy ảnh.' }, 404);
            return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' } });
          }
          if (req.method !== 'POST') return json({ error: 'Phương thức không hợp lệ.' }, 405);
          const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
          if (this.room.phase !== 'lobby' || await digest(token) !== this.data.creds[this.room.host]?.token)
            return json({ error: 'Chỉ quản trò được tải ảnh khi thiết lập vòng.' }, 403);
          const { jpeg } = await body(req, 132000);
          if (typeof jpeg !== 'string' || jpeg.length > 131072) throw Error('Ảnh quá lớn.');
          const bytes = Uint8Array.from(atob(jpeg), c => c.charCodeAt(0));
          if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
              bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw Error('Ảnh JPEG không hợp lệ.');
          const id = await digest(jpeg);
          await this.ctx.storage.put('image:' + id, bytes);
          return json({ id });
        }
        const input = req.method === 'POST' ? await body(req) : {};

        if (op === 'create' || op === 'join') {
          const name = nickname(input.name);

          const id = crypto.randomUUID();
          if (op === 'create') {
            if (this.data) return json({ error: 'Trùng mã phòng.' }, 409);
            this.data = {
              arena: {
                code: String(input.code),
                host: id,
                hostPlays: true,
                phase: 'lobby',
                rounds: [defaultRound()],
                index: -1,
                quota: 0,
                passed: [],
                players: [],
                pausedAt: 0,
                deadline: 0,
                version: 0,
                winner: null,
              },
              creds: {},
              seed: 0,
              expires: now + 7 * 86400000,
            };
          }
          if (!this.data) return json({ error: 'Không tìm thấy phòng.' }, 404);
          if (this.room.phase !== 'lobby' || this.room.players.length >= 31)
            throw Error('Phòng đã bắt đầu hoặc đủ chỗ.');
          if (
            this.room.players.some(
              (player) => player.name.toLowerCase() === name.toLowerCase(),
            )
          )
            throw Error('Tên này đã có trong phòng.');
          this.room.players.push({
            id,
            name,
            status: 'playing',
            pct: 0,
            seq: 0,
          });
          this.room.version++;
          const response = await this.issue(id);
          this.broadcast();
          await this.schedule();
          return response;
        }
        if (!this.data) return json({ error: 'Không tìm thấy phòng.' }, 404);
        if (op === 'recover') {
          const h = await digest(String(input.recovery)),
            id = Object.keys(this.data.creds).find(
              (i) => this.data!.creds[i].recovery === h,
            );
          if (!id) return json({ error: 'Mã khôi phục không hợp lệ.' }, 401);
          for (const ws of this.ctx.getWebSockets(id))
            ws.close(4002, 'Phiên đã chuyển');
          return await this.issue(id);
        }
        if (op === 'ticket' || (op === 'exit' && req.method === 'POST')) {
          const h = await digest(
            (req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''),
          );
          const id = Object.keys(this.data.creds).find(
            (i) => this.data!.creds[i].token === h,
          );
          if (!id) return json({ error: 'Phiên đã hết hiệu lực.' }, 401);
          if (op === 'exit') {
            if (id !== this.room.host) return json({ closed: false });
            await this.ctx.storage.deleteAlarm();
            await this.ctx.storage.deleteAll();
            this.data = undefined;
            this.boards.clear();
            for (const ws of this.ctx.getWebSockets()) ws.close(4004, 'Quản trò đã đóng phòng.');
            return json({ closed: true });
          }
          const ticket = key();
          await this.ctx.storage.put('ticket:' + id, {
            ticket,
            token: h,
            until: now + 30000,
          });
          return json({ ticket, id });
        }
        if (
          op === 'ws' &&
          req.headers.get('Upgrade')?.toLowerCase() === 'websocket'
        ) {
          const id = url.searchParams.get('id') ?? '',
            k = 'ticket:' + id;
          const t = await this.ctx.storage.get<{
            ticket: string;
            token: string;
            until: number;
          }>(k);
          if (
            !t ||
            t.token !== this.data.creds[id]?.token ||
            t.ticket !== url.searchParams.get('ticket') ||
            now > t.until
          )
            return json({ error: 'Vé kết nối hết hạn.' }, 401);
          await this.ctx.storage.delete(k);
          await this.clock(now);
          for (const old of this.ctx.getWebSockets(id))
            old.close(4002, 'Phiên đã chuyển');
          const pair = new WebSocketPair(),
            ws = pair[1];
          this.ctx.acceptWebSocket(ws, [id]);
          if (this.data.creds[id].connectedBefore) this.report.reconnects++;
          this.data.creds[id].connectedBefore = true;
          await this.save();
          ws.serializeAttachment({ id, token: this.data.creds[id].token });
          this.snapshot(ws, id);
          return new Response(null, { status: 101, webSocket: pair[0] });
        }
        return json({ error: 'Yêu cầu không hợp lệ.' }, 404);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    });
  }
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    await this.ctx.blockConcurrencyWhile(async () => {
      try {
        if (!this.data || typeof raw !== 'string' || raw.length > 8192) return;
        const { id, token } = ws.deserializeAttachment() as Identity;
        if (
          this.data.creds[id]?.token !== token ||
          ws.readyState !== WebSocket.OPEN
        )
          return;
        const msg = JSON.parse(raw),
          now = Date.now(),
          room = this.room;
        await this.clock(now);
        // Browser timing is diagnostic only. It never determines a seat or finish time.
        const sample = msg.timing;
        const hasTiming =
          Number.isInteger(sample?.samples) &&
          sample.samples > 0 &&
          sample.samples <= 2048 &&
          Number.isInteger(sample.slow) &&
          sample.slow >= 0 &&
          sample.slow <= sample.samples;
        if (hasTiming) {
          this.report.samples += sample.samples;
          this.report.slow += sample.slow;
        }
        if (msg.type === 'report') {
          if (id !== room.host)
            throw Error('Chỉ quản trò có quyền xem số liệu.');
          this.send(ws, { type: 'report', report: this.report });
          if (hasTiming) await this.save();
          return;
        }
        if (msg.type === 'ping') {
          if (hasTiming) await this.save();
          this.send(ws, { type: 'pong' });
          return;
        }
        if (msg.type === 'sync') {
          this.snapshot(ws, id);
          return;
        }
        if (msg.type === 'move') {
          const player = this.player(id),
            board = this.board(id);
          if (
            !board ||
            room.phase !== 'playing' ||
            room.pausedAt ||
            player.status !== 'playing' ||
            msg.index !== room.index ||
            msg.seq !== player.seq + 1
          ) {
            this.snapshot(ws, id);
            return;
          }
          const r = room.rounds[room.index],
            elapsed = this.elapsed(now);
          const changed = play(
            board,
            r,
            msg.move as Move,
            elapsed,
            r.game === 'memory' ? deck(r.level, this.data.seed) :
              board.kind === 'mines' ? minefield(r.level, this.data.seed,
                board.first ?? (Object.keys(board.clues).length ? undefined : msg.move.a), board.attempt) : [],
          );
          const previousPct = player.pct;
          player.seq++;
          player.pct = Math.floor(100 * progress(board, r));
          if (player.pct === 100 && previousPct < 100) finish(room, player, now);
          if (
            board.kind === 'bricks' &&
            board.dead &&
            player.status === 'playing'
          ) {
            player.toppedOut = true;
            player.status = 'out';
          }
          if (
            room.phase === 'playing' &&
            room.players.every((s) => s.status !== 'playing')
          )
            closeRound(room, now);
          room.version++;
          await this.ctx.storage.put({
            state: this.data,
            ['board:' + id]: board,
          });
          this.send(ws, {
            type: 'ack',
            board,
            seq: player.seq,
            index: room.index,
            pct: player.pct,
            now,
            changed,
          });
          if (player.status !== 'playing') this.broadcast();
          else if (player.pct !== previousPct) this.markProgress(id, now);
        } else {
          if (id !== room.host) throw Error('Chỉ quản trò có quyền điều hành.');
          if (msg.type === 'setup' || msg.type === 'start') {
            if (room.phase !== 'lobby') throw Error('Giải đã bắt đầu.');
            if (typeof msg.hostPlays !== 'boolean')
              throw Error('Chọn vai trò quản trò.');
            const count = room.players.length - (msg.hostPlays ? 0 : 1);
            if (count > 30)
              throw Error('Tối đa 30 người thi. Quản trò có thể chỉ theo dõi.');
            validateRounds(
              msg.rounds,
              msg.type === 'start' ? count : undefined,
            );
            const imageKeys = [...new Set((msg.rounds as Round[]).flatMap(r => r.imageId ? ['image:' + r.imageId] : []))];
            if (imageKeys.length && (await this.ctx.storage.get(imageKeys)).size !== imageKeys.length)
              throw Error('Không tìm thấy ảnh ghép của vòng. Hãy chọn lại ảnh.');
            room.rounds = msg.rounds as Round[];
            room.hostPlays = msg.hostPlays;
            this.player(id).status = room.hostPlays ? 'playing' : 'watch';
            if (msg.type === 'start') await this.next(now);
          } else if (msg.type === 'close-round') {
            if (room.phase !== 'playing' || msg.index !== room.index)
              throw Error('Vòng đã thay đổi.');
            room.pausedAt = 0;
            closeRound(room, now);
          } else if (msg.type === 'reset' && room.phase === 'ended') {
            Object.assign(room, { phase: 'lobby', index: -1, quota: 0, passed: [], pausedAt: 0, deadline: 0, winner: null });
            for (const p of room.players) {
              p.status = p.id === room.host && !room.hostPlays ? 'watch' : 'playing';
              delete p.toppedOut;
              delete p.hitMine;
              p.seq = p.pct = 0;
            }
            this.boards.clear();
            await this.ctx.storage.delete(room.players.map(p => 'board:' + p.id));
            this.changedPlayers.clear();
            this.publishAt = null;
          } else if (msg.type === 'pause' || msg.type === 'resume') {
            if (
              (!room.deadline && room.phase !== 'playing') ||
              msg.index !== room.index ||
              msg.phase !== room.phase
            )
              throw Error('Vòng đã thay đổi.');
            if (msg.type === 'pause' && !room.pausedAt) room.pausedAt = now;
            if (msg.type === 'resume' && room.pausedAt) {
              const pauseDuration = now - room.pausedAt;
              if (room.deadline) room.deadline += pauseDuration;
              if (room.startedAt !== undefined) room.startedAt += pauseDuration;
              room.pausedAt = 0;
            }
          } else throw Error('Lệnh không hợp lệ.');
          room.version++;
          await this.save();
          this.broadcast();
          if (msg.type === 'start')
            for (const socket of this.ctx.getWebSockets())
              this.snapshot(
                socket,
                (socket.deserializeAttachment() as Identity).id,
              );
        }
        await this.schedule();
      } catch (e) {
        this.send(ws, { type: 'error', error: (e as Error).message });
        if (this.data) {
          this.report.errors++;
          await this.save();
        }
      }
    });
  }
  webSocketClose(ws: WebSocket, code: number) {
    if (ws.readyState !== WebSocket.CLOSED)
      ws.close(code === 1005 || code === 1006 ? 1000 : code);
  }
  webSocketError(ws: WebSocket) {
    ws.close(1011, 'Kết nối bị gián đoạn');
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.data) return;
      const now = Date.now();
      this.nextAlarm = null;
      if (now >= this.data.expires) {
        for (const ws of this.ctx.getWebSockets())
          ws.close(1000, 'Phòng hết hạn');
        await this.ctx.storage.deleteAll();
        this.data = undefined;
        this.boards.clear();
        return;
      }
      await this.clock(now);
      if (this.publishAt !== null && now >= this.publishAt) this.publishProgress();
      await this.schedule();
    });
  }
}
