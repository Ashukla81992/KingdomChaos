import type { CardType, DiscoveryType, GemKind } from './types';

/** Every balance number lives here so playtests can tune without touching rules code. */
export interface GameConfig {
  /** Different gem kinds a player must bank (1–4; the first N of Ruby, Sapphire, Emerald, Diamond). */
  gemsRequired: number;
  /** Movement cuts a player must make before their final path opens. */
  cutsRequired: number;
  /** A character must land exactly on the Crown Temple (overshooting moves are not allowed). */
  exactTemple: boolean;
  dieSides: number;
  /** Characters with a dragon companion move max(min, roll - penalty). */
  dragonMovePenalty: number;
  dragonMinMove: number;
  /** Tame succeeds on this roll or higher. Dragon Feast lowers it. */
  tameThreshold: number;
  feastTameThreshold: number;
  /** Dragon Slayer succeeds on this roll or higher. */
  slayThreshold: number;
  /** Monster defeated on this total or higher. */
  monsterThreshold: number;
  /** Dragon Fire reaches a circle this many typical steps in radius around the dragon (straight line, not by road). */
  dragonFireRange: number;
  /** Dragon Fire (an Adventure action) rolls its own attack die: this or more hits. */
  dragonFireHit: number;
  knightBonus: number;
  slowDownMaxSteps: number;
  magicBootsSteps: number;
  handLimit: number;
  /** Gems one character can carry at once. */
  carryLimit: number;
  /** 0 disables the match clock. */
  matchDurationMs: number;
  /** 0 disables the turn clock. */
  turnDurationMs: number;
  /** True: a turn that runs out of time is lost (nothing is rolled or moved for the player). False: the turn is auto-played. */
  timeoutSkips?: boolean;
  /** Every this many missed turns (a total over the match, not in a row) costs the kingdom one piece. 0 or absent turns it off. */
  missesPerLostPiece?: number;
  /** A lost piece comes back to its castle, starting over, once its player takes this many turns in a row. */
  lostPieceReturnTurns?: number;
  /** After this many misses in a row the player counts as away: turns last `awayTurnMs` until they act. 0 or absent turns it off. */
  awayAfterMisses?: number;
  awayTurnMs?: number;
  /** Quick match: the first kingdom to bank every required gem kind wins, without going to the temple. */
  gemsWin?: boolean;
  /** Dragon's Wrath: the dragon wakes after every this many full rounds. 0 or absent turns it off. */
  wrathEveryRounds?: number;
  /** Fewest kingdoms still in the match for the dragon to wake (with two there is only one rival to mark). */
  wrathMinPlayers?: number;
  /** Time everyone has to choose. 0: wait for everyone (several players sharing one screen). */
  wrathChoiceMs?: number;
  /** Revenge: capturing the piece that captured you wins a card for this many of your own turns. 0 or absent turns it off. */
  revengeTurns?: number;
  /** Physical-prototype style round limit. 0 disables it. */
  roundLimit: number;
  /** AI think time between actions. */
  aiActionDelayMs: number;
  /** A disconnected player's turn is auto-resolved after this long. */
  disconnectedTurnMs: number;
  deck: Record<CardType, number>;
  /** Discovery deck: how many of each find (gems name their kind). */
  discoveries: Partial<Record<Exclude<DiscoveryType, 'gem'>, number>> & { gems: Partial<Record<GemKind, number>> };
  /** Spaces a discovered trap sends a character back along the road. */
  discoveryTrapSteps: number;
  /** A natural roll of this value earns one bonus roll (0 disables). */
  extraTurnRoll: number;
  /** At least one movement capture during a move earns one bonus roll. */
  extraTurnOnCut: boolean;
  /** Unused since the Knight charge captures every eligible rival on its route. Kept so old saves load. */
  knightAttackMin: number;
  knightAttackMax: number;
  /** [A1] Pieces a kingdom must get into the Crown Temple to win. */
  finishersToWin: number;
  /** [A2] Royal Guard uses per match. */
  royalGuardPerMatch: number;
  /** Temporary capture protection (Shield, Immunity, Royal Guard) lasts this many opposing movement actions. */
  protectionMoves: number;
  /** [Prototype] Golem fights use the Strike/Guard battle instead of the single encounter roll. */
  golemBattle: boolean;
  /** [Prototype] Battle health marks for the monster and stamina marks for the visiting piece. */
  battleMonsterHp: number;
  battleStamina: number;
  /** [A3] Stone Golem and Cave Spider succeed on this roll or higher (Knight adds `knightBonus`). */
  encounterThreshold: number;
  /** Roaming dungeon monsters (Stone Golem, Cave Spider) act once after every full round. False turns them off. */
  monsterEvents: boolean;
  /** Connected steps a monster reaches, inside the dungeon or out along the Dragon Gate road. */
  monsterRange: number;
  /** Round event die: this or lower and nothing attacks. */
  monsterQuietMax: number;
  /** Round event die: exactly this and a monster climbs out to the Dragon Gate road; between the two, it attacks inside. */
  monsterOutsideRoll: number;
  /** Spaces the Stone Golem pushes its target back. */
  golemPush: number;
  /** Cave Spider web: the webbed piece's next movement allowance is reduced by this (minimum 1). */
  webPenalty: number;
  /** A beaten encounter monster rests for this many full rounds after the round it was beaten in. */
  monsterRestRounds: number;
  /** Hits a monster takes before it is slain for the rest of the match. */
  monsterHearts: number;
  /** Connected steps from a monster's space within which a piece may attack it (Adventure action). */
  monsterAttackRange: number;
  /** Crystal Niche: extra steps on the attuned piece's next move. */
  crystalBoost: number;
  /** Spike Pit: on this roll or higher the falling piece grabs a power card on the way down. */
  spikeTreasure: number;
}

