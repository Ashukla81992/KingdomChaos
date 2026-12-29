import { describe, expect, it } from 'vitest';
import { aiWrath, applyAction, cardKinds, DEFAULT_CONFIG, forfeit, onlineConfig, paceConfig, roundsToWrath, tick, toPlayerView, WRATH_LEAD_MS, WRATH_REVEAL_MS, wrathConfig, type GameState } from '@/engine';
import { GameRunner } from '@/runner/GameRunner';
import { actionSchema } from '@/server/protocol';
import { act, carry, freshTurn, game, noCards, place, reject, T0 } from './helpers';

/** The last turn of `round`, about to end; every knight and king stands on an ordinary road space. */
function lateRound(players: number, round: number, config = {}): GameState {
  const s = noCards(game(players, { ...wrathConfig(true), monsterEvents: false, turnDurationMs: 45_000, ...config }));
  const ids = s.players.map((p) => p.id);
  const roads = ['c2', 'c4', 'c12', 'c14', 'c22', 'c24', 'c32', 'c34'];
  ids.forEach((id, i) => {
    place(s, `${id}-knight`, roads[i * 2]);
    place(s, `${id}-king`, roads[i * 2 + 1]);
  });
  freshTurn(s, ids[ids.length - 1]);
  s.turn.round = round;
  s.turn.moveDone = true;
  return s;
}
const wake = (players = 3, config = {}) => {
  const s = lateRound(players, 3, config);
  const last = s.turn.playerId;
  return s.turn.moveDone && s.turn.adventureDone ? s : act(s, last, { type: 'skipAdventure' });
};

