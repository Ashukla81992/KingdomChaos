import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import type { GameState, MatchPace } from '../engine';
import type { ChatMessage, VoiceSignal } from './protocol';
import { SCHEMA_SQL } from './schema';

export type { ChatMessage };

export type RoomStatus = 'lobby' | 'playing' | 'finished' | 'ended';

export interface Account {
  id: string;
  username: string;
  passHash: string;
  createdAt: number;
}

export interface Seat {
  /** Engine player id (p1, p2, … or AI ids). */
  playerId: string;
  accountId: string | null;
  username: string;
  isAI: boolean;
  ready: boolean;
}

export interface RoomRecord {
  code: string;
  hostAccount: string;
  status: RoomStatus;
  state: GameState | null;
  version: number;
  seats: Seat[];
  seatCount: number;
  pace: MatchPace;
  /** The Dragon's Wrath switch (rooms saved before it existed have none and count as on). */
  wrath?: boolean;
  activityAt: number;
  endedAt: number | null;
  expiresAt: number;
  createdAt: number;
  /** When each seated player last polled (playerId to ms). Kept apart from `version`: it changes without a move. */
  seen?: Record<string, number>;
}

export interface NewChatMessage {
  accountId: string;
  playerId: string;
  username: string;
  text: string;
  at: number;
}

export interface NewVoiceSignal {
  from: string;
  to: string;
  kind: VoiceSignal['kind'];
  data: unknown;
  at: number;
}

export interface PlayerReport {
  roomCode: string;
  reporterAccount: string;
  reportedAccount: string;
  reportedName: string;
  reason: string;
  at: number;
}

/** Voice connection messages that nobody picked up within this long are dropped. */
export const SIGNAL_TTL_MS = 60_000;

/** How many messages a fetch returns at most (the newest ones when starting from scratch). */
export const CHAT_PAGE = 50;

export interface StoredActionResult {
  status: number;
  body: unknown;
}

export interface Store {
  createAccount(username: string, passHash: string): Promise<Account>;
  findAccountByUsername(username: string): Promise<Account | null>;
  findAccountById(id: string): Promise<Account | null>;
  /** Find the account linked to this Google user, or create one with a free username based on `preferredName`. */
  findOrCreateGoogleAccount(googleSub: string, preferredName: string): Promise<Account>;

  createRoom(room: RoomRecord): Promise<RoomRecord>;
  getRoom(code: string): Promise<RoomRecord | null>;
  /** Atomic compare-and-set on version. Returns updated room or null if version mismatched / missing. */
  updateRoom(code: string, expectedVersion: number, patch: Partial<RoomRecord>): Promise<RoomRecord | null>;
  /** Unconditional save (lobby mutations, expiry stamps after end, etc.). */
  saveRoom(room: RoomRecord): Promise<RoomRecord>;
  /** Push expiry forward (never backward) without touching game state. Used as a presence heartbeat. */
  touchRoom(code: string, expiresAt: number): Promise<void>;
  /** Note that a player is here (their latest poll), without touching the version. */
  markSeen(code: string, playerId: string, at: number): Promise<void>;
  deleteRoom(code: string): Promise<void>;
  deleteExpired(now: number): Promise<number>;

  getAction(roomCode: string, clientActionId: string): Promise<StoredActionResult | null>;
  saveAction(roomCode: string, clientActionId: string, accountId: string, result: StoredActionResult): Promise<void>;

  addChat(roomCode: string, msg: NewChatMessage): Promise<ChatMessage>;
  /** Messages with id > afterId, oldest first, at most CHAT_PAGE. afterId 0 returns the newest CHAT_PAGE. */
  listChat(roomCode: string, afterId: number): Promise<ChatMessage[]>;
  /** How many messages this account sent in the room since `since` (for rate limiting). */
  countRecentChat(roomCode: string, accountId: string, since: number): Promise<number>;
  /** Forget every chat line and voice signal of a room (the match is over: chat lasts one session). */
  clearSession(roomCode: string): Promise<void>;