export const DEFAULT_DECK: Record<CardType, number> = {
  build_bridge: 2,
  collapse_bridge: 1,
  dig_tunnel: 2,
  build_road: 2,
  raise_mountain: 1,
  create_river: 1,
  landslide: 2,
  repair: 2,
  shield: 3,
  magic_boots: 3,
  immunity: 2,
  dragon_slayer: 2,
  dragon_feast: 2,
  swap: 2,
  slow_down: 2,
  dragon_roar: 2,
  rescue: 2,
  reveal_discovery: 2,
};

/** Quick matches: eight cards that are easy to learn, instead of eighteen. */
export const QUICK_DECK: Record<CardType, number> = {
  ...(Object.fromEntries(Object.keys(DEFAULT_DECK).map((t) => [t, 0])) as Record<CardType, number>),
  dig_tunnel: 2,
  landslide: 3,
  repair: 3,
  shield: 4,
  magic_boots: 4,
  swap: 3,
  slow_down: 3,
  rescue: 3,
};
/** How many different cards a deck holds. */
export const cardKinds = (deck: Record<CardType, number>) => Object.values(deck).filter((n) => n > 0).length;

export const DEFAULT_CONFIG: GameConfig = {
  gemsRequired: 4,
  cutsRequired: 1,
  exactTemple: true,
  dieSides: 6,
  dragonMovePenalty: 2,
  dragonMinMove: 1,
  tameThreshold: 5,
  feastTameThreshold: 3,
  slayThreshold: 4,
  monsterThreshold: 4,
  dragonFireRange: 3,
  dragonFireHit: 4,
  knightBonus: 1,
  slowDownMaxSteps: 2,
  magicBootsSteps: 2,
  handLimit: 4,
  carryLimit: 2,
  matchDurationMs: 15 * 60_000,
  turnDurationMs: 45_000,
  roundLimit: 0,
  aiActionDelayMs: 900,
  disconnectedTurnMs: 10_000,
  deck: DEFAULT_DECK,
  discoveries: { gems: { ruby: 1, sapphire: 1, emerald: 1, diamond: 1 }, map_card: 2, power_card: 2, special_card: 2, key: 2, trap: 2, route: 3 },
  discoveryTrapSteps: 5,
  extraTurnRoll: 6,
  extraTurnOnCut: true,
  knightAttackMin: 2,
  knightAttackMax: 3,
  finishersToWin: 4,
  royalGuardPerMatch: 1,
  protectionMoves: 2,
  golemBattle: true,
  battleMonsterHp: 3,
  battleStamina: 3,
  encounterThreshold: 4,
  monsterEvents: true,
  monsterRange: 3,
  monsterQuietMax: 3,
  monsterOutsideRoll: 6,
  golemPush: 2,
  webPenalty: 2,
  monsterRestRounds: 1,
  monsterHearts: 2,
  monsterAttackRange: 1,
  crystalBoost: 2,
  spikeTreasure: 4,
  wrathEveryRounds: 0,
  wrathMinPlayers: 3,
  wrathChoiceMs: 15_000,
  revengeTurns: 3,
};