describe("Dragon's Wrath", () => {
  it('wakes after every third round and pauses the turn clock', () => {
    const s = wake();
    expect(s.wrath).toMatchObject({ round: 3, deadline: T0 + 15_000 + WRATH_LEAD_MS });
    expect(s.turn.round).toBe(4);
    expect(s.turn.deadline).toBeNull();
    reject(s, s.turn.playerId, { type: 'roll' }, /dragon is awake/i);
    for (const round of [1, 2, 4, 5]) {
      const q = lateRound(3, round);
      expect(act(q, q.turn.playerId, { type: 'skipAdventure' }).wrath ?? null).toBeNull();
    }
  });

  it('never wakes with two players, or when switched off', () => {
    expect(wake(2).wrath ?? null).toBeNull();
    expect(wake(3, wrathConfig(false)).wrath ?? null).toBeNull();
    expect(roundsToWrath(game(2, wrathConfig(true)))).toBeNull();
    expect(roundsToWrath(game(3, wrathConfig(true)))).toBe(3);
  });

  it('burns the most-marked piece, drops its gem and restarts the clock after the reveal', () => {
    let s = wake();
    carry(s, 'a-knight', 'ruby');
    s = act(s, 'b', { type: 'wrath', mark: 'a-knight', hide: 'b-king' });
    s = act(s, 'c', { type: 'wrath', mark: 'a-knight', hide: 'c-king' });
    expect(s.wrath).toBeTruthy();
    s = act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-king' });
    expect(s.wrath).toBeNull();
    expect(s.wrathResult).toMatchObject({ outcome: 'burned', targetId: 'a-knight', node: 'c2', marks: 2, dropped: ['ruby'] });
    expect(s.characters['a-knight'].node).toBe(s.players.find((p) => p.id === 'a')!.castle);
    expect(s.gems.find((g) => g.kind === 'ruby')).toMatchObject({ node: 'c2', carriedBy: null });
    expect(s.turn.deadline).toBe(T0 + WRATH_REVEAL_MS + 45_000);
  });

  it('spares a hidden piece, and burns nobody on a tie', () => {
    let s = wake();
    s = act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-knight' });
    s = act(s, 'b', { type: 'wrath', mark: 'a-knight', hide: 'b-king' });
    s = act(s, 'c', { type: 'wrath', mark: 'a-knight', hide: 'c-king' });
    expect(s.wrathResult).toMatchObject({ outcome: 'hidden', targetId: 'a-knight' });
    expect(s.characters['a-knight'].node).toBe('c2');

    s = wake();
    s = act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-king' });
    s = act(s, 'b', { type: 'wrath', mark: 'c-knight', hide: 'b-king' });
    s = act(s, 'c', { type: 'wrath', mark: 'a-knight', hide: 'c-king' });
    expect(s.wrathResult).toMatchObject({ outcome: 'tie', targetId: null });
    expect(Object.values(s.characters).filter((c) => c.kind === 'knight').map((c) => c.node)).toEqual(['c2', 'c12', 'c22']);
  });

  it('strikes at the deadline with whoever has chosen', () => {
    let s = wake();
    s = act(s, 'b', { type: 'wrath', mark: 'a-knight', hide: 'b-king' });
    expect(tick(s, s.wrath!.deadline! - 1)).toBeNull();
    const r = tick(s, s.wrath!.deadline!);
    expect(r?.ok && r.state.wrathResult).toMatchObject({ outcome: 'burned', targetId: 'a-knight', marks: 1 });
    const none = tick(wake(), T0 + 60_000);
    expect(none?.ok && none.state.wrathResult).toMatchObject({ outcome: 'none' });
  });

  it('keeps choices secret until the reveal', () => {
    const s = act(wake(), 'b', { type: 'wrath', mark: 'a-knight', hide: 'b-king' });
    const seen = toPlayerView(s, 'a');
    expect(seen.wrath).toMatchObject({ chosen: ['b'], waiting: ['a', 'c'], mine: null });
    expect(JSON.stringify([seen.wrath, seen.lastEvents, seen.log.slice(-3)])).not.toContain('a-knight');
    expect(toPlayerView(s, 'b').wrath!.mine).toEqual({ mark: 'a-knight', hide: 'b-king' });
  });

  it('refuses safe, protected, own and Witch targets, and a second choice', () => {
    let s = wake();
    const castle = s.characters['b-queen'].id;
    place(s, 'b-witch', 'c15');
    s.characters['c-knight'].shield = true;
    s.characters['c-knight'].wards = { shield: 2 };
    for (const mark of [castle, 'b-witch', 'c-knight', 'a-king', 'nobody', null]) reject(s, 'a', { type: 'wrath', mark, hide: 'a-king' }, /Mark a rival/);
    reject(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-queen' }, /Hide one/);
    s = act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-king' });
    reject(s, 'a', { type: 'wrath', mark: 'b-king', hide: 'a-king' }, /already chosen/);
  });

  it('a lone piece in the open cannot hide', () => {
    const s = wake();
    place(s, 'a-king', s.players.find((p) => p.id === 'a')!.castle);
    reject(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-knight' }, /cannot hide/);
    expect(act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: null }).wrath!.choices.a).toEqual({ mark: 'b-knight', hide: null });
  });

  it('does not wait for players who are away or gone, and sleeps when only two are left', () => {
    let s = wake(4, { ...onlineConfig('quick'), ...wrathConfig(true) });
    s.players.find((p) => p.id === 'd')!.missedInRow = 2;
    s = act(s, 'a', { type: 'wrath', mark: 'b-knight', hide: 'a-king' });
    s = act(s, 'b', { type: 'wrath', mark: 'c-knight', hide: 'b-king' });
    const left = forfeit(s, 'c', T0);
    expect(left.ok && left.state.wrathResult).toMatchObject({ outcome: 'burned', targetId: 'b-knight' });

    const three = forfeit(wake(), 'c', T0);
    expect(three.ok && three.state.wrath).toBeNull();
    expect(three.ok && three.state.turn.deadline).toBe(T0 + 45_000);
  });

  it('computer players choose legally, and the action survives the online schema', () => {
    let s = wake(4);
    for (const id of ['a', 'b', 'c', 'd']) {
      const action = aiWrath(toPlayerView(s, id), () => 0.5)!;
      expect(actionSchema.parse(action)).toEqual(action);
      const r = applyAction(s, { playerId: id, action }, T0);
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.wrathResult).toBeTruthy();
  });

  it('local matches: computer players choose at once and wait for you', () => {
    const s = wake();
    s.players.forEach((p) => (p.isAI = p.id !== 'a'));
    const r = new GameRunner({ players: [], seed: 1, initialState: s, now: () => T0, onUpdate: () => {} });
    expect(Object.keys(r.state.wrath!.choices).sort()).toEqual(['b', 'c']);
    expect(r.dispatch('a', { type: 'wrath', mark: 'b-knight', hide: 'a-king' }).ok).toBe(true);
    expect(r.state.wrathResult).toBeTruthy();
    r.dispose();
  });
});

describe('quick deck', () => {
  it('has eight kinds of card, and other lengths keep all eighteen', () => {
    expect(cardKinds(game(4, paceConfig('quick')).config.deck)).toBe(8);
    expect(cardKinds(game(4, paceConfig('untimed')).config.deck)).toBe(cardKinds(DEFAULT_CONFIG.deck));
    const s = game(4, paceConfig('quick'));
    for (const c of [...s.deck, ...Object.values(s.hands).flat()]) expect(s.config.deck[c.type]).toBeGreaterThan(0);
    for (const h of Object.values(s.hands)) expect(h).toHaveLength(3);
  });
});
