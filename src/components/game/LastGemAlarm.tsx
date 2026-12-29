'use client';

import { motion } from 'framer-motion';
import { Siren } from 'lucide-react';
import { CHARACTER_INFO, charLabel, type LastGemRun, type PlayerView } from '@/engine';
import { seatTheme } from '@/lib/seats';

/** "Stop Red!": shown to everyone while a piece carries the gems that win the match. */
export function LastGemAlarm({ view, runs, reduced }: { view: PlayerView; runs: LastGemRun[]; reduced: boolean }) {
  if (!runs.length) return null;
  // The nearest to winning first; on your own run, your own message.
  const run = [...runs].sort((a, b) => Number(b.playerId === view.viewerId) - Number(a.playerId === view.viewerId) || a.steps - b.steps)[0];
  const theme = seatTheme(view.players.find((p) => p.id === run.playerId)?.seat ?? 0);
  const mine = run.playerId === view.viewerId;
  const ch = view.characters[run.characterId];
  const steps = run.steps > 0 ? `${run.steps} step${run.steps === 1 ? '' : 's'} from winning` : 'about to win';
  return (
    <motion.div
      className="pointer-events-none absolute bottom-2 left-1/2 z-10 flex w-max max-w-[calc(100%-5rem)] -translate-x-1/2 items-center gap-2 rounded-full border-2 border-white py-1 pr-4 pl-1.5 text-white shadow-xl"
      style={{ background: `linear-gradient(90deg, ${theme.dark}, ${theme.color})` }}
      initial={reduced ? false : { y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      role="status"
      data-last-gem={run.characterId}
    >
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white ${reduced ? '' : 'kc-glow'}`} style={{ color: theme.dark }}>
        <Siren size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="font-display block text-base font-extrabold">{mine ? 'Run for home!' : `Stop ${theme.kingdom}!`}</span>
        <span className="block text-xs font-semibold">
          {mine ? `Your ${CHARACTER_INFO[ch.kind].name}` : charLabel(view, ch.id)} is {steps}
          {runs.length > 1 ? ' (and not the only one)' : ''}
        </span>
      </span>
    </motion.div>
  );
}
