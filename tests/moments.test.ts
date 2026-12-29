import { describe, expect, it } from 'vitest';
import { grudgeOf, lastGemRuns, paceConfig, toPlayerView } from '@/engine';
import { bestMoment } from '@/lib/results';
import { act, bankAll, carry, freshTurn, game, noCards, place, player, rollMove, rollWith, routeTo, move } from './helpers';

const quick = paceConfig('quick');

describe('last gem alarm', () => {
  it('names the piece that wins by getting home, with its way there', () => {
    const s = game(2, quick);
    bankAll(s, 'b');
    player(s, 'b').gems = ['ruby', 'sapphire', 'emerald'];
    place(s, 'b-king', 'c17');
    expect(lastGemRuns(s)).toEqual([]);
    carry(s, 'b-king', 'emerald');
    expect(lastGemRuns(s)).toEqual([]);
    s.characters['b-king'].carrying = [];
    carry(s, 'b-king', 'diamond');
    expect(lastGemRuns(s)).toEqual([{ playerId: 'b', characterId: 'b-king', path: ['c17', 'c18', 'c19', 'c20'], steps: 3 }]);
    s.config.gemsWin = false;
    expect(lastGemRuns(s)).toEqual([]);
  });

  it('needs all the missing gems on one piece', () => {
    const s = game(2, quick);
    player(s, 'b').gems = ['ruby', 'sapphire'];
    place(s, 'b-king', 'c17');
    place(s, 'b-queen', 'c15');
    carry(s, 'b-king', 'emerald');
    carry(s, 'b-queen', 'diamond');
    expect(lastGemRuns(s)).toEqual([]);
    carry(s, 'b-king', 'diamond');
    expect(lastGemRuns(s).map((r) => r.characterId)).toEqual(['b-king']);
  });
});

/** a's king captures b's king at c4. */
function captured() {
  let s = noCards(game(2, { ...quick, monsterEvents: false }));
  place(s, 'a-king', 'c2');
  place(s, 'b-king', 'c4');
  s = rollMove(s, 'a', 'a-king', 2, 'c4');
  expect(s.characters['b-king'].node).toBe(player(s, 'b').castle);
  return s;
}

describe('revenge', () => {
  it('capturing the piece that captured you wins a card, and hands the grudge over', () => {
    let s = captured();
    expect(grudgeOf(s, 'b')).toBe('a-king');
    freshTurn(noCards(s), 'b');
    place(s, 'b-witch', 'c2');
    s = rollMove(s, 'b', 'b-witch', 2, 'c4');
    expect(s.hands.b).toHaveLength(1);
    expect(s.lastEvents).toContainEqual({ type: 'revenge', playerId: 'b', characterId: 'b-witch', targetId: 'a-king', card: true });
    expect(grudgeOf(s, 'b')).toBeNull();
    expect(grudgeOf(s, 'a')).toBe('b-witch');
  });

  it('runs out after three of your own turns', () => {
    const s = captured();
    const turns = s.stats.b.turns;
    s.stats.b.turns = player(s, 'b').grudge!.until;
    expect(player(s, 'b').grudge!.until - turns).toBeGreaterThanOrEqual(2);
    expect(grudgeOf(s, 'b')).toBe('a-king');
    s.stats.b.turns++;
    expect(grudgeOf(s, 'b')).toBeNull();
  });

  it('another piece of the same kingdom does not count', () => {
    let s = captured();
    freshTurn(noCards(s), 'b');
    place(s, 'a-king', 'c30');
    place(s, 'a-queen', 'c4');
    place(s, 'b-witch', 'c2');
    s = rollMove(s, 'b', 'b-witch', 2, 'c4');
    expect(s.hands.b).toHaveLength(0);
    expect(grudgeOf(s, 'b')).toBe('a-king');
  });
});

describe('moment of the match', () => {
  it('stopping the winning gem beats an ordinary capture', () => {
    let s = captured();
    expect(s.moment).toMatchObject({ kind: 'cut', playerId: 'a' });
    const turn = s.turn.number;
    freshTurn(noCards(s), 'a');
    player(s, 'b').gems = ['ruby', 'sapphire', 'emerald'];
    place(s, 'a-king', 'c2');
    place(s, 'b-king', 'c4');
    carry(s, 'b-king', 'diamond');
    s = rollMove(s, 'a', 'a-king', 2, 'c4');
    expect(s.moment).toMatchObject({ kind: 'lastGemStop', playerId: 'a', turn });
    expect(s.moment!.text).toContain('winning Diamond');
    // A later, smaller moment does not replace it.
    freshTurn(noCards(s), 'b');
    place(s, 'b-witch', 'c2');
    s = rollMove(s, 'b', 'b-witch', 2, 'c4');
    expect(s.moment!.kind).toBe('lastGemStop');
  });

  it('a win from two gems behind is a comeback, sent only when the match is over', () => {
    let s = noCards(game(2, { ...quick, monsterEvents: false }));
    player(s, 'a').gems = ['ruby', 'sapphire', 'emerald'];
    player(s, 'a').bank = { ruby: 1, sapphire: 1, emerald: 1, diamond: 0 };
    player(s, 'a').behind = 2;
    s.moment = { kind: 'cut', score: 30, playerId: 'b', turn: 1, title: 'x', text: 'y' };
    expect(bestMoment(toPlayerView(s, 'a'))).toBeNull();
    place(s, 'a-knight', 'c38');
    carry(s, 'a-knight', 'diamond');
    s = rollWith(s, 'a', 2);
    s = move(s, 'a', 'a-knight', routeTo(s, 'a-knight', 'c0'));
    expect(s.status).toBe('finished');
    expect(bestMoment(toPlayerView(s, 'a'))).toMatchObject({ kind: 'comeback', playerId: 'a' });
    void act;
  });
});
