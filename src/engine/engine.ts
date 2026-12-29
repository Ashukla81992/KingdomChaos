import { bestMove } from './ai';
import { getBoard } from './board';
import { CARDS, attemptTame, canTameHere, cardTargets, targetKey } from './cards';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { nodeName } from './graph';
import { adventureOptions, dragonFireBlock, hasAdventure, legalMoves, movableCharacters, noMoveReason } from './queries';
import { CARD_INFO } from './rulesText';
import { attackableMonsters, attackMonster, damageMonster, fireableMonsters, initialMonsters, monsterPhase, monstersOf } from './dungeon';
import { applyBattle } from './battle';
import { movesLabel, protectionMoves, tickWards, WARD_NAMES } from './protection';
import { applyPower, expireTrades, OFF_TURN_ACTIONS, POWER_ACTIONS, type PowerAction } from './powers';
import {
  CARD_CATEGORY,
  handsFree,
  burn,
  canArrive,
  charLabel,
  companionOf,
  drawDiscovery,
  drawCard,
  checkGemsWin,
  finishGame,
  isCompanion,
  losePiece,
  newCharacter,
  turnTaken,
  putOut,
  log,
  newGem,
  neededGems,
  playerName,
  playerOf,
  relocate,
  retreat,
  roll,
  walk,
  type Ctx,
} from './rules';
import { isAway } from './victory';
import { noteMoments } from './moments';
import { chooseWrath, leaveWrath, openWrath, strike } from './wrath';
import { randomInt, shuffle } from './rng';
import {
  CHARACTER_KINDS,
  GEM_KINDS,
  type ActionEnvelope,
  type ActionResult,
  type BoardDef,
  type CardInstance,
  type CardType,
  type Character,
  type Discovery,
  type DiscoveryType,
  type GameState,
  type PlayerState,
  type PlayerStats,
} from './types';

export interface NewPlayer {
  id: string;
  name: string;
  isAI?: boolean;
}

export interface CreateGameOptions {
  players: NewPlayer[];
  seed: number;
  now: number;
  config?: Partial<GameConfig>;
  boardId?: string;
  /** Index of the first player; random when omitted. */
  firstPlayer?: number;
}

function structureTokens(board: BoardDef): Record<string, boolean> {
  const gates: Record<string, boolean> = {};
  for (const ed of board.edges) if (ed.kind === 'buildable' && ed.gate && !(ed.gate in gates)) gates[ed.gate] = !!ed.startsOpen;
  return gates;
}

export const emptyStats = (): PlayerStats => ({
  turns: 0,
  timeouts: 0,
  cardsPlayed: 0,
  defeated: 0,
  gemsBanked: 0,
  gemsPicked: 0,
  cuts: 0,
  laps: 0,
  traps: 0,
  shortcuts: 0,
  vehicleTrips: 0,
  discoveries: 0,
  dungeonVisits: 0,
  tameAttempts: 0,
  tames: 0,
  dragonFires: 0,
  slayAttempts: 0,
  slays: 0,
});

