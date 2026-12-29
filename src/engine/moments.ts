import { charLabel, GEM_NAMES, playerName, playerOf, requiredGems, type Ctx } from './rules';
import type { GameEvent, GameState, GemKind, MatchMoment } from './types';

/**
 * The moment of the match: every resolved batch of events is scored, and only the best one so far is
 * kept (the log is trimmed, so it cannot be worked out at the end). A later moment wins a tie.
 */

const gems = (kinds: GemKind[]) => [...new Set(kinds)].map((k) => GEM_NAMES[k]).join(' and ');

/** Losing `lost` cost this kingdom the last gems it needed. */
function wasWinning(s: GameState, owner: string, lost: GemKind[]): boolean {
  if (!s.config.gemsWin || !lost.length) return false;
  const p = playerOf(s, owner);
  return requiredGems(s).every((k) => p.gems.includes(k) || lost.includes(k));
}

function scored(s: GameState, e: GameEvent, all: GameEvent[]): Omit<MatchMoment, 'turn'> | null {
  switch (e.type) {
    case 'cut': {
      const by = s.characters[e.characterId];
      const victim = s.characters[e.targetId];
      if (!by || !victim) return null;
      const lost = [...e.stole, ...e.dropped];
      const names = `${charLabel(s, by.id)} captured ${charLabel(s, victim.id)}`;
      if (wasWinning(s, victim.owner, lost)) return { kind: 'lastGemStop', score: 100, playerId: by.owner, title: 'Stopped at the last gem!', text: `${names}, who was carrying the winning ${gems(lost)} home.` };
      const charge = all.filter((x) => x.type === 'cut' && x.characterId === e.characterId).length;
      if (charge > 1) return { kind: 'charge', score: 65 + charge * 5, playerId: by.owner, title: `${charge} captures in one charge!`, text: `${charLabel(s, by.id)} rode through ${charge} rivals in a single move.` };
      if (all.some((x) => x.type === 'revenge' && x.targetId === victim.id)) return { kind: 'revenge', score: 60, playerId: by.owner, title: 'Sweet revenge!', text: `${names}, the very piece that had captured them.` };
      if (e.stole.length) return { kind: 'gemSteal', score: 50, playerId: by.owner, title: 'Gem thief!', text: `${names} and took the ${gems(e.stole)}.` };
      return { kind: 'cut', score: 30, playerId: by.owner, title: 'Off to the castle!', text: `${names} and sent them home.` };
    }
    case 'wrathStruck': {
      const r = e.result;
      const victim = r.targetId ? s.characters[r.targetId] : null;
      if (!victim) return null;
      if (r.outcome === 'hidden') return { kind: 'wrathHide', score: 55, playerId: victim.owner, title: 'Outsmarted the dragon!', text: `${playerName(s, victim.owner)} hid the exact piece the dragon came for.` };
      if (r.outcome !== 'burned') return null;
      const marker = Object.keys(r.choices).find((id) => r.choices[id].mark === victim.id) ?? victim.owner;
      if (wasWinning(s, victim.owner, r.dropped)) return { kind: 'wrathBurn', score: 95, playerId: marker, title: 'The dragon saved the match!', text: `${charLabel(s, victim.id)} was burned while carrying the winning ${gems(r.dropped)} home.` };
      return { kind: 'wrathBurn', score: r.dropped.length ? 58 : 45, playerId: marker, title: "The Dragon's Wrath!", text: `${charLabel(s, victim.id)} was marked by ${r.marks === 1 ? 'one rival' : `${r.marks} rivals`} and burned.` };
    }
    case 'tame': {
      const c = s.characters[e.characterId];
      return e.success && c ? { kind: 'tame', score: 52, playerId: c.owner, title: 'Dragon tamer!', text: `${charLabel(s, c.id)} tamed the dragon.` } : null;
    }
    case 'monsterHit': {
      const c = s.characters[e.characterId];
      return e.slain && c ? { kind: 'slay', score: 48, playerId: c.owner, title: 'Monster slayer!', text: `${charLabel(s, c.id)} slew the ${e.monster === 'golem' ? 'Stone Golem' : 'Cave Spider'}.` } : null;
    }
    case 'gameOver': {
      const p = e.winners.length === 1 ? s.players.find((x) => x.id === e.winners[0]) : undefined;
      if (!p || s.result?.reason === 'forfeit') return null;
      if ((p.behind ?? 0) >= 2) return { kind: 'comeback', score: 80, playerId: p.id, title: 'What a comeback!', text: `${p.name} was ${p.behind} gems behind and still won.` };
      const last = [...all].reverse().find((x) => x.type === 'banked' && x.playerId === p.id);
      return last?.type === 'banked' ? { kind: 'winningGem', score: 20, playerId: p.id, title: 'The winning gem!', text: `${p.name} banked the ${GEM_NAMES[last.gem]} to finish the set.` } : null;
    }
    default:
      return null;
  }
}

/** Keep the best moment after one action or clock step. `turn`: the turn it happened on (the next one may have begun). */
export function noteMoments(ctx: Ctx, turn: number) {
  const s = ctx.state;
  for (const e of ctx.events) {
    const m = scored(s, e, ctx.events);
    if (m && m.score >= (s.moment?.score ?? 0)) s.moment = { ...m, turn };
  }
}