  /** Queue a voice connection message for one player. */
  addSignal(roomCode: string, signal: NewVoiceSignal): Promise<void>;
  /** Hand over (and delete) the fresh voice messages waiting for a player. */
  takeSignals(roomCode: string, to: string, now: number): Promise<VoiceSignal[]>;

  addReport(report: PlayerReport): Promise<void>;

  /** Add one to a day's counter. Only totals are kept: no account, room or device. */
  bump(name: string, day: string): Promise<void>;
  /** Add to a counter that starts again `windowMs` after its first hit, and return the new total. */
  hit(key: string, windowMs: number, now: number): Promise<number>;
  clearHits(key: string): Promise<void>;
  /** Every counter from `sinceDay` (YYYY-MM-DD) on. */
  counts(sinceDay: string): Promise<DailyCount[]>;
}

export interface DailyCount {
  day: string;
  name: string;
  count: number;
}

const TWO_H = 2 * 60 * 60 * 1000;

/** How long an open (lobby or playing) room survives once every seated player has stopped polling. */
export const ROOM_IDLE_TTL_MS = TWO_H;

export function defaultExpiresAt(now = Date.now()) {
  return now + ROOM_IDLE_TTL_MS;
}

export function resultExpiresAt(endedAt: number) {
  return endedAt + 24 * 60 * 60 * 1000;
}

// ---------------------------------------------------------------- memory

/** Google-only accounts have no password; this marker never verifies (see verifyPassword). */
export const GOOGLE_ONLY_PASS_HASH = 'google$';

/** Guests have no password either: their browser's session cookie is the only way in. */
export const GUEST_PASS_HASH = 'guest$';

/** Usernames to try for a new Google account: the name itself, then with a short number. */
export function googleUsernameCandidates(preferredName: string): string[] {
  let base = preferredName.normalize('NFKD').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 20);
  if (base.length < 3) base = `player${base}`.slice(0, 20);
  const out = [base];
  for (let i = 0; i < 20; i++) out.push(`${base}${Math.floor(1000 + Math.random() * 9000)}`);
  return out;
}

export class MemoryStore implements Store {
  private googleLinks = new Map<string, string>();
  accounts = new Map<string, Account>();
  accountsByName = new Map<string, string>();
  rooms = new Map<string, RoomRecord>();
  actions = new Map<string, { accountId: string; result: StoredActionResult }>();
  chat = new Map<string, Array<ChatMessage & { accountId: string }>>();
  private chatSeq = 0;
  signals = new Map<string, Array<VoiceSignal & { to: string }>>();
  private signalSeq = 0;
  reports: PlayerReport[] = [];
  daily = new Map<string, DailyCount>();
  private hits = new Map<string, { count: number; resetAt: number }>();

  async createAccount(username: string, passHash: string): Promise<Account> {
    const key = username.toLowerCase();
    if (this.accountsByName.has(key)) throw Object.assign(new Error('That username is taken.'), { code: 'USERNAME_TAKEN' });
    const account: Account = { id: `a_${randomUUID().slice(0, 12)}`, username, passHash, createdAt: Date.now() };
    this.accounts.set(account.id, account);
    this.accountsByName.set(key, account.id);
    return account;
  }

  async findAccountByUsername(username: string) {
    const id = this.accountsByName.get(username.toLowerCase());
    return id ? (this.accounts.get(id) ?? null) : null;
  }

  async findOrCreateGoogleAccount(googleSub: string, preferredName: string): Promise<Account> {
    const linked = this.googleLinks.get(googleSub);
    if (linked) return { ...this.accounts.get(linked)! };
    for (const username of googleUsernameCandidates(preferredName)) {
      if (await this.findAccountByUsername(username)) continue;
      const account = await this.createAccount(username, GOOGLE_ONLY_PASS_HASH);
      this.googleLinks.set(googleSub, account.id);
      return account;
    }
    throw new Error('Could not find a free username for this Google account.');
  }

  async findAccountById(id: string) {
    return this.accounts.get(id) ?? null;
  }

  async createRoom(room: RoomRecord) {
    if (this.rooms.has(room.code)) throw new Error('Room code collision.');
    const copy = cloneRoom(room);
    this.rooms.set(room.code, copy);
    return cloneRoom(copy);
  }

