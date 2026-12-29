import type { MatchMoment, PlayerState, PlayerView } from '@/engine';
import { seatTheme } from './seats';

/** One line of the end-of-match standings. */
export interface Standing {
  player: PlayerState;
  /** 1-based place; players tied on every tiebreak share a place. */
  place: number;
  winner: boolean;
  gems: number;
  /** Captured a rival piece by movement (the game's own tiebreak). */
  cut: boolean;
  captures: number;
  /** Times this player's pieces were sent home. */
  lost: number;
  cardsPlayed: number;
}

/**
 * Standings for the results card: winners first, then gems, then whether the player made a cut (the
 * same order the engine uses to settle a tie). Equal players share a place ("2nd, 2nd, 4th").
 */
export function standings(view: Pick<PlayerView, 'players' | 'result' | 'stats'>): Standing[] {
  const r = view.result;
  if (!r) return [];
  const rows = view.players.map((p) => ({
    player: p,
    place: 0,
    winner: r.winners.includes(p.id),
    gems: r.finalGems[p.id] ?? p.gems.length,
    cut: p.cut,
    captures: view.stats[p.id]?.cuts ?? 0,
    lost: view.stats[p.id]?.defeated ?? 0,
    cardsPlayed: view.stats[p.id]?.cardsPlayed ?? 0,
  }));
  const key = (s: Standing) => [s.winner ? 1 : 0, s.gems, s.cut ? 1 : 0];
  const cmp = (a: Standing, b: Standing) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i];
    return 0;
  };
  rows.sort((a, b) => cmp(a, b) || a.player.seat - b.player.seat);
  rows.forEach((s, i) => {
    s.place = i > 0 && cmp(rows[i - 1], s) === 0 ? rows[i - 1].place : i + 1;
  });
  return rows;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** Big line at the top of the card. `viewerId` personalises it on the winner's own screen. */
export function headline(view: Pick<PlayerView, 'players' | 'result' | 'viewerId'>, personal = true): string {
  const r = view.result;
  if (!r) return '';
  if (r.reason === 'ended' && r.winners.length === 0) return 'Match ended';
  const winners = view.players.filter((p) => r.winners.includes(p.id));
  if (winners.length > 1) return 'Shared victory!';
  if (personal && view.viewerId && r.winners.includes(view.viewerId)) return 'You win!';
  return `${winners[0]?.name ?? 'Someone'} wins!`;
}

export function reasonText(view: Pick<PlayerView, 'result'>): string {
  const r = view.result;
  if (!r) return '';
  const reason =
    r.reason === 'gems'
      ? 'First to bank all four gems.'
      : r.reason === 'forfeit'
      ? 'Every rival left the match or ran out of pieces.'
      : r.reason === 'temple'
      ? 'A whole kingdom entered the Crown Temple.'
      : r.reason === 'rounds'
        ? `The ${r.rounds}-round limit was reached.`
        : r.reason === 'ended'
          ? 'The match was ended early.'
          : 'The match clock ran out.';
  const tie = r.tieBreak === 'cut' ? ' Tied on gems, decided by who made a capture.' : r.tieBreak === 'shared' ? ' Still tied, so the victory is shared.' : '';
  return reason + tie;
}

/** A short taunt-free tag for each place, shown under the name on the card. */
export function placeTag(s: Standing, total: number): string {
  if (s.winner) return 'Winner';
  if (s.place === total && total > 2) return 'Last place';
  if (s.place === 2) return 'Runner-up';
  return `${ordinal(s.place)} place`;
}

/** The best thing that happened in the match, or null when nothing stood out (or the match is still on). */
export function bestMoment(view: Pick<PlayerView, 'result' | 'moment'>): MatchMoment | null {
  return view.result ? (view.moment ?? null) : null;
}

/** Plain-text results for the clipboard or a share sheet without image support. */
export function shareText(view: Pick<PlayerView, 'players' | 'result' | 'stats' | 'viewerId' | 'moment'>, url?: string): string {
  const rows = standings(view);
  const medal = (s: Standing) => (s.winner ? '👑' : s.place === 2 ? '🥈' : s.place === 3 ? '🥉' : '▫️');
  const lines = [
    `Kingdom Chaos: ${headline(view, false)}`,
    ...rows.map((s) => `${medal(s)} ${ordinal(s.place)} ${s.player.name} (${seatTheme(s.player.seat).kingdom}) · ${s.gems}/4 gems${s.captures ? ` · ${s.captures} capture${s.captures === 1 ? '' : 's'}` : ''}`),
  ];
  const moment = bestMoment(view);
  if (moment) lines.push('', `⚡ Moment of the match, turn ${moment.turn}: ${moment.text}`);
  if (url) lines.push('', `Play: ${url}`);
  return lines.join('\n');
}