export function createGame(opts: CreateGameOptions): GameState {
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    ...opts.config,
    deck: { ...DEFAULT_CONFIG.deck, ...opts.config?.deck },
    discoveries: { ...DEFAULT_CONFIG.discoveries, ...opts.config?.discoveries },
  };
  const boardId = opts.boardId ?? 'crownquest';
  const { board } = getBoard(boardId);
  const seats = board.seatOrder[opts.players.length];
  if (!seats) throw new Error(`Unsupported player count ${opts.players.length}`);

  const players: PlayerState[] = opts.players.map((p, i) => ({
    id: p.id,
    name: p.name,
    seat: seats[i],
    castle: board.houses[seats[i]].castle,
    isAI: !!p.isAI,
    gems: [],
    bank: { ruby: 0, sapphire: 0, emerald: 0, diamond: 0 },
    cut: false,
    royalGuardUsed: false,
    slowed: false,
    keys: 0,
  }));

  const characters: Record<string, Character> = {};
  for (const p of players) {
    for (const kind of CHARACTER_KINDS) {
      const ch = newCharacter(p, kind);
      characters[ch.id] = ch;
    }
  }

  const state: GameState = {
    boardId,
    config,
    version: 0,
    status: 'playing',
    players,
    characters,
    gems: [],
    dragon: { state: 'guarding', node: board.dragonHome, companion: null, recoverUntilTurn: 0, releasedBy: null },
    bridges: structureTokens(board),
    transforms: {},
    blocks: [],
    vehicles: { boat: board.docks[0], plane: board.airfields[0] },
    turn: { playerId: players[0].id, number: 0, round: 0, moveDone: false, adventureDone: false, move: null, witchPortalUsed: false, acted: false, extra: null, bonus: false, rolls: 0, moved: [], diplomacyUsed: false, startedAt: opts.now, deadline: null },
    startedAt: opts.now,
    endsAt: config.matchDurationMs > 0 ? opts.now + config.matchDurationMs : null,
    result: null,
    log: [],
    lastEvents: [],
    stats: Object.fromEntries(players.map((p) => [p.id, emptyStats()])),
    hands: Object.fromEntries(players.map((p) => [p.id, [] as CardInstance[]])),
    deck: [],
    discard: [],
    discoveries: [],
    discoveryDiscard: [],
    trades: [],
    tradeCounter: 0,
    rngState: opts.seed | 0,
    logCounter: 0,
    cardCounter: 0,
    gemCounter: 0,
    forcedRolls: [],
    monsters: initialMonsters(boardId),
    monsterRound: 0,
    shortcutsOpen: {},
  };

  const deck: CardInstance[] = [];
  for (const [type, count] of Object.entries(config.deck) as [CardType, number][]) for (let i = 0; i < count; i++) deck.push({ id: `k${++state.cardCounter}`, type });
  state.deck = shuffle(state, deck);
  // Opening hands: one card from each category (never Dragon Slayer, which needs a specific setup).
  for (const p of players) {
    for (const cat of ['map', 'power', 'special'] as const) {
      const idx = state.deck.findIndex((c) => CARD_CATEGORY[c.type] === cat && c.type !== 'dragon_slayer');
      if (idx >= 0) state.hands[p.id].push(state.deck.splice(idx, 1)[0]);
    }
  }

  const finds: Discovery[] = [];
  let n = 0;
  for (const [kind, count] of Object.entries(config.discoveries.gems)) for (let i = 0; i < (count ?? 0); i++) finds.push({ id: `x${++n}`, type: 'gem', gem: kind as Discovery['gem'] });
  for (const [type, count] of Object.entries(config.discoveries)) {
    if (type === 'gems') continue;
    for (let i = 0; i < (count as number); i++) finds.push({ id: `x${++n}`, type: type as DiscoveryType });
  }
  state.discoveries = shuffle(state, finds);

  const ctx: Ctx = { state, events: [], now: opts.now };
  const first = opts.firstPlayer ?? randomInt(state, players.length);
  // Seats ascend clockwise around the island, so rotating keeps turn order clockwise.
  state.players = [...players.slice(first), ...players.slice(0, first)];
  log(ctx, `${['Two', 'Three', 'Four'][players.length - 2] ?? 'The'} houses race for the Crown. ${config.gemsWin ? 'Be the first to bank all four gems at your gate to win!' : 'Bank four different gems, make a cut, touch all four house plates with one piece, then take your Royal Path to the Crown Temple!'}`, 'system');
  startTurn(ctx, state.players[0].id, true);
  state.lastEvents = ctx.events;
  return state;
}

function startTurn(ctx: Ctx, playerId: string, newRound: boolean) {
  const s = ctx.state;
  const number = s.turn.number + 1;
  const round = newRound ? s.turn.round + 1 : s.turn.round;
  // Nobody waits long for a player who has gone: their turns are short until they act again.
  const full = s.config.turnDurationMs;
  const turnMs = full > 0 && isAway(s, playerId) ? Math.min(full, s.config.awayTurnMs ?? full) : full;
  s.turn = {
    playerId,
    number,
    round,
    moveDone: false,
    adventureDone: false,
    move: null,
    witchPortalUsed: false,
    acted: false,
    extra: null,
    bonus: false,
    rolls: 0,
    moved: [],
    diplomacyUsed: false,
    startedAt: ctx.now,
    deadline: turnMs > 0 ? ctx.now + turnMs : null,
  };
  if (s.config.roundLimit > 0 && s.turn.round > s.config.roundLimit) {
    log(ctx, `Round ${s.config.roundLimit} is complete.`, 'system');
    finishGame(ctx, 'rounds');
    return;
  }
  s.stats[playerId].turns++;
  const me = playerOf(s, playerId);
  if (me.grudge && s.stats[playerId].turns > me.grudge.until) me.grudge = null;
  // Shields, Immunity and Royal Guard no longer end when their owner's turn starts: they count down
  // opposing movement actions instead (see protection.ts and `afterMovement`).
  if (s.dragon.releasedBy === playerId) s.dragon.releasedBy = null;
  if (s.dragon.state === 'recovering' && number > s.dragon.recoverUntilTurn) {
    s.dragon = { state: 'guarding', node: getBoard(s.boardId).board.dragonHome, companion: null, recoverUntilTurn: 0, releasedBy: null };
    ctx.events.push({ type: 'dragonRecovered' });
    log(ctx, 'The dragon has recovered and guards its lair again.', 'dragon');
  }
  ctx.events.push({ type: 'turnStarted', playerId, turn: number });
}