  async getRoom(code: string) {
    const r = this.rooms.get(code.toUpperCase());
    return r ? cloneRoom(r) : null;
  }

  async updateRoom(code: string, expectedVersion: number, patch: Partial<RoomRecord>) {
    const cur = this.rooms.get(code.toUpperCase());
    if (!cur || cur.version !== expectedVersion) return null;
    Object.assign(cur, patch);
    return cloneRoom(cur);
  }

  async saveRoom(room: RoomRecord) {
    const copy = cloneRoom(room);
    this.rooms.set(room.code, copy);
    return cloneRoom(copy);
  }

  async touchRoom(code: string, expiresAt: number) {
    const cur = this.rooms.get(code.toUpperCase());
    if (cur && cur.expiresAt < expiresAt) cur.expiresAt = expiresAt;
  }

  async markSeen(code: string, playerId: string, at: number) {
    const cur = this.rooms.get(code.toUpperCase());
    if (cur) cur.seen = { ...cur.seen, [playerId]: at };
  }

  async deleteRoom(code: string) {
    const c = code.toUpperCase();
    this.rooms.delete(c);
    this.chat.delete(c);
    this.signals.delete(c);
    for (const key of [...this.actions.keys()]) if (key.startsWith(`${c}:`)) this.actions.delete(key);
  }

  async deleteExpired(now: number) {
    let n = 0;
    for (const [code, room] of [...this.rooms.entries()]) {
      if (room.expiresAt <= now) {
        await this.deleteRoom(code);
        n++;
      }
    }
    return n;
  }

  async getAction(roomCode: string, clientActionId: string) {
    return this.actions.get(`${roomCode.toUpperCase()}:${clientActionId}`)?.result ?? null;
  }

  async saveAction(roomCode: string, clientActionId: string, accountId: string, result: StoredActionResult) {
    this.actions.set(`${roomCode.toUpperCase()}:${clientActionId}`, { accountId, result });
  }

  async addChat(roomCode: string, msg: NewChatMessage): Promise<ChatMessage> {
    const c = roomCode.toUpperCase();
    const list = this.chat.get(c) ?? [];
    const row = { id: ++this.chatSeq, ...msg };
    list.push(row);
    if (list.length > 500) list.splice(0, list.length - 500);
    this.chat.set(c, list);
    return publicChat(row);
  }

  async listChat(roomCode: string, afterId: number): Promise<ChatMessage[]> {
    const list = this.chat.get(roomCode.toUpperCase()) ?? [];
    const rows = afterId > 0 ? list.filter((m) => m.id > afterId).slice(0, CHAT_PAGE) : list.slice(-CHAT_PAGE);
    return rows.map(publicChat);
  }

  async countRecentChat(roomCode: string, accountId: string, since: number) {
    return (this.chat.get(roomCode.toUpperCase()) ?? []).filter((m) => m.accountId === accountId && m.at >= since).length;
  }

  async clearSession(roomCode: string) {
    this.chat.delete(roomCode.toUpperCase());
    this.signals.delete(roomCode.toUpperCase());
  }

  async addSignal(roomCode: string, signal: NewVoiceSignal) {
    const c = roomCode.toUpperCase();
    const list = this.signals.get(c) ?? [];
    list.push({ id: ++this.signalSeq, ...signal });
    this.signals.set(c, list);
  }

  async takeSignals(roomCode: string, to: string, now: number): Promise<VoiceSignal[]> {
    const c = roomCode.toUpperCase();
    const list = this.signals.get(c) ?? [];
    const fresh = list.filter((s) => now - s.at < SIGNAL_TTL_MS);
    const mine = fresh.filter((s) => s.to === to);
    this.signals.set(
      c,
      fresh.filter((s) => s.to !== to),
    );
    return mine.map(({ id, from, kind, data, at }) => ({ id, from, kind, data, at }));
  }

  async addReport(report: PlayerReport) {
    this.reports.push({ ...report });
  }

  async bump(name: string, day: string) {
    const row = this.daily.get(`${day}:${name}`) ?? { day, name, count: 0 };
    row.count++;
    this.daily.set(`${day}:${name}`, row);
  }

