import { describe, expect, it } from 'vitest';
import type { PlayerView } from '@/engine';
import { headline, ordinal, placeTag, shareText, standings } from '@/lib/results';

type V = Pick<PlayerView, 'players' | 'result' | 'stats' | 'viewerId'>;

function view(gems: Record<string, string[]>, winners: string[], opts: { cut?: string[]; reason?: 'temple' | 'ended' } = {}): V {
  const ids = Object.keys(gems);
  return {
    viewerId: null,
    players: ids.map((id, seat) => ({ id, name: id.toUpperCase(), seat, cut: !!opts.cut?.includes(id), gems: gems[id] })) as unknown as V['players'],
    stats: Object.fromEntries(ids.map((id) => [id, { cuts: opts.cut?.includes(id) ? 2 : 0, defeated: 1, cardsPlayed: 3 }])) as unknown as V['stats'],
    result: {
      winners,
      reason: opts.reason ?? 'temple',
      tieBreak: null,
      durationMs: 600_000,
      turns: 40,
      rounds: 10,
      finalGems: Object.fromEntries(ids.map((id) => [id, gems[id].length])),
    },
  };
}

describe('results card standings', () => {
  it('puts the winner first and ranks the rest by gems then capture', () => {
    const v = view({ a: ['ruby'], b: ['ruby', 'sapphire', 'emerald'], c: ['ruby', 'sapphire'], d: ['ruby', 'sapphire'] }, ['a'], { cut: ['d'] });
    const rows = standings(v);
    expect(rows.map((s) => [s.player.id, s.place])).toEqual([
      ['a', 1],
      ['b', 2],
      ['d', 3],
      ['c', 4],
    ]);
    expect(rows[0].winner).toBe(true);
    expect(placeTag(rows[1], 4)).toBe('Runner-up');
    expect(placeTag(rows[3], 4)).toBe('Last place');
  });

  it('shares a place when players are level on every tiebreak', () => {
    const rows = standings(view({ a: ['ruby', 'sapphire'], b: ['ruby'], c: ['ruby'] }, ['a']));
    expect(rows.map((s) => s.place)).toEqual([1, 2, 2]);
  });

  it('handles shared victories and ended matches', () => {
    expect(headline(view({ a: [], b: [] }, ['a', 'b']))).toBe('Shared victory!');
    expect(standings(view({ a: [], b: [] }, ['a', 'b'])).map((s) => s.place)).toEqual([1, 1]);
    expect(headline(view({ a: [], b: ['ruby'] }, [], { reason: 'ended' }))).toBe('Match ended');
    expect(headline({ ...view({ a: [], b: [] }, ['b']), viewerId: 'b' })).toBe('You win!');
    expect(headline({ ...view({ a: [], b: [] }, ['b']), viewerId: 'b' }, false)).toBe('B wins!');
  });

  it('writes a plain-text summary with places and the link', () => {
    const text = shareText(view({ a: ['ruby'], b: [] }, ['a']), 'https://example.test');
    expect(text).toContain('B');
    expect(text.split('\n')[0]).toBe('Kingdom Chaos: A wins!');
    expect(text).toContain('👑 1st A (Red) · 1/4 gems');
    expect(text).toContain('2nd B (Blue)');
    expect(text).toContain('Play: https://example.test');
  });

  it('formats ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });
});
