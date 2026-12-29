import { describe, expect, it } from 'vitest';
import { applyAction, createGame, finishersNeeded, forfeit, isAway, objectiveText, onlineConfig, paceConfig, tick, toPlayerView, type GameState, type MatchPace } from '@/engine';

const MIN = 60_000;
function game(n = 2, pace: MatchPace = 'untimed') {
  return createGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` })), seed: 7, now: 0, firstPlayer: 0, config: onlineConfig(pace) });
}
const pieces = (s: GameState, id: string) => Object.values(s.characters).filter((c) => c.owner === id);
function expire(s: GameState) {
  const r = tick(s, s.turn.deadline!);
  if (!r?.ok) throw new Error('nothing expired');
  return r;
}
function act(s: GameState, action: Parameters<typeof applyAction>[1]['action']) {
  const r = applyAction(s, { playerId: s.turn.playerId, action }, s.turn.startedAt + 1000);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
/** p1 lets every turn run out; everybody else skips quickly. */
function missTurns(s: GameState, times: number) {
  let missed = 0;
  while (s.status === 'playing' && missed < times) {
    if (s.turn.playerId === 'p1') {
      s = expire(s).state;
      missed++;
    } else {
      s = act(s, { type: 'skipMove' });
      if (s.status === 'playing' && s.turn.playerId !== 'p1' && s.turn.moveDone) s = act(s, { type: 'skipAdventure' });
    }
  }
  return s;
}

describe('online turn limit', () => {
  it('gives every turn two minutes, or 45 seconds in a quick match', () => {
    for (const pace of ['rounds', 'clock', 'untimed'] as const) expect(game(2, pace).turn.deadline).toBe(2 * MIN);
    expect(game(2, 'quick').turn.deadline).toBe(45_000);
    expect(tick(game(), 2 * MIN - 1)).toBeNull();
  });

  it('loses the turn without rolling or moving anything', () => {
    const s = game();
    const r = expire(s);
    expect(r.state.characters).toEqual(s.characters);
    expect(r.events.some((e) => e.type === 'rolled' || e.type === 'moved')).toBe(false);
    expect(r.events).toContainEqual({ type: 'turnMissed', playerId: 'p1', missed: 1, limit: 5 });
    expect(r.state.turn).toMatchObject({ playerId: 'p2', deadline: 4 * MIN });
  });

  it('counts a rolled but unplayed move as missed', () => {
    const s = game();
    s.forcedRolls = [3];
    const rolled = act(s, { type: 'roll' });
    expect(rolled.turn.moveDone).toBe(false);
    expect(expire(rolled).state.players.find((p) => p.id === 'p1')!.missed).toBe(1);
  });

  it('does not count a turn where the player moved but forgot to end it', () => {
    const moved = act(game(), { type: 'skipMove' });
    expect(moved.turn.playerId).toBe('p1');
    const r = expire(moved);
    expect(r.state.players.find((p) => p.id === 'p1')!.missed).toBeUndefined();
    expect(r.state.turn.playerId).toBe('p2');
  });

  it('takes the furthest piece on the fifth miss, drops its gem, and keeps finished pieces', () => {
    let s = missTurns(game(), 4);
    expect(pieces(s, 'p1')).toHaveLength(4);
    s.characters['p1-king'].finished = true;
    s.characters['p1-king'].plates = [0, 1, 2, 3];
    s.characters['p1-witch'].node = 'c4';
    s.characters['p1-witch'].carrying = ['g1'];
    s.gems.push({ id: 'g1', kind: 'ruby', node: null, carriedBy: 'p1-witch' });
    s = missTurns(s, 1);
    expect(pieces(s, 'p1').map((c) => c.kind).sort()).toEqual(['king', 'knight', 'queen']);
    expect(s.gems.find((g) => g.id === 'g1')).toMatchObject({ node: 'c4', carriedBy: null });
    expect(finishersNeeded(s)).toBe(4);
  });

  it('frees the dragon when its rider is lost', () => {
    const s = missTurns(game(), 4);
    s.characters['p1-queen'].node = 'c4';
    s.characters['p1-queen'].plates = [0];
    s.dragon = { ...s.dragon, state: 'companion', companion: 'p1-queen' };
    expect(missTurns(s, 1).dragon).toMatchObject({ state: 'wild', companion: null, node: 'c4' });
  });

  it('ends a match with an absent player: after twenty misses the rival wins', () => {
    const s = missTurns(game(), 99);
    expect(s.players.find((p) => p.id === 'p1')).toMatchObject({ missed: 20, out: true });
    expect(s.result).toMatchObject({ reason: 'forfeit', winners: ['p2'] });
  });

  it('shortens turns to 15 seconds after two misses in a row, until the player acts', () => {
    let s = missTurns(game(), 1);
    s = act(act(s, { type: 'skipMove' }), { type: 'skipAdventure' });
    expect(s.turn.deadline! - s.turn.startedAt).toBe(2 * MIN);
    s = expire(s).state;
    expect(isAway(s, 'p1')).toBe(true);
    s = act(act(s, { type: 'skipMove' }), { type: 'skipAdventure' });
    expect(s.turn).toMatchObject({ playerId: 'p1' });
    expect(s.turn.deadline! - s.turn.startedAt).toBe(15_000);
    s = act(s, { type: 'roll' });
    expect(isAway(s, 'p1')).toBe(false);
    expect(s.turn.deadline! - s.turn.startedAt).toBe(2 * MIN);
    expect(s.players.find((p) => p.id === 'p1')!.missed).toBe(2);
  });

  /** p1 plays (skips) this many turns; the rival does the same. */
  function play(s: GameState, turns: number) {
    for (let done = 0; done < turns; ) {
      const mine = s.turn.playerId === 'p1';
      s = act(act(s, { type: 'skipMove' }), { type: 'skipAdventure' });
      if (mine) done++;
    }
    return s;
  }

  it('brings a lost piece back to its castle after three turns in a row, starting over', () => {
    let s = missTurns(game(), 4);
    s.characters['p1-witch'].node = 'c4';
    s.characters['p1-witch'].plates = [0, 1];
    s = missTurns(s, 1);
    expect(s.players.find((p) => p.id === 'p1')!.lost).toEqual(['witch']);
    s = play(s, 2);
    expect(s.characters['p1-witch']).toBeUndefined();
    s = missTurns(s, 1); // a miss starts the count again
    s = play(s, 2);
    expect(s.characters['p1-witch']).toBeUndefined();
    s = play(s, 1);
    expect(s.characters['p1-witch']).toMatchObject({ node: s.players.find((p) => p.id === 'p1')!.castle, plates: [], finished: false });
    expect(s.players.find((p) => p.id === 'p1')!.lost).toEqual([]);
    expect(pieces(s, 'p1')).toHaveLength(4);
  });

  it('never wins or ends a match by missing turns with three pieces home', () => {
    let s = missTurns(game(), 4);
    for (const k of ['king', 'queen', 'knight']) s.characters[`p1-${k}`].finished = true;
    s = missTurns(s, 1);
    expect(s.status).toBe('playing');
    expect(s.players.find((p) => p.id === 'p1')!.out).toBeUndefined();
    expect(pieces(play(s, 3), 'p1')).toHaveLength(4);
    expect(missTurns(s, 5).result).toMatchObject({ reason: 'forfeit', winners: ['p2'] });
  });

  it('leaves local games without a turn limit', () => {
    expect(createGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], seed: 1, now: 0, config: paceConfig('quick') }).turn.deadline).toBeNull();
  });
});

describe('leaving a match', () => {
  it('hands the turn on, keeps the round count right and skips the empty seat', () => {
    const r = forfeit(game(3), 'p1', 10);
    if (!r.ok) throw new Error(r.error);
    let s = r.state;
    expect(pieces(s, 'p1')).toHaveLength(0);
    expect(s.turn).toMatchObject({ playerId: 'p2', round: 1 });
    s = expire(s).state;
    expect(s.turn).toMatchObject({ playerId: 'p3', round: 1 });
    s = expire(s).state;
    expect(s.turn).toMatchObject({ playerId: 'p2', round: 2 });
  });

  it('works out of turn and makes the last kingdom the winner', () => {
    const r = forfeit(game(2), 'p2', 10);
    expect(r.ok && r.state.result).toMatchObject({ reason: 'forfeit', winners: ['p1'] });
  });

  it('never ranks someone who left as the winner', () => {
    const s = game(3, 'clock');
    s.players.find((p) => p.id === 'p1')!.gems = ['ruby', 'emerald'];
    const r = forfeit(s, 'p1', 10);
    if (!r.ok) throw new Error(r.error);
    const end = tick({ ...r.state, turn: { ...r.state.turn, deadline: null } }, r.state.endsAt!);
    expect(end?.ok && end.state.result!.winners).not.toContain('p1');
  });
});

describe('quick match', () => {
  it('is won by banking the fourth gem kind', () => {
    const s = game(2, 'quick');
    expect(s.endsAt).toBe(20 * MIN);
    const p = s.players.find((x) => x.id === 'p1')!;
    p.bank = { ruby: 1, sapphire: 1, emerald: 1, diamond: 0 };
    p.gems = ['ruby', 'sapphire', 'emerald'];
    expect(objectiveText(toPlayerView(s, 'p1'), 'p1')).toMatch(/1 more gem kind .* to win/);
    // The Queen walks onto her own gate with the last gem.
    const q = s.characters['p1-queen'];
    q.carrying = ['g1'];
    s.gems.push({ id: 'g1', kind: 'diamond', node: null, carriedBy: q.id });
    s.forcedRolls = [1];
    let t = act(s, { type: 'roll' });
    const gate = t.players.find((x) => x.id === 'p1')!.castle;
    expect(t.characters['p1-queen'].node).toBe(gate);
    const entry = ['c0', 'c10', 'c20', 'c30'].find((n) => applyAction(t, { playerId: 'p1', action: { type: 'move', characterId: q.id, path: [gate, n] } }, 2000).ok)!;
    t = act(t, { type: 'move', characterId: q.id, path: [gate, entry] });
    expect(t.result).toMatchObject({ reason: 'gems', winners: ['p1'] });
  });
});