/** End the turn, or grant a same-turn bonus roll when one is pending. */
function finishTurn(ctx: Ctx, missed = false) {
  const s = ctx.state;
  if (s.status !== 'playing') return;
  if (s.battle) applyBattle(ctx, s.battle.playerId, 'retreat');
  if (s.turn.extra) {
    log(ctx, `${playerName(s, s.turn.playerId)} takes a bonus roll.`, 'good', s.turn.playerId);
    s.turn.moveDone = false;
    s.turn.move = null;
    s.turn.bonus = true;
    s.turn.extra = null;
    return;
  }
  const prev = s.turn.playerId;
  if (!missed) turnTaken(ctx, prev);
  expireTrades(ctx, prev);
  // The next kingdom still in the match. Passing the last seat ends a full round (bonus rolls never reach here).
  let next = s.players.findIndex((p) => p.id === prev);
  let newRound = false;
  do {
    next = (next + 1) % s.players.length;
    if (next === 0) newRound = true;
  } while (s.players[next].out && s.players[next].id !== prev);
  // The dungeon's monsters act once per round.
  const round = s.turn.round;
  if (newRound) monsterPhase(ctx, round);
  if (s.status !== 'playing') return;
  startTurn(ctx, s.players[next].id, newRound);
  // Every few rounds the dragon wakes before the new round's first turn.
  if (newRound) openWrath(ctx, round);
}

/**
 * A movement action by `moverOwner` has fully resolved (captures were checked with every ward still
 * up): rival wards count it, and those on their last count expire now.
 */
function afterMovement(ctx: Ctx, moverOwner: string) {
  const s = ctx.state;
  for (const e of tickWards(s, moverOwner)) {
    ctx.events.push(e);
    if (e.type === 'protectionEnded') log(ctx, `${charLabel(s, e.characterId)}'s ${WARD_NAMES[e.ward]} has expired (${movesLabel(protectionMoves(s))} passed). It can be captured again.`, 'info', s.characters[e.characterId].owner);
  }
}

/** Grant at most one bonus roll for this roll (a 6 plus any number of captures is still one). */
function earnExtra(ctx: Ctx, reason: 'six' | 'capture' | 'temple') {
  const t = ctx.state.turn;
  if (t.extra) return;
  t.extra = reason;
  ctx.events.push({ type: 'extraTurn', playerId: t.playerId, reason });
  log(ctx, `${playerName(ctx.state, t.playerId)} earns a bonus roll (${reason === 'six' ? 'rolled a 6' : reason === 'temple' ? 'reached the Crown Temple' : 'made a cut'}).`, 'good', t.playerId);
}

/** End the turn once both actions are used; skip an Adventure action that has no legal option. */
function autoAdvance(ctx: Ctx) {
  const s = ctx.state;
  checkGemsWin(ctx);
  if (s.status !== 'playing') return;
  // An open battle keeps the turn going until it ends.
  if (s.battle) return;
  const pid = s.turn.playerId;
  if (s.turn.moveDone && !s.turn.adventureDone && !hasAdventure(s, pid, s.hands[pid])) {
    s.turn.adventureDone = true;
    log(ctx, 'No adventure action is available.', 'info', pid);
  }
  if (s.turn.moveDone && s.turn.adventureDone) finishTurn(ctx);
}

function fail(error: string): ActionResult {
  return { ok: false, error };
}

