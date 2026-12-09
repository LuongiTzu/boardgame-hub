import { DurableObject } from 'cloudflare:workers';
import { newGame } from '../shared/game';
import type { BingoPendingGuess } from '../shared/games/bingo';
import { newOnlineGame } from '../shared/online';
import { roomCommand as applyCommand, roomPause as pauseGame, roomView as viewFor, isOnline, type RoomGame } from '../shared/room-engine';
import { onlineSelection } from '../shared/catalog';
import { generateProjectSpyWords, SpyAIError, type GeminiEnv } from './spy-words';
import { BingoAIError, evaluateProjectBingoGuess, generateProjectBingoProposal } from './bingo-puzzle';

interface Env extends GeminiEnv {
  ROOMS: DurableObjectNamespace<GameRoom>;
  ENTRY_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  AI_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
type Credential = { tokenHash: string; recoveryHash: string };
type Stored = { game: RoomGame; credentials: Record<string, Credential>; expiresAt: number };
type Attachment = { playerId: string; tokenHash: string; lastSeen: number };
type Ticket = Attachment & { expiresAt: number };
const ROOM_TTL = 30 * 24 * 60 * 60 * 1000;
const HEARTBEAT_TIMEOUT = 45_000;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
function secret() { return [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join(''); }
async function hash(value: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(n => n.toString(16).padStart(2, '0')).join(''); }
function code() { const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(8))].map(n => alphabet[n % 32]).join(''); }
function nickname(value: unknown) {
  if (typeof value !== 'string') throw new Error('Hãy nhập tên của bạn.');
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('Tên cần từ 2 đến 24 ký tự.');
  return name;
}
async function body(request: Request, maxBytes = 8192): Promise<Record<string, unknown>> {
  // Read incrementally: do not trust Content-Length or buffer an unbounded body.
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Thiếu dữ liệu yêu cầu.');
  let total = 0; const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new Error('Yêu cầu quá lớn.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('Dữ liệu không hợp lệ.');
  return parsed as Record<string, unknown>;
}
function allowedOrigin(request: Request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const url = new URL(request.url);
  return origin === url.origin || (['localhost', '127.0.0.1'].includes(url.hostname) && ['http://127.0.0.1:5173', 'http://localhost:5173'].includes(origin));
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!allowedOrigin(request)) return json({ error: 'Nguồn truy cập không hợp lệ.' }, 403);
    if (url.pathname === '/api/health') return json({ ok: true, service: 'BoardGameWithLu' });
    try {
      if(url.pathname==='/api/spy/words'){
        if(request.method!=='POST')return json({error:'Chỉ hỗ trợ POST.'},405);
        const {success}=await env.AI_LIMITER.limit({key:request.headers.get('CF-Connecting-IP')??'local'});
        if(!success)return json({error:'Đã tạo nhiều bộ từ liên tiếp. Hãy chờ một phút.'},429);
        const input=await body(request);
        try{return json({pairs:await generateProjectSpyWords(input,env)});}catch(error){return json({error:error instanceof SpyAIError?error.message:'Không tạo được bộ từ.'},error instanceof SpyAIError?error.status:502);}
      }
      if (url.pathname === '/api/bingo/generate') {
        if (request.method !== 'POST') return json({ error: 'Chỉ hỗ trợ POST.' }, 405);
        const { success } = await env.AI_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
        if (!success) return json({ error: 'Đã tạo nhiều bộ đề liên tiếp. Hãy chờ một phút.' }, 429);
        const input = await body(request);
        try { return json({ proposal: await generateProjectBingoProposal(input, env) }); }
        catch (error) { return json({ error: error instanceof BingoAIError ? error.message : 'Không tạo được bộ đề Bingo.' }, error instanceof BingoAIError ? error.status : 502); }
      }
      if (request.method === 'POST' && (url.pathname === '/api/rooms' || /\/(join|recover|ticket)$/.test(url.pathname))) {
        const { success } = await env.ENTRY_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
        if (!success) return json({ error: 'Bạn thao tác quá nhanh. Hãy thử lại sau một phút.' }, 429);
      }
      if (url.pathname === '/api/rooms' && request.method === 'POST') {
        const input = await body(request); const name = nickname(input.name);
        const selection = onlineSelection(input);
        const roomCode = code();
        return env.ROOMS.get(env.ROOMS.idFromName(roomCode)).fetch(new Request(`${url.origin}/internal/create`, {
          method: 'POST', body: JSON.stringify({ name, code: roomCode, ...selection, protocol: input.protocol }),
        }));
      }
      const match = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]{8})(?:\/(join|recover|ticket|ws|command))?$/);
      if (!match) return json({ error: 'Đường dẫn không tồn tại.' }, 404);
      return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Không thể xử lý yêu cầu.' }, 400);
    }
  },
} satisfies ExportedHandler<Env>;

