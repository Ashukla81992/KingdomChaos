import { WRATH_LEAD_MS, WRATH_REVEAL_MS } from './config';
import { nodeName } from './graph';
import { fireproof } from './queries';
import { burn, charLabel, gemsOf, log, playerName, type Ctx } from './rules';
import type { BoardState, Character, GameAction, GameState, PlayerView, WrathChoice, WrathResult, WrathView } from './types';
import { isAway } from './victory';

/**
 * The Dragon's Wrath. After every few rounds the dragon wakes and the match pauses: at the same time,
 * every kingdom secretly marks one rival piece and hides one of its own. Then everything is revealed.
 * The piece with the most marks burns (home to its castle, its gems dropped) unless its owner hid it.
 * A tie burns nobody. Hiding takes at least two pieces in the open.
 */

/** Pieces the dragon could burn: out in the open, unprotected (the same rule as Dragon Fire, at any distance). */
const inTheOpen = (s: BoardState): Character[] => Object.values(s.characters).filter((c) => fireproof(s, c) === null);
export const wrathMarks = (s: BoardState, playerId: string) => inTheOpen(s).filter((c) => c.owner !== playerId);
/**
 * A kingdom's own pieces it may hide. A lone piece in the open has nowhere to hide: otherwise hiding it
 * would be free and certain, and the dragon would almost never burn anyone.
 */
export const wrathHides = (s: BoardState, playerId: string) => {
  const own = inTheOpen(s).filter((c) => c.owner === playerId);
  return own.length > 1 ? own : [];
};
/** The one piece that cannot hide, if that is how things stand. */
export const wrathExposed = (s: BoardState, playerId: string) => {
  const own = inTheOpen(s).filter((c) => c.owner === playerId);
  return own.length === 1 ? own[0] : null;
};

const inPlay = (s: Pick<BoardState, 'players'>) => s.players.filter((p) => !p.out);
const enoughPlayers = (s: Pick<BoardState, 'players' | 'config'>) => inPlay(s).length >= (s.config.wrathMinPlayers ?? 3);

/** Players the dragon still waits for: in the match, not away, with something to choose, and not done yet. */
export function wrathWaiting(s: BoardState & Pick<GameState, 'wrath'>): string[] {
  const w = s.wrath;
  if (!w) return [];
  return inPlay(s)
    .filter((p) => !w.choices[p.id] && !isAway(s, p.id) && (wrathMarks(s, p.id).length > 0 || wrathHides(s, p.id).length > 0))
    .map((p) => p.id);
}

/** Full rounds until the dragon wakes (1: at the end of this round). Null when it never does. */
export function roundsToWrath(s: Pick<BoardState, 'players' | 'config' | 'turn' | 'status'>): number | null {
  const every = s.config.wrathEveryRounds ?? 0;
  if (every <= 0 || s.status !== 'playing' || !enoughPlayers(s)) return null;
  return every - ((s.turn.round - 1) % every);
}

/** Called when `round` has just ended and the next turn is set up. The turn's clock starts after the reveal. */
export function openWrath(ctx: Ctx, round: number) {
  const s = ctx.state;
  const every = s.config.wrathEveryRounds ?? 0;
  if (every <= 0 || round <= 0 || round % every !== 0 || s.wrath || s.status !== 'playing' || !enoughPlayers(s)) return;
  if (!inTheOpen(s).length) {
    log(ctx, 'The dragon stirs, but finds nobody in the open and goes back to sleep.', 'dragon');
    return;
  }
  const ms = s.config.wrathChoiceMs ?? 0;
  s.wrath = { round, deadline: ms > 0 ? ctx.now + ms + WRATH_LEAD_MS : null, choices: {} };
  s.turn.deadline = null;
  ctx.events.push({ type: 'wrathOpened', round });
  log(ctx, 'The dragon wakes! Everyone secretly marks one rival piece and hides one of their own.', 'dragon');
}

/** One player's secret choice. Returns an error message, or null. */
export function chooseWrath(ctx: Ctx, playerId: string, action: Extract<GameAction, { type: 'wrath' }>): string | null {
  const s = ctx.state;
  const w = s.wrath;
  if (!w) return 'The dragon has already struck.';
  if (s.players.find((p) => p.id === playerId)?.out) return 'You are out of this match.';
  if (w.choices[playerId]) return 'You have already chosen.';
  const marks = wrathMarks(s, playerId);
  const hides = wrathHides(s, playerId);
  if (marks.length ? !marks.some((c) => c.id === action.mark) : action.mark) return 'Mark a rival piece that is out in the open.';
  if (hides.length ? !hides.some((c) => c.id === action.hide) : action.hide) return hides.length ? 'Hide one of your own pieces that is out in the open.' : 'A lone piece in the open cannot hide.';
  w.choices[playerId] = { mark: action.mark ?? null, hide: action.hide ?? null };
  ctx.events.push({ type: 'wrathChosen', playerId });
  strikeWhenReady(ctx);
  return null;
}

/** Strike once nobody is left to wait for. */
export function strikeWhenReady(ctx: Ctx) {
  if (ctx.state.wrath && !wrathWaiting(ctx.state).length) strike(ctx);
}

