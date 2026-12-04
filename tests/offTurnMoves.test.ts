import { describe, expect, it } from 'vitest';
import { applyAction, chooseAiAction, createGame, forceTimeout, toPlayerView, type GameEvent, type GameState } from '@/engine';
import { explainEvents } from '@/lib/explain';
import { game, hand, place, T0 } from './helpers';

/**
 * Reported bug: "playing 3 AI vs me, my piece moved out of turn". The engine only lets a piece move
 * off its owner's turn through a rival's capture, Swap card or a monster push; the Swap card was
 * applied silently (no event naming the player who did it), so the owner saw their piece jump.
 */
describe('pieces moved during another player’s turn', () => {
  it('a rival Swap names who swapped which piece, and the victim is told', () => {
    let s = game(4);
    place(s, 'a-king', 'c3');
    place(s, 'b-king', 'c12');
    s.turn.playerId = 'b';
    hand(s, 'b', ['swap']);
    const r = applyAction(s, { playerId: 'b', action: { type: 'playCard', cardId: s.hands.b[0].id, target: { kind: 'swap', characterId: 'b-king', targetId: 'a-king' } } }, T0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    s = r.state;
    expect(s.characters['a-king'].node).toBe('c12');
    expect(s.characters['b-king'].node).toBe('c3');
    expect(r.events).toContainEqual({ type: 'swapped', playerId: 'b', characterId: 'b-king', targetId: 'a-king', from: 'c12', to: 'c3' });
    const cards = explainEvents(toPlayerView(s, 'a'));
    const card = cards.find((c) => c.kind === 'swapped');
    expect(card?.title).toMatch(/swapped your King/);
    expect(card?.now).toMatch(/now at/);
    expect(s.log.some((l) => /plays Swap/.test(l.text))).toBe(true);
  });

  it('in AI matches a human piece never changes space off its turn without an event that explains it', () => {
    const ids = ['you', 'ai1', 'ai2', 'ai3'];
    let explained = 0;
    for (const seed of [3, 11]) {
      let s: GameState = createGame({ players: ids.map((id) => ({ id, name: id, isAI: id !== 'you' })), seed, now: T0, config: { matchDurationMs: 0, turnDurationMs: 0 } });
      let x = seed;
      const random = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
      for (let i = 0; i < 500 && s.status === 'playing'; i++) {
        const actor = s.turn.playerId;
        const action = chooseAiAction(toPlayerView(s, actor), random);
        let r = action ? applyAction(s, { playerId: actor, action }, T0) : null;
        if (!r?.ok) r = forceTimeout(s, T0);
        if (!r.ok) break;
        if (actor !== 'you') {
          for (const before of Object.values(s.characters).filter((c) => c.owner === 'you')) {
            if (r.state.characters[before.id].node === before.node) continue;
            const why = r.events.some(
              (e: GameEvent) =>
                (e.type === 'cut' && e.targetId === before.id) ||
                (e.type === 'defeated' && e.characterId === before.id) ||
                (e.type === 'swapped' && e.targetId === before.id) ||
                (e.type === 'monsterEvent' && e.characterId === before.id),
            );
            expect(why, `${before.id} moved ${before.node} → ${r.state.characters[before.id].node} on ${actor}'s ${action?.type}`).toBe(true);
            explained++;
          }
        }
        s = r.state;
      }
    }
    expect(explained).toBeGreaterThan(0);
  }, 120_000);
});