/** Validate and apply one player action. Never mutates the input state. */
export function applyAction(state: GameState, envelope: ActionEnvelope, now: number): ActionResult {
  if (state.status !== 'playing') return fail('The match is over.');
  if (state.endsAt !== null && now >= state.endsAt) return fail('The match timer has expired.');
  if (envelope.version !== undefined && envelope.version !== state.version) return fail('That action is out of date — the board changed. Try again.');
  const { playerId, action } = envelope;
  if (!state.players.some((p) => p.id === playerId)) return fail('You are not part of this match.');
  if (action.type === 'wrath') {
    const s = structuredClone(state);
    const ctx: Ctx = { state: s, events: [], now };
    const error = chooseWrath(ctx, playerId, action);
    if (error) return fail(error);
    playerOf(s, playerId).missedInRow = 0;
    return done(s, ctx);
  }
  if (state.wrath) return fail('The dragon is awake! Everyone chooses first.');
  const offTurn = (OFF_TURN_ACTIONS as string[]).includes(action.type);
  if (state.turn.playerId !== playerId && !offTurn) return fail('It is not your turn.');

  const s = structuredClone(state);
  const ctx: Ctx = { state: s, events: [], now };
  const t = s.turn;
  const cfg = s.config;
  const { nodes, board } = getBoard(s.boardId);
  const mine = (id: string | undefined) => {
    const c = id ? s.characters[id] : undefined;
    return c && c.owner === playerId ? c : null;
  };
  // Doing anything shows the player is back, and gives this turn its full time again.
  const actor = playerOf(s, playerId);
  if (actor.missedInRow) {
    if (t.playerId === playerId && t.deadline !== null && isAway(s, playerId)) t.deadline = Math.max(t.deadline, t.startedAt + cfg.turnDurationMs);
    actor.missedInRow = 0;
  }
  const adventure = () => {
    t.adventureDone = true;
    t.acted = true;
  };
  if (s.battle && action.type !== 'battle' && !offTurn) return fail('Finish the battle first: Strike, Guard or Retreat.');
  if (action.type === 'battle') {
    if (!s.battle) return fail('There is no battle to fight.');
    if (!['strike', 'guard', 'retreat'].includes(action.choice)) return fail('Choose Strike, Guard or Retreat.');
    const error = applyBattle(ctx, playerId, action.choice);
    if (error) return fail(error);
    autoAdvance(ctx);
    return done(s, ctx);
  }
  if ((POWER_ACTIONS as string[]).includes(action.type)) {
    const error = applyPower(ctx, playerId, action as PowerAction);
    if (error) return fail(error);
    if (offTurn) checkGemsWin(ctx);
    else autoAdvance(ctx);
    return done(s, ctx);
  }
  if (action.type !== 'release' && action.type !== 'roll' && action.type !== 'move' && action.type !== 'skipMove' && action.type !== 'skipAdventure' && t.adventureDone)
    return fail('You already used your adventure action this turn.');

  switch (action.type) {
    case 'release': {
      if (t.acted) return fail('Release your dragon at the start of your turn, before any other action.');
      const comp = companionOf(s, playerId);
      if (!comp) return fail('You do not have a dragon companion.');
      s.dragon = { ...s.dragon, state: 'wild', node: comp.node, companion: null, releasedBy: playerId };
      ctx.events.push({ type: 'dragonReleased', playerId });
      log(ctx, `${playerName(s, playerId)} releases the dragon — it runs wild at ${nodeName(s.boardId, comp.node)}.`, 'dragon', playerId);
      return done(s, ctx);
    }
    case 'roll': {
      if (t.moveDone) return fail('You already moved this turn.');
      if (t.move) return fail('You already rolled — choose a glowing piece.');
      const value = roll(s);
      const player = playerOf(s, playerId);
      t.move = { roll: value, slowed: player.slowed };
      player.slowed = false;
      t.acted = true;
      t.rolls++;
      let steps = value;
      let penalty: 'dragon' | 'slowed' | null = null;
      if (t.move.slowed && steps > cfg.slowDownMaxSteps) {
        steps = cfg.slowDownMaxSteps;
        penalty = 'slowed';
      }
      ctx.events.push({ type: 'rolled', playerId, value, steps, penalty, bonus: t.bonus });
      log(ctx, `${playerName(s, playerId)} rolled ${value}${t.move.slowed ? ` (slowed: at most ${cfg.slowDownMaxSteps})` : ''}${t.bonus ? ' (bonus)' : ''}.`, 'info', playerId);
      if (cfg.extraTurnRoll > 0 && value === cfg.extraTurnRoll) earnExtra(ctx, 'six');
      if (movableCharacters(s).length === 0) {
        t.moveDone = true;
        ctx.events.push({ type: 'noMove', playerId, steps });
        log(ctx, `${noMoveReason(s, playerId)} Movement skipped.`, 'info', playerId);
      }
      break;
    }
    case 'move': {
      if (t.moveDone) return fail('You already moved this turn.');
      if (!t.move) return fail('Roll the die first.');
      const ch = mine(action.characterId);
      if (!ch || ch.finished) return fail('Choose one of your own pieces.');
      if (!Array.isArray(action.path) || action.path.length < 2 || action.path[0] !== ch.node) return fail('That route does not start where the piece stands.');
      const key = action.path.join('>');
      const option = legalMoves(s, ch.id).find((m) => m.path.join('>') === key);
      if (!option) return fail('That route is not legal any more (a piece, the dragon or a road changed). Pick a glowing space.');
      // A Knight charge captures every eligible rival on the route (any `attack` list sent by an older client is ignored).
      const attack = option.routeTargets.length ? option.routeTargets : undefined;
      if (option.witchPortal) t.witchPortalUsed = true;
      t.moveDone = true;
      t.acted = true;
      t.moved = [...t.moved, ch.id];
      ctx.events.push({ type: 'moved', characterId: ch.id, path: option.path });
      log(ctx, `${charLabel(s, ch.id)} moves to ${nodeName(s.boardId, option.path[option.path.length - 1])}${option.witchPortal ? ' (free portal hop)' : ''}.`, 'info', playerId);
      ch.webbed = false;
      ch.boosted = false;
      walk(ctx, ch, option, action.discardCardId, attack);
      if (cfg.extraTurnOnCut && ctx.events.some((e) => e.type === 'cut' && e.characterId === ch.id)) earnExtra(ctx, 'capture');
      // Reaching the Crown Temple earns a bonus roll (still one per roll) as well as the card drawn on entry.
      if (s.status === 'playing' && ctx.events.some((e) => e.type === 'finished' && e.characterId === ch.id)) earnExtra(ctx, 'temple');
      afterMovement(ctx, playerId);
      break;
    }
    case 'skipMove': {
      if (t.moveDone) return fail('You already moved this turn.');
      if (t.move && movableCharacters(s).length > 0) return fail('You have a legal move — every roll must be used when possible.');
      t.moveDone = true;
      t.acted = true;
      if (t.move) {
        const steps = t.move.slowed ? Math.min(t.move.roll, cfg.slowDownMaxSteps) : t.move.roll;
        ctx.events.push({ type: 'noMove', playerId, steps });
      }
      log(ctx, `${playerName(s, playerId)} skips their move.`, 'info', playerId);
      break;
    }
    case 'skipAdventure': {
      if (t.adventureDone) return fail('You already used your adventure action this turn.');
      adventure();
      log(ctx, `${playerName(s, playerId)} ends their adventure for this turn.`, 'info', playerId);
      break;
    }
    case 'enterDungeon':
    case 'leaveDungeon': {
      const ch = mine(action.characterId);
      const enter = action.type === 'enterDungeon';
      const tr = board.transitions.find((x) => (enter ? x.island : x.dungeon) === ch?.node);
      if (!ch || !tr) return fail(enter ? 'Stand on the Dragon Gate to enter the dungeon.' : 'Stand at the Dungeon Entrance to leave.');
      const to = enter ? tr.dungeon : tr.island;
      if (!canArrive(s, to, ch.id)) return fail(`${nodeName(s.boardId, to)} is occupied.`);
      adventure();
      if (enter) s.stats[playerId].dungeonVisits++;
      log(ctx, `${charLabel(s, ch.id)} ${enter ? 'descends into the dungeon' : 'climbs back out to the island'}.`, 'info', playerId);
      relocate(ctx, ch, to, 'dungeon');
      break;
    }
    case 'dig': {
      const ch = mine(action.characterId);
      const node = ch ? nodes[ch.node] : undefined;
      if (!ch || !node?.dig) return fail('Stand on a dig site to dig.');
      if (node.type === 'gemChamber') {
        if (!handsFree(s, ch)) return fail('Hands full — bank the gems you carry first.');
        const kind = action.gem;
        if (!kind || !GEM_KINDS.includes(kind) || !neededGems(s, playerId).includes(kind)) return fail('Choose a gem your kingdom still needs.');
        adventure();
        newGem(ctx, ch, kind, node.name);
        break;
      }
      if (node.type === 'vault') {
        // The Old Vault's hoard: a power card plus a discovery whose traps are disarmed. Once per visit.
        if (ch.roomsUsed?.includes(ch.node)) return fail('This piece already looted the Old Vault on this visit. Leave the dungeon and come back.');
        adventure();
        ch.roomsUsed = [...(ch.roomsUsed ?? []), ch.node];
        log(ctx, `${charLabel(s, ch.id)} opens the Old Vault's hoard…`, 'good', playerId);
        drawCard(ctx, playerId, { category: 'power', discardCardId: action.discardCardId });
        drawDiscovery(ctx, ch, action.discardCardId, { disarm: true });
        break;
      }
      adventure();
      log(ctx, `${charLabel(s, ch.id)} digs at ${node.name}…`, 'info', playerId);
      drawDiscovery(ctx, ch, action.discardCardId);
      break;
    }
    case 'explore': {
      const ch = mine(action.characterId);
      const node = ch ? nodes[ch.node] : undefined;
      if (!ch || !node || (node.id !== 'd-ruins' && node.id !== 'd-safe-crystal')) return fail('Explore in the Fallen Ruins or the Crystal Niche.');
      if (ch.roomsUsed?.includes(node.id)) return fail(`This piece already used ${node.name} on this visit. Leave the dungeon and come back.`);
      adventure();
      ch.roomsUsed = [...(ch.roomsUsed ?? []), node.id];
      if (node.id === 'd-ruins') {
        log(ctx, `${charLabel(s, ch.id)} searches the Fallen Ruins and finds an old road map.`, 'good', playerId);
        drawCard(ctx, playerId, { category: 'map' });
      } else {
        ch.boosted = true;
        ch.webbed = false;
        log(ctx, `${charLabel(s, ch.id)} attunes to the crystals: webs fall away and their next move is ${cfg.crystalBoost ?? 2} longer.`, 'good', playerId);
      }
      break;
    }
    case 'fightMonster': {
      const ch = mine(action.characterId);
      if (!ch || nodes[ch.node].type !== 'monster') return fail('Fight the monster in the Monster Den.');
      if (ch.beatMonster) return fail('You already beat the monster on this visit.');
      adventure();
      const value = roll(s);
      const total = value + (ch.kind === 'knight' ? cfg.knightBonus : 0);
      const success = total >= cfg.monsterThreshold;
      ctx.events.push({ type: 'monster', characterId: ch.id, roll: value, total, success });
      if (success) {
        ch.beatMonster = true;
        playerOf(s, playerId).keys++;
        log(ctx, `${charLabel(s, ch.id)} rolls ${total} and beats the monster! The Vault Door opens for this visit, and the Den Beast drops a dungeon key.`, 'good', playerId);
      } else {
        log(ctx, `${charLabel(s, ch.id)} rolls ${total} — the monster drives them back.`, 'bad', playerId);
        retreat(ctx, ch);
      }
      break;
    }
    case 'tame': {
      const ch = mine(action.characterId);
      if (!ch || !canTameHere(s, playerId, ch.id)) return fail('Stand with a guarding or wild dragon (and have no dragon already) to tame it.');
      adventure();
      attemptTame(ctx, playerId, ch.id, cfg.tameThreshold);
      break;
    }
    case 'dragonFire': {
      // The dragon's own power: no card. It spends the Adventure action, then a separate attack die decides it.
      const comp = companionOf(s, playerId);
      if (!comp) return fail('You need a dragon companion.');
      const need = cfg.dragonFireHit ?? 4;
      if (action.monster) {
        // Dragon Fire also scorches a dungeon monster in range: a hit takes one of its hearts.
        const m = fireableMonsters(s, comp.id).find((x) => x.id === action.monster);
        if (!m) return fail('That monster is out of range, resting or already slain.');
        adventure();
        const value = roll(s);
        s.stats[playerId].dragonFires++;
        if (value < need) {
          ctx.events.push({ type: 'monsterHit', monster: m.id, characterId: comp.id, how: 'fire', roll: value, total: value, hit: false, hp: m.hp ?? cfg.monsterHearts ?? 2, slain: false });
          log(ctx, `${charLabel(s, comp.id)}'s dragon breathes fire at the ${m.name}: attack die ${value} (needed ${need}+) — it misses.`, 'dragon', playerId);
          break;
        }
        log(ctx, `${charLabel(s, comp.id)}'s dragon breathes fire at the ${m.name}: attack die ${value} — a hit!`, 'dragon', playerId);
        damageMonster(ctx, m.id, comp, 'fire', value, value);
        break;
      }
      const targetId = action.targetId ?? '';
      const blocked = dragonFireBlock(s, playerId, targetId);
      if (blocked) return fail(blocked);
      adventure();
      const value = roll(s);
      const hit = value >= need;
      s.stats[playerId].dragonFires++;
      ctx.events.push({ type: 'dragonFire', characterId: comp.id, targetId, roll: value, hit, from: comp.node, at: s.characters[targetId].node });
      if (!hit) {
        log(ctx, `${charLabel(s, comp.id)}'s dragon breathes fire at ${charLabel(s, targetId)}: attack die ${value} (needed ${need}+) — it misses.`, 'dragon', playerId);
        break;
      }
      log(ctx, `${charLabel(s, comp.id)}'s dragon breathes fire at ${charLabel(s, targetId)}: attack die ${value} — a hit!`, 'dragon', playerId);
      burn(ctx, comp.id, targetId);
      break;
    }
    case 'attackMonster': {
      const ch = mine(action.characterId);
      if (!ch || ch.finished) return fail('Choose one of your own pieces.');
      const m = monstersOf(s).find((x) => x.id === action.monster);
      if (!m) return fail('There is no such monster.');
      if (m.slain) return fail(`The ${m.name} is already slain.`);
      if (!attackableMonsters(s, ch.id).some((x) => x.id === m.id))
        return fail(`Stand within ${cfg.monsterAttackRange ?? 1} step of the ${m.name} to attack it (and it must not be resting).`);
      adventure();
      attackMonster(ctx, ch, m.id);
      break;
    }
    case 'sail':
    case 'fly': {
      const ch = mine(action.characterId);
      if (!ch) return fail('Choose one of your pieces.');
      if (isCompanion(s, ch.id)) return fail('The dragon will not ride a boat or a plane.');
      const boat = action.type === 'sail';
      const stops = boat ? board.docks : board.airfields;
      const at = boat ? s.vehicles.boat : s.vehicles.plane;
      if (ch.node !== at) return fail(boat ? 'The boat is not at your dock.' : 'The plane is not at your airfield.');
      const to = boat ? stops.find((d) => d !== at)! : action.type === 'fly' ? action.to : '';
      if (!stops.includes(to) || to === at) return fail('Choose another airfield.');
      if (!canArrive(s, to, ch.id)) return fail(`${nodeName(s.boardId, to)} is occupied.`);
      // The plane burns one card as fuel; the boat is free (it only goes to the other dock and waits there).
      let fuel: string | null = null;
      if (!boat) {
        const hand = s.hands[playerId];
        const idx = action.type === 'fly' && action.fuelCardId ? hand.findIndex((c) => c.id === action.fuelCardId) : 0;
        if (!hand.length || idx < 0) return fail('The plane needs fuel: discard one card from your hand to fly.');
        const [card] = hand.splice(idx, 1);
        s.discard.push(card);
        fuel = CARD_INFO[card.type].name;
      }
      adventure();
      s.vehicles = boat ? { ...s.vehicles, boat: to } : { ...s.vehicles, plane: to };
      s.stats[playerId].vehicleTrips++;
      log(ctx, `${charLabel(s, ch.id)} ${boat ? 'sails' : 'flies'} to ${nodeName(s.boardId, to)}${fuel ? `, burning ${fuel} as fuel` : ''}.`, 'info', playerId);
      relocate(ctx, ch, to, boat ? 'boat' : 'plane');
      break;
    }
    case 'playCard': {
      const hand = s.hands[playerId];
      const idx = hand.findIndex((c) => c.id === action.cardId);
      if (idx < 0) return fail('That card is not in your hand.');
      const card = hand[idx];
      const key = targetKey(action.target);
      if (!cardTargets(s, playerId, card.type).some((x) => targetKey(x) === key)) return fail(`${CARD_INFO[card.type].name}: that target is not allowed (it may have just changed).`);
      hand.splice(idx, 1);
      s.discard.push(card);
      s.stats[playerId].cardsPlayed++;
      adventure();
      ctx.events.push({ type: 'cardPlayed', playerId, card: card.type });
      log(ctx, `${playerName(s, playerId)} plays ${CARD_INFO[card.type].name}.`, 'info', playerId);
      CARDS[card.type].apply(ctx, playerId, action.target, action.discardCardId);
      break;
    }
    default:
      return fail('Unknown action.');
  }
  autoAdvance(ctx);
  return done(s, ctx, state.turn.number);
}