/** Round limit used by the physical prototype (and offered digitally). */
export const PHYSICAL_ROUNDS = 12;

export type MatchPace = 'quick' | 'untimed' | 'clock' | 'rounds';
export const MATCH_PACES: readonly MatchPace[] = ['quick', 'rounds', 'clock', 'untimed'];
export const DEFAULT_PACE: MatchPace = 'quick';
export const isMatchPace = (v: unknown): v is MatchPace => (MATCH_PACES as readonly unknown[]).includes(v);

/** A quick match stops here at the latest; then most gems wins. */
export const QUICK_MATCH_MS = 20 * 60_000;
/** Online: how long each player has for a turn, and how many missed turns cost a piece. */
export const ONLINE_TURN_MS = 2 * 60_000;
export const QUICK_TURN_MS = 45_000;
export const ONLINE_MISSES_PER_PIECE = 5;
/** Online: turns in a row that bring a lost piece back. */
export const LOST_PIECE_RETURN_TURNS = 3;
/** Online: misses in a row that make a player "away", and how long an away player's turn lasts. */
export const AWAY_AFTER_MISSES = 2;
export const AWAY_TURN_MS = 15_000;
export const onlineTurnMs = (pace: MatchPace) => (pace === 'quick' ? QUICK_TURN_MS : ONLINE_TURN_MS);

/** Config overrides for a chosen match length. */
export function paceConfig(pace: MatchPace): Partial<GameConfig> {
  if (pace === 'clock') return {};
  if (pace === 'quick') return { matchDurationMs: QUICK_MATCH_MS, turnDurationMs: 0, roundLimit: 0, gemsWin: true, deck: QUICK_DECK };
  return { matchDurationMs: 0, turnDurationMs: 0, roundLimit: pace === 'rounds' ? PHYSICAL_ROUNDS : 0 };
}

/** The dragon wakes after every third round. */
export const WRATH_EVERY_ROUNDS = 3;
/** On top of the choice time: a moment for the news to reach every player's screen. */
export const WRATH_LEAD_MS = 2_000;
/** How long the reveal is shown before the next turn's clock starts and computer players move. */
export const WRATH_REVEAL_MS = 5_000;

/** The Dragon's Wrath switch. `sharedScreen`: players choose one after another, so there is no countdown. */
export function wrathConfig(on: boolean, sharedScreen = false): Partial<GameConfig> {
  return { wrathEveryRounds: on ? WRATH_EVERY_ROUNDS : 0, wrathChoiceMs: sharedScreen ? 0 : DEFAULT_CONFIG.wrathChoiceMs };
}

/** Online matches: whatever the length, a turn has a time limit so an absent player cannot freeze the others. */
export function onlineConfig(pace: MatchPace): Partial<GameConfig> {
  return {
    ...paceConfig(pace),
    turnDurationMs: onlineTurnMs(pace),
    timeoutSkips: true,
    missesPerLostPiece: ONLINE_MISSES_PER_PIECE,
    lostPieceReturnTurns: LOST_PIECE_RETURN_TURNS,
    awayAfterMisses: AWAY_AFTER_MISSES,
    awayTurnMs: AWAY_TURN_MS,
  };
}

export const ROOM_CONFIG = {
  minPlayers: 2,
  maxPlayers: 4,
  roomCodeLength: 5,
  maxNameLength: 16,
  lobbySeatGraceMs: 60_000,
  hostTransferGraceMs: 8_000,
  emptyRoomTtlMs: 10 * 60_000,
  actionRateLimit: 12,
};