  async hit(key: string, windowMs: number, now: number) {
    for (const [k, h] of this.hits) if (h.resetAt <= now) this.hits.delete(k);
    const h = this.hits.get(key) ?? { count: 0, resetAt: now + windowMs };
    h.count++;
    this.hits.set(key, h);
    return h.count;
  }

  async clearHits(key: string) {
    this.hits.delete(key);
  }

  async counts(sinceDay: string) {
    return [...this.daily.values()].filter((r) => r.day >= sinceDay).map((r) => ({ ...r }));
  }
}

function publicChat(m: ChatMessage): ChatMessage {
  return { id: m.id, playerId: m.playerId, username: m.username, text: m.text, at: m.at };
}

function cloneRoom(r: RoomRecord): RoomRecord {
  return {
    ...r,
    seats: r.seats.map((s) => ({ ...s })),
    state: r.state ? (structuredClone(r.state) as GameState) : null,
  };
}

// ---------------------------------------------------------------- postgres

export class PostgresStore implements Store {
  private sql: postgres.Sql;

  constructor(databaseUrl: string) {
    // prepare: false keeps queries working through Neon's / pgbouncer's transaction pooler.
    this.sql = postgres(databaseUrl, { max: 5, idle_timeout: 20, prepare: false });
  }

  private schemaReady: Promise<void> | null = null;