function done(s: GameState, ctx: Ctx, turn = s.turn.number): ActionResult {
  noteMoments(ctx, turn);
  s.version++;
  s.lastEvents = ctx.events;
  if (ctx.events.length) s.eventSeq = (s.eventSeq ?? 0) + 1;
  return { ok: true, state: s, events: ctx.events };
}

/** End the current player's turn explicitly (the "End turn" button): skips what is left. */
export function endTurn(state: GameState, playerId: string, now: number): ActionResult {
  return applyAction(state, { playerId, action: { type: 'skipAdventure' } }, now);
}

/** A player leaves the match for good: their pieces come off the board and, if it was their turn, play passes on. */
export function forfeit(state: GameState, playerId: string, now: number): ActionResult {
  if (state.status !== 'playing') return fail('The match is over.');
  const leaving = state.players.find((p) => p.id === playerId);
  if (!leaving) return fail('You are not part of this match.');
  if (leaving.out) return fail('You already left this match.');
  const s = structuredClone(state);
  const ctx: Ctx = { state: s, events: [], now };
  const onTurn = s.turn.playerId === playerId;
  if (s.battle?.playerId === playerId) applyBattle(ctx, playerId, 'retreat');
  s.trades = (s.trades ?? []).filter((t) => t.from !== playerId && t.to !== playerId);
  putOut(ctx, playerId, 'left');
  if (onTurn) {
    s.turn.extra = null;
    finishTurn(ctx);
  }
  leaveWrath(ctx, playerId);
  return done(s, ctx);
}