/** A player left while the dragon was awake: their choice is void, and the rest may be done already. */
export function leaveWrath(ctx: Ctx, playerId: string) {
  const s = ctx.state;
  const w = s.wrath;
  if (!w || s.status !== 'playing') return;
  delete w.choices[playerId];
  for (const c of Object.values(w.choices)) if (c.mark && !s.characters[c.mark]) c.mark = null;
  if (enoughPlayers(s)) return strikeWhenReady(ctx);
  s.wrath = null;
  startClock(ctx, 0);
  log(ctx, 'Too few kingdoms are left, so the dragon goes back to sleep.', 'dragon');
}

/** The waiting turn gets its full time (a short one for a player who is away). */
function startClock(ctx: Ctx, pause: number) {
  const s = ctx.state;
  const full = s.config.turnDurationMs;
  const ms = full > 0 && isAway(s, s.turn.playerId) ? Math.min(full, s.config.awayTurnMs ?? full) : full;
  s.turn.startedAt = ctx.now + pause;
  s.turn.deadline = ms > 0 ? ctx.now + pause + ms : null;
}

/** Reveal every choice and burn the most-marked piece. Whoever did not choose has no say and hides nothing. */
export function strike(ctx: Ctx) {
  const s = ctx.state;
  const w = s.wrath;
  if (!w) return;
  const marks: Record<string, number> = {};
  for (const c of Object.values(w.choices)) if (c.mark) marks[c.mark] = (marks[c.mark] ?? 0) + 1;
  const most = Math.max(0, ...Object.values(marks));
  const top = Object.keys(marks).filter((id) => marks[id] === most);
  const target = top.length === 1 ? s.characters[top[0]] : null;
  const result: WrathResult = { round: w.round, at: ctx.now, choices: w.choices, outcome: !most ? 'none' : 'tie', targetId: target?.id ?? null, node: target?.node ?? null, marks: most, dropped: [] };
  s.wrath = null;
  startClock(ctx, WRATH_REVEAL_MS);
  if (target) {
    if (w.choices[target.owner]?.hide === target.id) {
      result.outcome = 'hidden';
      log(ctx, `The dragon hunts ${charLabel(s, target.id)}, but ${playerName(s, target.owner)} had hidden it. Nobody burns!`, 'dragon', target.owner);
    } else {
      result.outcome = 'burned';
      result.dropped = gemsOf(s, target).map((g) => g.kind);
      log(ctx, `The dragon strikes ${charLabel(s, target.id)} at ${nodeName(s.boardId, target.node)}, marked by ${most === 1 ? 'one rival' : `${most} rivals`}!`, 'dragon', target.owner);
      burn(ctx, 'dragon', target.id, 'wrath');
    }
  } else log(ctx, most ? 'The marks are tied, so the dragon burns nobody.' : 'Nobody was marked, so the dragon goes back to sleep.', 'dragon');
  s.wrathResult = result;
  ctx.events.push({ type: 'wrathStruck', result });
}

/** The reveal is still on everyone's screen: computer players wait. */
export const wrathRevealing = (s: Pick<GameState, 'wrathResult'>, now: number) => !!s.wrathResult && now < s.wrathResult.at + WRATH_REVEAL_MS;

/** What one viewer may see while the dragon is awake. */
export function wrathView(s: GameState, viewerId: string | null): WrathView | null {
  const w = s.wrath;
  if (!w) return null;
  return { round: w.round, deadline: w.deadline, chosen: Object.keys(w.choices), waiting: wrathWaiting(s), mine: (viewerId && w.choices[viewerId]) || null };
}

/** How much a rival would like to see this piece burn: gems it carries, its kingdom's lead, and its progress. */
function worth(s: BoardState, c: Character): number {
  const banked = s.players.find((p) => p.id === c.owner)?.gems.length ?? 0;
  const carried = gemsOf(s, c).length;
  // A piece that carries the kingdom's last gems is the one everybody goes for.
  const winning = s.config.gemsWin && carried > 0 && banked + carried >= s.config.gemsRequired ? 8 : 0;
  return banked * 2 + carried * 4 + c.plates.length * (s.config.gemsWin ? 0.25 : 1.5) + winning;
}

/**
 * Draw one piece, the better ones more often. Always taking the best would make every choice obvious:
 * everyone would mark the leader's best piece, its owner would always hide it, and nothing would burn.
 */
function draw(s: BoardState, list: Character[], bold: number, random: () => number): string | null {
  const weights = list.map((c) => bold + worth(s, c));
  let at = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((at -= weights[i]) < 0) return list[i].id;
  return list[list.length - 1]?.id ?? null;
}

/** Rivals tend to agree on whom to stop (the kingdom in front), but not on which of its pieces. */
function mostWanted(s: BoardState, list: Character[], random: () => number): string | null {
  const threat = (owner: string) => Math.max(...list.filter((c) => c.owner === owner).map((c) => worth(s, c))) + random() * 4;
  const owner = [...new Set(list.map((c) => c.owner))].map((id) => ({ id, n: threat(id) })).sort((a, b) => b.n - a.n)[0]?.id;
  return draw(s, list.filter((c) => c.owner === owner), 1, random);
}

/** A computer player's choice, from its own redacted view. It bluffs: see `draw`. */
export function aiWrath(view: PlayerView, random: () => number = Math.random): GameAction | null {
  const me = view.viewerId;
  if (!me || !view.wrath || view.wrath.mine || !view.wrath.waiting.includes(me)) return null;
  const choice: WrathChoice = {
    mark: mostWanted(view, wrathMarks(view, me), random),
    hide: draw(view, wrathHides(view, me), 3, random),
  };
  return { type: 'wrath', ...choice };
}