export class GameRoom extends DurableObject<Env> {
  private data: Stored | undefined;
  private tickets = new Map<string, Ticket>();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.data = await ctx.storage.get<Stored>('room');
      this.tickets = new Map(await ctx.storage.get<[string, Ticket][]>('tickets') ?? []);
    });
  }
  private async persist(touch = false) {
    if (!this.data) return;
    if (touch) this.data.expiresAt = Date.now() + ROOM_TTL;
    await this.ctx.storage.put('room', this.data);
    await this.schedule();
  }
  private async evaluateBingoPendingGuess(pending: BingoPendingGuess, request: Request, playerId: string) {
    try {
      const { success } = await this.env.AI_LIMITER.limit({
        key: request.headers.get('CF-Connecting-IP') ?? playerId,
      });
      if (!success) throw new BingoAIError('Đã yêu cầu Gemini đánh giá nhiều lần. Hãy thử lại sau.', 429);
      if (!isOnline(this.data!.game) || !this.data!.game.bingo) {
        throw new BingoAIError('Ván Bingo không còn khả dụng để đánh giá.', 409);
      }
      pending.aiVerdict = await evaluateProjectBingoGuess(
        pending.answer,
        this.data!.game.bingo.keyword,
        this.data!.game.bingo.synonyms,
        this.env,
      );
      delete pending.aiError;
    } catch (error) {
      pending.aiError = error instanceof Error ? error.message : 'Gemini không thể đánh giá câu đoán.';
    } finally {
      pending.aiPending = false;
    }
  }
  private sockets() {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN);
  }
  private online() {
    const ids = new Set<string>();
    for (const ws of this.sockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.lastSeen + HEARTBEAT_TIMEOUT > Date.now() && this.data?.credentials[a.playerId]?.tokenHash === a.tokenHash) ids.add(a.playerId);
    }
    return ids;
  }
  private send(ws: WebSocket) {
    if (!this.data) return;
    const a = ws.deserializeAttachment() as Attachment;
    if (this.data.credentials[a.playerId]?.tokenHash !== a.tokenHash || !this.data.game.players.some(p => p.id === a.playerId)) {
      ws.close(4001, 'Phiên đã hết hiệu lực.'); return;
    }
    try { ws.send(JSON.stringify({ type: 'snapshot', room: viewFor(this.data.game, a.playerId, this.online()) })); }
    catch { /* A socket can close between enumeration and send. Heartbeat will detect it. */ }
  }
  private broadcast() { for (const ws of this.sockets()) this.send(ws); }
  private async schedule() {
    if (!this.data) return;
    let next = this.data.expiresAt;
    for (const ws of this.sockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      next = Math.min(next, a.lastSeen + HEARTBEAT_TIMEOUT);
    }
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, next));
  }
  private async checkHost() {
    if (!this.data) return;
    const host = this.data.game.players.find(p => p.host)!;
    if (!this.online().has(host.id)) {
      const updated = pauseGame(this.data.game, 'host-offline', Date.now());
      if (updated !== this.data.game) { this.data.game = updated; await this.persist(); }
    }
  }
  private async authenticate(request: Request) {
    const bearer = request.headers.get('Authorization');
    if (!bearer?.startsWith('Bearer ') || bearer.length !== 71) return null;
    const tokenHash = await hash(bearer.slice(7));
    const entry = Object.entries(this.data?.credentials ?? {}).find(([, c]) => c.tokenHash === tokenHash);
    if (!entry || !this.data?.game.players.some(p => p.id === entry[0])) return null;
    return { playerId: entry[0], tokenHash };
  }
  private async credentials(playerId: string) {
    const token = secret(); const recovery = secret();
    this.data!.credentials[playerId] = { tokenHash: await hash(token), recoveryHash: await hash(recovery) };
    return { code: this.data!.game.code, playerId, token, recovery, gameId: this.data!.game.gameId ?? 'werewolf', mode: 'multiplayer', protocol: isOnline(this.data!.game) ? 2 : 1 };
  }
  async fetch(request: Request): Promise<Response> {
    // Serialize mutations (including hashing/IO) so concurrent joins and actions cannot overwrite state.
    return this.ctx.blockConcurrencyWhile(async () => {
      try { return await this.handle(request); }
      catch (error) {
        return json(
          { error: error instanceof Error ? error.message : 'Không thể xử lý yêu cầu.' },
          error instanceof BingoAIError ? error.status : 400,
        );
      }
    });
  }
  private async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/internal/create' && request.method === 'POST') {
      if (this.data) return json({ error: 'Mã phòng trùng. Hãy tạo lại.' }, 409);
      const input = await body(request); const host = { id: crypto.randomUUID(), name: nickname(input.name), host: true, alive: true };
      this.data = { game: input.protocol === 2 || input.gameId === 'spy' ? newOnlineGame(String(input.code), host, input.gameId === 'bingo' ? 'bingo' : input.gameId === 'spy' ? 'spy' : 'werewolf') : newGame(String(input.code), host), credentials: {}, expiresAt: Date.now() + ROOM_TTL };
      const session = await this.credentials(host.id); await this.persist(); return json(session, 201);
    }
    if (!this.data || this.data.expiresAt <= Date.now()) return json({ error: 'Phòng không tồn tại hoặc đã hết hạn.' }, 404);
    const path = url.pathname.split('/').at(-1);
    if (path === 'join' && request.method === 'POST') {
      if (this.data.game.phase !== 'lobby') return json({ error: 'Ván đã bắt đầu. Nếu đã tham gia, hãy dùng phiên cũ hoặc mã khôi phục.' }, 409);
      if (this.data.game.players.length >= 21) return json({ error: 'Phòng đã đủ 20 người chơi.' }, 409);
      const input = await body(request); const name = nickname(input.name);
      if (this.data.game.players.some(p => p.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'))) return json({ error: 'Tên này đã có trong phòng. Hãy chọn tên khác hoặc khôi phục phiên cũ.' }, 409);
      const player = { id: crypto.randomUUID(), name, host: false, alive: true };
      if (isOnline(this.data.game)) {
        const scores = this.data.game.players.filter(p => !p.host).map(p => p.score ?? 0);
        Object.assign(player, { score: scores.length ? Math.min(...scores) : 0 });
      }
      this.data.game.players.push(player); this.data.game.version++;
      const session = await this.credentials(player.id); await this.persist(true); this.broadcast(); return json(session, 201);
    }
    if (path === 'recover' && request.method === 'POST') {
      const input = await body(request);
      if (typeof input.recovery !== 'string' || !/^[a-f0-9]{64}$/.test(input.recovery)) return json({ error: 'Mã khôi phục không hợp lệ.' }, 401);
      const recoveryHash = await hash(input.recovery);
      const playerId = Object.entries(this.data.credentials).find(([, c]) => c.recoveryHash === recoveryHash)?.[0];
      if (!playerId || !this.data.game.players.some(p => p.id === playerId)) return json({ error: 'Mã khôi phục không hợp lệ hoặc đã được sử dụng.' }, 401);
      const session = await this.credentials(playerId);
      for (const ws of this.sockets()) if ((ws.deserializeAttachment() as Attachment).playerId === playerId) ws.close(4001, 'Phiên đã được chuyển sang thiết bị khác.');
      await this.checkHost(); await this.persist(true); this.broadcast(); return json(session);
    }
    if (path === 'ws' && request.method === 'GET') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'Cần kết nối WebSocket.' }, 426);
      const value = url.searchParams.get('ticket') ?? ''; const ticket = this.tickets.get(value); this.tickets.delete(value);
      await this.ctx.storage.put('tickets', [...this.tickets]);
      if (!ticket || ticket.expiresAt <= Date.now() || this.data.credentials[ticket.playerId]?.tokenHash !== ticket.tokenHash) return json({ error: 'Vé kết nối đã hết hạn. Hãy kết nối lại.' }, 401);
      // Exactly one active connection per seat. An old close event must not evict the new connection.
      for (const ws of this.sockets()) if ((ws.deserializeAttachment() as Attachment).playerId === ticket.playerId) ws.close(4002, 'Đã mở phòng trên tab khác.');
      const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ playerId: ticket.playerId, tokenHash: ticket.tokenHash, lastSeen: Date.now() } satisfies Attachment);
      await this.schedule(); this.broadcast(); return new Response(null, { status: 101, webSocket: client });
    }
    const auth = await this.authenticate(request);
    if (!auth) return json({ error: 'Phiên không hợp lệ. Hãy khôi phục bằng mã riêng của bạn.' }, 401);
    if (path === 'ticket' && request.method === 'POST') {
      for (const [key, ticket] of this.tickets) if (ticket.expiresAt <= Date.now() || ticket.playerId === auth.playerId) this.tickets.delete(key);
      const ticket = secret(); this.tickets.set(ticket, { ...auth, lastSeen: Date.now(), expiresAt: Date.now() + 30_000 });
      await this.ctx.storage.put('tickets', [...this.tickets]);
      return json({ ticket });
    }
    if (path === 'command' && request.method === 'POST') {
      const preparingBingo = this.data.game.gameId === 'bingo' && this.data.game.phase === 'lobby';
      const input = await body(request, preparingBingo ? 64 * 1024 : undefined);
      await this.checkHost();
      if (!this.online().has(auth.playerId)) return json({ error: 'Hãy kết nối lại phòng trước khi thao tác.' }, 409);
      if (input.type === 'bingo-evaluate') {
        const game = this.data.game;
        if (!isOnline(game) || game.gameId !== 'bingo') return json({ error: 'Không có ván Bingo đang chạy.' }, 409);
        const actor = game.players.find(player => player.id === auth.playerId);
        if (!actor?.host) return json({ error: 'Chỉ quản trò được yêu cầu Gemini đánh giá.' }, 403);
        if (typeof input.id !== 'string' || !/^[\w-]{8,80}$/.test(input.id)) return json({ error: 'Mã thao tác không hợp lệ.' }, 400);
        if (input.phaseId !== game.phaseId) return json({ error: 'Lượt đã thay đổi. Hãy đồng bộ lại.' }, 409);
        const commandKey = `${auth.playerId}:${input.id}`;
        if (game.processed.includes(commandKey)) return json({ ok: true, room: viewFor(game, auth.playerId, this.online()) });
        if (game.paused || game.phase !== 'discussion' || game.bingo?.phase !== 'discussion') {
          return json({ error: 'Chỉ đánh giá câu BINGO trong lúc thảo luận.' }, 409);
        }
        const pending = game.bingo.pendingGuess;
        if (!pending) return json({ error: 'Không có câu BINGO nào đang chờ xác nhận.' }, 409);
        if (!pending.aiVerdict) {
          pending.aiPending = true;
          delete pending.aiError;
          game.version++;
          await this.persist(true);
          this.broadcast();
          await this.evaluateBingoPendingGuess(pending, request, auth.playerId);
        }
        game.version++;
        game.processed = [...game.processed, commandKey].slice(-500);
        await this.persist(true);
        this.broadcast();
        return json({ ok: true, room: viewFor(game, auth.playerId, this.online()) });
      }
      const before = this.data.game;
      this.data.game = applyCommand(before, auth.playerId, input, Date.now(), () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
      if (input.type === 'bingo-guess' && isOnline(this.data.game) && this.data.game.bingo?.pendingGuess) {
        const game = this.data.game;
        const pending = game.bingo!.pendingGuess!;
        pending.aiPending = true;
        await this.persist(true);
        this.broadcast();
        await this.evaluateBingoPendingGuess(pending, request, auth.playerId);
        game.version++;
      }
      // Remove revoked seats from persisted auth, not just the visible roster.
      for (const id of Object.keys(this.data.credentials)) if (!this.data.game.players.some(p => p.id === id)) delete this.data.credentials[id];
      await this.persist(true); this.broadcast();
      return json({ ok: true, room: viewFor(this.data.game, auth.playerId, this.online()) });
    }
    if (request.method === 'GET' && path === this.data.game.code) return json({ room: viewFor(this.data.game, auth.playerId, this.online()) });
    return json({ error: 'Đường dẫn không tồn tại.' }, 404);
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.data) { ws.close(4004, 'Phòng đã hết hạn.'); return; }
      const a = ws.deserializeAttachment() as Attachment;
      if (this.data.credentials[a.playerId]?.tokenHash !== a.tokenHash) { ws.close(4001, 'Phiên hết hiệu lực.'); return; }
      if (message !== 'ping') { ws.close(1008, 'Thông điệp không được hỗ trợ.'); return; }
      a.lastSeen = Date.now(); ws.serializeAttachment(a); ws.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
      await this.schedule();
    });
  }
  async webSocketClose(ws: WebSocket, code: number) {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CLOSING) ws.close(code === 1006 || code === 1005 ? 1000 : code);
    await this.ctx.blockConcurrencyWhile(async () => { await this.checkHost(); this.broadcast(); await this.schedule(); });
  }
  async webSocketError(ws: WebSocket) { await this.webSocketClose(ws, 1011); }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!this.data) return;
      if (this.data.expiresAt <= Date.now()) {
        for (const ws of this.sockets()) ws.close(4004, 'Phòng đã hết hạn.');
        this.data = undefined; this.tickets.clear(); await this.ctx.storage.deleteAll(); return;
      }
      for (const ws of this.sockets()) if ((ws.deserializeAttachment() as Attachment).lastSeen + HEARTBEAT_TIMEOUT <= Date.now()) ws.close(4000, 'Kết nối hết thời gian chờ.');
      await this.checkHost(); this.broadcast(); await this.schedule();
    });
  }
}
