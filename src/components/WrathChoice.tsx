'use client';

import { Flame } from 'lucide-react';
import { DEFAULT_CONFIG, WRATH_EVERY_ROUNDS } from '@/engine';

/** The Dragon's Wrath switch on every "new match" screen. `players`: how many will play. */
export function WrathChoice({ value, onChange, players }: { value: boolean; onChange: (on: boolean) => void; players: number }) {
  const enough = players >= (DEFAULT_CONFIG.wrathMinPlayers ?? 3);
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={value && enough}
        disabled={!enough}
        onClick={() => onChange(!value)}
        className="flex w-full items-center gap-3 rounded-2xl border-2 border-[#e6dcc6] bg-white/80 px-3 py-2 text-left disabled:opacity-60"
        data-wrath-switch
      >
        <Flame size={20} className={value && enough ? 'text-[#d9480f]' : 'text-[#8a8370]'} aria-hidden="true" />
        <span className="font-display flex-1 font-semibold">Dragon&apos;s Wrath</span>
        <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${value && enough ? 'bg-[#d9480f]' : 'bg-[#c9ced8]'}`} aria-hidden="true">
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${value && enough ? 'left-6' : 'left-1'}`} />
        </span>
      </button>
      <p className="mt-1.5 text-sm text-[#4a5374]">
        {enough
          ? `Every ${WRATH_EVERY_ROUNDS} rounds the dragon wakes. Everyone secretly marks one rival piece and hides one of their own. The most-marked piece burns.`
          : 'Needs 3 or 4 players.'}
      </p>
    </div>
  );
}
