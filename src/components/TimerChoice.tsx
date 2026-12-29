'use client';

import { cardKinds, DEFAULT_CONFIG, LOST_PIECE_RETURN_TURNS, MATCH_PACES, ONLINE_MISSES_PER_PIECE, PHYSICAL_ROUNDS, QUICK_DECK, QUICK_MATCH_MS, onlineTurnMs, type MatchPace } from '@/engine';

const minutes = (ms: number) => ms / 60_000;
export const turnTime = (ms: number) => (ms % 60_000 ? `${ms / 1000} seconds` : `${ms / 60_000} minutes`);
const LABEL: Record<MatchPace, string> = { quick: 'Quick', rounds: `${PHYSICAL_ROUNDS} rounds`, clock: 'Timed', untimed: 'Full match' };
const text = (pace: MatchPace, online: boolean): string => {
  switch (pace) {
    case 'quick':
      return `First to bank all four gems wins. Ends after ${minutes(QUICK_MATCH_MS)} minutes at the latest: then most gems wins. Uses ${cardKinds(QUICK_DECK)} easy cards instead of ${cardKinds(DEFAULT_CONFIG.deck)}.`;
    case 'rounds':
      return `After round ${PHYSICAL_ROUNDS}, most gems wins, then a cut, then shared.`;
    case 'clock':
      return `Ends after ${minutes(DEFAULT_CONFIG.matchDurationMs)} minutes${online ? '' : `, with ${DEFAULT_CONFIG.turnDurationMs / 1000} seconds each turn`}. Most gems wins, then a cut, then shared.`;
    case 'untimed':
      return 'The whole race to the Crown Temple. This can take well over an hour.';
  }
};

/** Pick how long a match lasts. Online, every length also has the turn limit. */
export function TimerChoice({ value, onChange, online = false }: { value: MatchPace; onChange: (p: MatchPace) => void; online?: boolean }) {
  return (
    <fieldset>
      <legend className="font-display mb-2 font-semibold">Match length</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Match length">
        {MATCH_PACES.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={value === p} onClick={() => onChange(p)} className={`btn ${value === p ? 'btn-primary' : 'btn-ghost'}`}>
            {LABEL[p]}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-[#4a5374]">{text(value, online)}</p>
      {online && (
        <p className="mt-1 text-sm text-[#4a5374]">
          Each turn has {turnTime(onlineTurnMs(value))}. A turn that runs out is lost, and every {ONLINE_MISSES_PER_PIECE} lost turns cost that player a piece until they play {LOST_PIECE_RETURN_TURNS} turns in a row.
        </p>
      )}
    </fieldset>
  );
}
