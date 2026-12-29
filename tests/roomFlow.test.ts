import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as guestPost } from '@/app/api/auth/guest/route';
import { GET as statsGet } from '@/app/api/stats/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { hashPassword, verifyPassword } from '@/server/auth';
import { AWAY_AFTER_MS, applyRoomAction, createRoom, endRoom, getRoomForAccount, joinRoom, leaveRoom, resetSweepThrottle, startRoom } from '@/server/rooms';
import { getStore, GUEST_PASS_HASH, MemoryStore, PostgresStore, setStore, type Store } from '@/server/store';

const url = process.env.TEST_DATABASE_URL;
const stores: [string, () => Store][] = [['memory', () => new MemoryStore()]];
if (url) stores.push(['postgres', () => new PostgresStore(url)]);

describe.each(stores)('room flow (%s)', (_name, make) => {
  let store: Store;
  const tag = Math.random().toString(36).slice(2, 8);
  let n = 0;
  const person = () => store.createAccount(`t${tag}${n++}`, 'x');
  beforeEach(() => {
    store = make();
    setStore(store);
    resetSweepThrottle();
  });
  afterEach(() => setStore(null));

  async function roomOf(size: number, seats = size) {
    const people = [];
    for (let i = 0; i < size; i++) people.push(await person());
    const room = await createRoom({ accountId: people[0].id, username: people[0].username, seatCount: seats });
    for (const p of people.slice(1)) await joinRoom({ code: room.code, accountId: p.id, username: p.username });
    return { code: room.code, people };
  }
  const look = async (code: string, id: string, now?: number) => {
    const r = await getRoomForAccount(code, id, now);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  it('keeps every friend who joins at the same moment, each with their own seat', async () => {
    for (let round = 0; round < 5; round++) {
      const { code, people } = await roomOf(1, 4);
      const friends = [await person(), await person(), await person(), await person()];
      const got = await Promise.all(friends.map((p) => joinRoom({ code, accountId: p.id, username: p.username })));
      expect(got.filter((r) => r.ok)).toHaveLength(3);
      const seats = (await look(code, people[0].id)).lobby.seats;
      expect(new Set(seats.map((s) => s.playerId)).size).toBe(4);
      friends.forEach((p, i) => expect(seats.some((s) => s.accountId === p.id)).toBe(got[i].ok));
    }
  });

  it("Dragon's Wrath online: secret choices sent at the same moment all count, then everyone sees the reveal", async () => {
    const { code, people } = await roomOf(3);
    const started = await startRoom({ code, accountId: people[0].id });
    expect(started.ok && started.room.state!.config.wrathEveryRounds).toBe(3);
    const room = (await store.getRoom(code))!;
    const s = room.state!;
    [0, 1, 2].forEach((i) => {
      s.characters[`${s.players[i].id}-knight`].node = ['c2', 'c12', 'c22'][i];
      s.characters[`${s.players[i].id}-king`].node = ['c4', 'c14', 'c24'][i];
    });
    const now = Date.now();
    s.wrath = { round: 3, deadline: now + 17_000, choices: {} };
    s.turn.deadline = null;
    s.version = room.version + 1;
    await store.updateRoom(code, room.version, { state: s, version: s.version });

    const target = `${s.players[0].id}-knight`;
    await Promise.all(
      people.map(async (p) => {
        for (let attempt = 0; attempt < 6; attempt++) {
          const { view } = await look(code, p.id, now);
          const me = view!.viewerId!;
          const mark = target.startsWith(me) ? `${s.players[1].id}-king` : target;
          const r = await applyRoomAction({ code, accountId: p.id, action: { type: 'wrath', mark, hide: `${me}-king` }, version: view!.version, clientActionId: `${p.id}-${attempt}`, now });
          if (r.status === 200) return;
          expect(r.status).toBe(409);
        }
        throw new Error('choice never arrived');
      }),
    );
    for (const p of people) {
      const { view } = await look(code, p.id, now);
      expect(view!.wrath).toBeNull();
      expect(view!.wrathResult).toMatchObject({ outcome: 'burned', targetId: target, marks: 2 });
    }
  });

  it("the room's Dragon's Wrath switch is kept, and the host can change it at the start", async () => {
    const host = await person();
    const friend = await person();
    const make = async (wrath?: boolean) => {
      const room = await createRoom({ accountId: host.id, username: host.username, seatCount: 2, wrath });
      await joinRoom({ code: room.code, accountId: friend.id, username: friend.username });
      return room.code;
    };
    const off = await make(false);
    expect((await look(off, friend.id)).lobby.wrath).toBe(false);
    const a = await startRoom({ code: off, accountId: host.id });
    expect(a.ok && a.room.state!.config.wrathEveryRounds).toBe(0);
    const b = await startRoom({ code: await make(false), accountId: host.id, wrath: true });
    expect(b.ok && b.room.state!.config.wrathEveryRounds).toBe(3);
    expect((await look(await make(), friend.id)).lobby.wrath).toBe(true);
  });

  it('never loses a player, or the match, when a join and the start collide', async () => {
    for (let round = 0; round < 5; round++) {
      const { code, people } = await roomOf(2, 3);
      const late = await person();
      const [started, joined] = await Promise.all([startRoom({ code, accountId: people[0].id }), joinRoom({ code, accountId: late.id, username: late.username })]);
      expect(started.ok).toBe(true);
      const { lobby, view } = await look(code, people[0].id);
      expect(lobby.status).toBe('playing');
      expect(view!.players).toHaveLength(joined.ok ? 3 : 2);
      expect(lobby.seats).toHaveLength(joined.ok ? 3 : 2);
    }
  });

  it('frees the seat on leaving the lobby, and passes the host role on', async () => {
    const { code, people } = await roomOf(3);
    await leaveRoom({ code, accountId: people[0].id });
    const lobby = (await look(code, people[1].id)).lobby;
    expect(lobby.seats).toHaveLength(2);
    expect(lobby.isHost).toBe(true);
    const next = await person();
    expect((await joinRoom({ code, accountId: next.id, username: next.username })).ok).toBe(true);
    expect((await look(code, next.id)).lobby.youPlayerId).toBe('p1');
  });

  it('lets only the host remove a player, and only in the lobby', async () => {
    const { code, people } = await roomOf(3);
    expect(await leaveRoom({ code, accountId: people[1].id, playerId: 'p3' })).toMatchObject({ ok: false, status: 403 });
    expect((await leaveRoom({ code, accountId: people[0].id, playerId: 'p3' })).ok).toBe(true);
    await startRoom({ code, accountId: people[0].id });
    expect(await leaveRoom({ code, accountId: people[0].id, playerId: 'p2' })).toMatchObject({ ok: false, status: 409 });
  });

  it('closes a room when the last person leaves the lobby', async () => {
    const { code, people } = await roomOf(1, 2);
    await leaveRoom({ code, accountId: people[0].id });
    expect(await store.getRoom(code)).toBeNull();
  });

  it('plays on when the host leaves a match, and the new host can end it', async () => {
    const { code, people } = await roomOf(3);
    await startRoom({ code, accountId: people[0].id });
    expect((await leaveRoom({ code, accountId: people[0].id })).ok).toBe(true);
    expect((await leaveRoom({ code, accountId: people[0].id })).ok).toBe(true);
    const { lobby, view } = await look(code, people[1].id);
    expect(lobby).toMatchObject({ status: 'playing', isHost: true });
    expect(lobby.seats.find((s) => s.playerId === 'p1')!.left).toBe(true);
    expect(view!.turn.playerId).not.toBe('p1');
    expect((await endRoom({ code, accountId: people[1].id })).ok).toBe(true);
  });

  it('finishes the match when one of two players leaves', async () => {
    const { code, people } = await roomOf(2);
    await startRoom({ code, accountId: people[0].id });
    await leaveRoom({ code, accountId: people[1].id });
    const { lobby, view } = await look(code, people[0].id);
    expect(lobby.status).toBe('finished');
    expect(view!.result).toMatchObject({ reason: 'forfeit', winners: ['p1'] });
  });

  it('skips an absent player while the others keep polling, and shows them as away', async () => {
    const { code, people } = await roomOf(2);
    await startRoom({ code, accountId: people[0].id });
    let now = Date.now();
    const absent = (await look(code, people[0].id, now)).view!.turn.playerId;
    const here = people[absent === 'p1' ? 1 : 0];
    now += Math.max(AWAY_AFTER_MS, 120_000) + 1000;
    const { lobby, view } = await look(code, here.id, now);
    expect(view!.turn.playerId).not.toBe(absent);
    expect(view!.players.find((p) => p.id === absent)!.missed).toBe(1);
    expect(lobby.seats.find((s) => s.playerId === absent)!.away).toBe(true);
    expect((await look(code, here.id, now)).lobby.seats.find((s) => s.isYou)!.away).toBe(false);
  });

  it('counts hits in a window, even at the same moment, and starts again after it', async () => {
    const key = `k${tag}${n}`;
    const now = Date.now();
    const got = await Promise.all(Array.from({ length: 8 }, () => store.hit(key, 1000, now)));
    expect([...got].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(await store.hit(key, 1000, now + 1000)).toBe(1);
    await store.hit(key, 1000, now + 1001);
    await store.clearHits(key);
    expect(await store.hit(key, 1000, now + 1002)).toBe(1);
  });

  it('refuses a second account whose name differs only in capitals', async () => {
    await store.createAccount(`Cap${tag}${n}`, 'x');
    await expect(store.createAccount(`cap${tag}${n}`, 'x')).rejects.toMatchObject({ code: 'USERNAME_TAKEN' });
  });
});

describe('guests and counts', () => {
  beforeEach(() => setStore(new MemoryStore()));
  afterEach(() => {
    setStore(null);
    delete process.env.STATS_KEY;
  });
  const guest = (name?: string) => guestPost(new Request('http://x/api/auth/guest', { method: 'POST', body: JSON.stringify({ name }) }));

  it('signs a guest in, numbers a taken name, and never accepts a password for them', async () => {
    const a = await guest('Asha');
    expect(a.status).toBe(201);
    expect(a.headers.get('set-cookie')).toContain('kc_session=');
    expect((await a.json()).account.username).toBe('Asha');
    expect((await (await guest('asha')).json()).account.username).toMatch(/^asha\d{4}$/);
    expect((await (await guest()).json()).account.username).toMatch(/^Guest\d{4}$/);
    expect(verifyPassword('', GUEST_PASS_HASH)).toBe(false);
  });

  it('shows the daily totals only with the right key', async () => {
    await guest('Asha');
    const ask = (key: string) => statsGet(new Request('http://x/api/stats', { headers: { authorization: `Bearer ${key}` } }));
    expect((await ask('secret')).status).toBe(503);
    process.env.STATS_KEY = 'secret';
    expect((await ask('wrong')).status).toBe(401);
    expect((await (await ask('secret')).json()).rows).toEqual([{ day: new Date().toISOString().slice(0, 10), name: 'guest_joined', count: 1 }]);
  });
});

describe('sign-in limit', () => {
  beforeEach(() => setStore(new MemoryStore()));
  afterEach(() => setStore(null));
  const signIn = (username: string, password: string, ip = '10.0.0.1') =>
    loginPost(new Request('http://x/api/auth/login', { method: 'POST', headers: { 'x-real-ip': ip }, body: JSON.stringify({ username, password }) })).then((r) => r.status);

  it('stops password guessing, even with the right password, but not other people', async () => {
    await getStore().createAccount('Asha', hashPassword('secret1'));
    await getStore().createAccount('Ravi', hashPassword('secret2'));
    const burst = await Promise.all(Array.from({ length: 14 }, (_, i) => signIn(i % 2 ? 'asha' : 'Asha', `wrong${i}x`)));
    expect(burst.filter((s) => s === 401)).toHaveLength(10);
    expect(burst.filter((s) => s === 429)).toHaveLength(4);
    expect(await signIn('Asha', 'secret1')).toBe(429);
    expect(await signIn('Asha', 'secret1', '10.0.0.2')).toBe(200);
    expect(await signIn('Ravi', 'secret2')).toBe(200);
  });

  it('forgets the wrong tries after a correct sign-in', async () => {
    await getStore().createAccount('Asha', hashPassword('secret1'));
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 6; i++) expect(await signIn('Asha', 'wrong-one')).toBe(401);
      expect(await signIn('Asha', 'secret1')).toBe(200);
    }
  });
});