  /** Create the kc_ tables on first use (idempotent), so a fresh database never 500s on "relation does not exist". */
  private ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = this.sql
        .unsafe(SCHEMA_SQL)
        .simple()
        .then(() => undefined)
        .catch((err) => {
          this.schemaReady = null; // retry on the next request
          throw err;
        });
    }
    return this.schemaReady;
  }

  async createAccount(username: string, passHash: string): Promise<Account> {
    await this.ensureSchema();
    // The unique index is case-sensitive, but sign-in is not: "bob" must not be able to shadow "Bob".
    if (await this.findAccountByUsername(username)) throw Object.assign(new Error('That username is taken.'), { code: 'USERNAME_TAKEN' });
    const id = `a_${randomUUID().slice(0, 12)}`;
    try {
      const [row] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
        INSERT INTO kc_accounts (id, username, pass_hash)
        VALUES (${id}, ${username}, ${passHash})
        RETURNING id, username, pass_hash, created_at
      `;
      return { id: row.id, username: row.username, passHash: row.pass_hash, createdAt: row.created_at.getTime() };
    } catch (err) {
      const e = err as { code?: string };
      if (e.code === '23505') throw Object.assign(new Error('That username is taken.'), { code: 'USERNAME_TAKEN' });
      throw err;
    }
  }

  async findAccountByUsername(username: string) {
    await this.ensureSchema();
    const [row] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
      SELECT id, username, pass_hash, created_at FROM kc_accounts WHERE lower(username) = lower(${username}) LIMIT 1
    `;
    return row ? { id: row.id, username: row.username, passHash: row.pass_hash, createdAt: row.created_at.getTime() } : null;
  }

  async findOrCreateGoogleAccount(googleSub: string, preferredName: string): Promise<Account> {
    await this.ensureSchema();
    const [linked] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
      SELECT id, username, pass_hash, created_at FROM kc_accounts WHERE google_sub = ${googleSub} LIMIT 1
    `;
    if (linked) return { id: linked.id, username: linked.username, passHash: linked.pass_hash, createdAt: linked.created_at.getTime() };
    for (const username of googleUsernameCandidates(preferredName)) {
      const id = `a_${randomUUID().slice(0, 12)}`;
      const [row] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
        INSERT INTO kc_accounts (id, username, pass_hash, google_sub)
        VALUES (${id}, ${username}, ${GOOGLE_ONLY_PASS_HASH}, ${googleSub})
        ON CONFLICT DO NOTHING
        RETURNING id, username, pass_hash, created_at
      `;
      if (row) return { id: row.id, username: row.username, passHash: row.pass_hash, createdAt: row.created_at.getTime() };
      // Either the username was taken or a parallel request just linked this Google user: check again.
      const [again] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
        SELECT id, username, pass_hash, created_at FROM kc_accounts WHERE google_sub = ${googleSub} LIMIT 1
      `;
      if (again) return { id: again.id, username: again.username, passHash: again.pass_hash, createdAt: again.created_at.getTime() };
    }
    throw new Error('Could not find a free username for this Google account.');
  }

  async findAccountById(id: string) {
    await this.ensureSchema();
    const [row] = await this.sql<{ id: string; username: string; pass_hash: string; created_at: Date }[]>`
      SELECT id, username, pass_hash, created_at FROM kc_accounts WHERE id = ${id} LIMIT 1
    `;
    return row ? { id: row.id, username: row.username, passHash: row.pass_hash, createdAt: row.created_at.getTime() } : null;
  }

  async createRoom(room: RoomRecord) {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO kc_rooms (code, host_account, status, state, version, seats, activity_at, ended_at, expires_at, created_at)
      VALUES (
        ${room.code},
        ${room.hostAccount},
        ${room.status},
        ${room.state ? this.sql.json(room.state as never) : null},
        ${room.version},
        ${this.sql.json({ seats: room.seats, seatCount: room.seatCount, pace: room.pace, wrath: room.wrath } as never)},
        ${new Date(room.activityAt)},
        ${room.endedAt ? new Date(room.endedAt) : null},
        ${new Date(room.expiresAt)},
        ${new Date(room.createdAt)}
      )
    `;
    return room;
  }

  async getRoom(code: string) {
    await this.ensureSchema();
    const [row] = await this.sql<PgRoom[]>`SELECT * FROM kc_rooms WHERE code = ${code.toUpperCase()} LIMIT 1`;
    return row ? fromPg(row) : null;
  }

  async updateRoom(code: string, expectedVersion: number, patch: Partial<RoomRecord>) {
    await this.ensureSchema();
    const cur = await this.getRoom(code);
    if (!cur || cur.version !== expectedVersion) return null;
    const next = { ...cur, ...patch, seats: patch.seats ?? cur.seats };
    const [row] = await this.sql<PgRoom[]>`
      UPDATE kc_rooms SET
        host_account = ${next.hostAccount},
        status = ${next.status},
        state = ${next.state ? this.sql.json(next.state as never) : null},
        version = ${next.version},
        seats = ${this.sql.json({ seats: next.seats, seatCount: next.seatCount, pace: next.pace, wrath: next.wrath } as never)},
        activity_at = ${new Date(next.activityAt)},
        ended_at = ${next.endedAt ? new Date(next.endedAt) : null},
        expires_at = ${new Date(next.expiresAt)}
      WHERE code = ${code.toUpperCase()} AND version = ${expectedVersion}
      RETURNING *
    `;
    return row ? fromPg(row) : null;
  }

  async saveRoom(room: RoomRecord) {
    await this.ensureSchema();
    await this.sql`
      UPDATE kc_rooms SET
        host_account = ${room.hostAccount},
        status = ${room.status},
        state = ${room.state ? this.sql.json(room.state as never) : null},
        version = ${room.version},
        seats = ${this.sql.json({ seats: room.seats, seatCount: room.seatCount, pace: room.pace, wrath: room.wrath } as never)},
        activity_at = ${new Date(room.activityAt)},
        ended_at = ${room.endedAt ? new Date(room.endedAt) : null},
        expires_at = ${new Date(room.expiresAt)}
      WHERE code = ${room.code}
    `;
    return room;
  }

  async touchRoom(code: string, expiresAt: number) {
    await this.ensureSchema();
    await this.sql`
      UPDATE kc_rooms SET expires_at = ${new Date(expiresAt)}
      WHERE code = ${code.toUpperCase()} AND expires_at < ${new Date(expiresAt)}
    `;
  }

  async markSeen(code: string, playerId: string, at: number) {
    await this.ensureSchema();
    await this.sql`
      UPDATE kc_rooms SET seen = seen || jsonb_build_object(${playerId}::text, ${at}::bigint) WHERE code = ${code.toUpperCase()}
    `;
  }

  async bump(name: string, day: string) {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO kc_daily (day, name, count) VALUES (${day}, ${name}, 1)
      ON CONFLICT (day, name) DO UPDATE SET count = kc_daily.count + 1
    `;
  }

  async hit(key: string, windowMs: number, now: number) {
    await this.ensureSchema();
    const at = new Date(now);
    const resetAt = new Date(now + windowMs);
    const [row] = await this.sql<{ count: number }[]>`
      INSERT INTO kc_limits (key, count, reset_at) VALUES (${key}, 1, ${resetAt})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN kc_limits.reset_at <= ${at} THEN 1 ELSE kc_limits.count + 1 END,
        reset_at = CASE WHEN kc_limits.reset_at <= ${at} THEN ${resetAt} ELSE kc_limits.reset_at END
      RETURNING count
    `;
    // A new counter is a good moment to drop the ones that have run out.
    if (row.count === 1) await this.sql`DELETE FROM kc_limits WHERE reset_at <= ${at}`;
    return row.count;
  }

  async clearHits(key: string) {
    await this.ensureSchema();
    await this.sql`DELETE FROM kc_limits WHERE key = ${key}`;
  }

  async counts(sinceDay: string) {
    await this.ensureSchema();
    return [...(await this.sql<DailyCount[]>`SELECT day, name, count FROM kc_daily WHERE day >= ${sinceDay} ORDER BY day DESC, name`)];
  }

  async deleteRoom(code: string) {
    await this.ensureSchema();
    await this.sql`DELETE FROM kc_rooms WHERE code = ${code.toUpperCase()}`;
  }

  async deleteExpired(now: number) {
    await this.ensureSchema();
    const rows = await this.sql<{ code: string }[]>`
      DELETE FROM kc_rooms WHERE expires_at <= ${new Date(now)} RETURNING code
    `;
    return rows.length;
  }

  async getAction(roomCode: string, clientActionId: string) {
    await this.ensureSchema();
    const [row] = await this.sql<{ result: StoredActionResult }[]>`
      SELECT result FROM kc_actions WHERE room_code = ${roomCode.toUpperCase()} AND client_action_id = ${clientActionId} LIMIT 1
    `;
    return row?.result ?? null;
  }

  async saveAction(roomCode: string, clientActionId: string, accountId: string, result: StoredActionResult) {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO kc_actions (room_code, client_action_id, account_id, result)
      VALUES (${roomCode.toUpperCase()}, ${clientActionId}, ${accountId}, ${this.sql.json(result as never)})
      ON CONFLICT (room_code, client_action_id) DO NOTHING
    `;
  }

  async addChat(roomCode: string, msg: NewChatMessage): Promise<ChatMessage> {
    await this.ensureSchema();
    const [row] = await this.sql<PgChat[]>`
      INSERT INTO kc_chat (room_code, account_id, player_id, username, body, created_at)
      VALUES (${roomCode.toUpperCase()}, ${msg.accountId}, ${msg.playerId}, ${msg.username}, ${msg.text}, ${new Date(msg.at)})
      RETURNING id, player_id, username, body, created_at
    `;
    return fromPgChat(row);
  }

  async listChat(roomCode: string, afterId: number): Promise<ChatMessage[]> {
    await this.ensureSchema();
    const code = roomCode.toUpperCase();
    const rows =
      afterId > 0
        ? await this.sql<PgChat[]>`
            SELECT id, player_id, username, body, created_at FROM kc_chat
            WHERE room_code = ${code} AND id > ${afterId} ORDER BY id ASC LIMIT ${CHAT_PAGE}
          `
        : (
            await this.sql<PgChat[]>`
              SELECT id, player_id, username, body, created_at FROM kc_chat
              WHERE room_code = ${code} ORDER BY id DESC LIMIT ${CHAT_PAGE}
            `
          ).reverse();
    return rows.map(fromPgChat);
  }

  async countRecentChat(roomCode: string, accountId: string, since: number) {
    await this.ensureSchema();
    const [row] = await this.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM kc_chat
      WHERE room_code = ${roomCode.toUpperCase()} AND account_id = ${accountId} AND created_at >= ${new Date(since)}
    `;
    return row?.n ?? 0;
  }

  async clearSession(roomCode: string) {
    await this.ensureSchema();
    const code = roomCode.toUpperCase();
    await this.sql`DELETE FROM kc_chat WHERE room_code = ${code}`;
    await this.sql`DELETE FROM kc_signals WHERE room_code = ${code}`;
  }

  async addSignal(roomCode: string, signal: NewVoiceSignal) {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO kc_signals (room_code, from_player, to_player, kind, payload, created_at)
      VALUES (${roomCode.toUpperCase()}, ${signal.from}, ${signal.to}, ${signal.kind}, ${this.sql.json((signal.data ?? null) as never)}, ${new Date(signal.at)})
    `;
  }

  async takeSignals(roomCode: string, to: string, now: number): Promise<VoiceSignal[]> {
    await this.ensureSchema();
    const code = roomCode.toUpperCase();
    const rows = await this.sql<{ id: string | number; from_player: string; kind: VoiceSignal['kind']; payload: unknown; created_at: Date }[]>`
      DELETE FROM kc_signals WHERE room_code = ${code} AND to_player = ${to}
      RETURNING id, from_player, kind, payload, created_at
    `;
    // Stale ones (nobody polled in time) are simply dropped.
    await this.sql`DELETE FROM kc_signals WHERE room_code = ${code} AND created_at < ${new Date(now - SIGNAL_TTL_MS)}`;
    return rows
      .filter((r) => now - r.created_at.getTime() < SIGNAL_TTL_MS)
      .map((r) => ({ id: Number(r.id), from: r.from_player, kind: r.kind, data: r.payload, at: r.created_at.getTime() }))
      .sort((a, b) => a.id - b.id);
  }

  async addReport(report: PlayerReport) {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO kc_reports (room_code, reporter_account, reported_account, reported_name, reason, created_at)
      VALUES (${report.roomCode}, ${report.reporterAccount}, ${report.reportedAccount}, ${report.reportedName}, ${report.reason}, ${new Date(report.at)})
    `;
  }
}

interface PgChat {
  id: string | number;
  player_id: string;
  username: string;
  body: string;
  created_at: Date;
}

function fromPgChat(row: PgChat): ChatMessage {
  return { id: Number(row.id), playerId: row.player_id, username: row.username, text: row.body, at: row.created_at.getTime() };
}

interface PgRoom {
  code: string;
  host_account: string;
  status: RoomStatus;
  state: GameState | null;
  version: number;
  seats: { seats: Seat[]; seatCount: number; pace: MatchPace; wrath?: boolean };
  activity_at: Date;
  ended_at: Date | null;
  expires_at: Date;
  created_at: Date;
  seen: Record<string, number> | null;
}

function fromPg(row: PgRoom): RoomRecord {
  const meta = row.seats ?? { seats: [], seatCount: 2, pace: 'untimed' as MatchPace };
  return {
    code: row.code,
    hostAccount: row.host_account,
    status: row.status,
    state: row.state,
    version: row.version,
    seats: meta.seats ?? [],
    seatCount: meta.seatCount ?? (meta.seats?.length || 2),
    pace: meta.pace ?? 'untimed',
    wrath: meta.wrath,
    activityAt: row.activity_at.getTime(),
    endedAt: row.ended_at ? row.ended_at.getTime() : null,
    expiresAt: row.expires_at.getTime(),
    createdAt: row.created_at.getTime(),
    seen: row.seen ?? {},
  };
}

// ---------------------------------------------------------------- singleton

let shared: Store | null = null;

/** In-memory when DATABASE_URL is unset; Postgres otherwise. Tests may call `setStore`. */
export function getStore(): Store {
  if (shared) return shared;
  const url = process.env.DATABASE_URL;
  if (!url && process.env.VERCEL) {
    // Each serverless instance would get its own memory, so rooms would vanish between requests.
    console.error('[kingdom-chaos] DATABASE_URL is not set on Vercel: online rooms will not survive between requests.');
  }
  shared = url ? new PostgresStore(url) : new MemoryStore();
  return shared;
}

export function setStore(store: Store | null) {
  shared = store;
}