/** The clock ran out on a player's turn: nothing is rolled or moved for them. Enough missed turns cost a piece. */
function missTurn(state: GameState, now: number): ActionResult {
  const s = structuredClone(state);
  const ctx: Ctx = { state: s, events: [], now };
  const p = playerOf(s, s.turn.playerId);
  s.stats[p.id].timeouts++;
  if (s.battle) applyBattle(ctx, s.battle.playerId, 'retreat');
  // Somebody who already moved only forgot to press End turn: that is not a missed turn.
  const played = s.turn.moveDone || s.turn.moved.length > 0;
  if (!played) p.playedInRow = 0;
  if (played) log(ctx, `${p.name} ran out of time, so the turn ends.`, 'system', p.id);
  else {
    p.missed = (p.missed ?? 0) + 1;
    p.missedInRow = (p.missedInRow ?? 0) + 1;
    const limit = s.config.missesPerLostPiece ?? 0;
    ctx.events.push({ type: 'turnMissed', playerId: p.id, missed: p.missed, limit });
    log(ctx, `${p.name} ran out of time and loses the turn (${p.missed} missed${limit ? `; every ${limit} cost a piece` : ''}).`, 'bad', p.id);
    if (limit > 0 && p.missed % limit === 0) losePiece(ctx, p.id);
  }
  s.turn.extra = null;
  finishTurn(ctx, !played);
  return done(s, ctx);
}

/**
 * Turn timer ran out (or a disconnected player's turn is auto-resolved): an unrolled die is rolled,
 * a rolled move is completed with the AI's choice, and the adventure action is skipped.
 */
export function forceTimeout(state: GameState, now: number): ActionResult {
  if (state.status !== 'playing') return fail('The match is over.');
  if (state.wrath) return fail('The dragon is awake! Everyone chooses first.');
  if (state.config.timeoutSkips && !state.players.find((p) => p.id === state.turn.playerId)?.isAI) return missTurn(state, now);
  const s = structuredClone(state);
  const ctx: Ctx = { state: s, events: [], now };
  const pid = s.turn.playerId;
  s.stats[pid].timeouts++;
  log(ctx, `${playerName(s, pid)} ran out of time.`, 'system', pid);
  if (s.battle) applyBattle(ctx, s.battle.playerId, 'retreat');
  if (!s.turn.moveDone) {
    if (!s.turn.move) {
      const value = roll(s);
      s.turn.move = { roll: value, slowed: playerOf(s, pid).slowed };
      playerOf(s, pid).slowed = false;
      ctx.events.push({ type: 'rolled', playerId: pid, value });
      log(ctx, `${playerName(s, pid)} rolled ${value}.`, 'info', pid);
    }
    const pick = bestMove(s, movableCharacters(s));
    if (pick) {
      const ch = s.characters[pick.characterId];
      if (pick.option.witchPortal) s.turn.witchPortalUsed = true;
      s.turn.moveDone = true;
      s.turn.moved = [...s.turn.moved, ch.id];
      ctx.events.push({ type: 'moved', characterId: ch.id, path: pick.option.path });
      ch.webbed = false;
      ch.boosted = false;
      const autoAttack = pick.option.routeTargets.length ? pick.option.routeTargets : undefined;
      walk(ctx, ch, pick.option, undefined, autoAttack);
      afterMovement(ctx, pid);
      checkGemsWin(ctx);
      // The clock ran out: a battle the auto-move started ends in a retreat.
      if (s.battle) applyBattle(ctx, s.battle.playerId, 'retreat');
    }
  }
  if (s.status === 'playing') {
    s.turn.moveDone = true;
    s.turn.adventureDone = true;
    if (s.turn.extra) log(ctx, `The extra turn is lost to the clock.`, 'info', pid);
    s.turn.extra = null;
    finishTurn(ctx);
  }
  return done(s, ctx);
}

/** Check clocks. Returns a new state when something happened, else null. */
export function tick(state: GameState, now: number): ActionResult | null {
  if (state.status !== 'playing') return null;
  if (state.endsAt !== null && now >= state.endsAt) {
    const s = structuredClone(state);
    const ctx: Ctx = { state: s, events: [], now };
    log(ctx, 'Time is up!', 'system');
    finishGame(ctx, 'timer');
    return done(s, ctx);
  }
  if (state.wrath) {
    if (state.wrath.deadline === null || now < state.wrath.deadline) return null;
    const s = structuredClone(state);
    const ctx: Ctx = { state: s, events: [], now };
    strike(ctx);
    return done(s, ctx);
  }
  if (state.turn.deadline !== null && now >= state.turn.deadline) return forceTimeout(state, now);
  return null;
}

/** Everything the current player can do right now (for prompts and the AI). */
export function availableAdventure(state: GameState) {
  return adventureOptions(state, state.turn.playerId, state.hands[state.turn.playerId]);
}
