'use client';

import { motion } from 'framer-motion';
import { Check, Copy, Crown, Download, Gem, Share2, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PlayerView } from '@/engine';
import { bestMoment, headline, placeTag, reasonText, shareText, standings, type Standing } from '@/lib/results';
import { renderResultsCard } from '@/lib/resultsImage';
import { portrait, seatTheme } from '@/lib/seats';
import { useSettings } from '@/lib/settings';
import { GEM_KINDS, GemIcon } from '../art/gems';
import { formatClock } from './useNow';

interface Btn {
  label: string;
  onClick: () => void;
}

const FILE_NAME = 'kingdom-chaos-results.png';

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? (typeof window !== 'undefined' ? window.location.origin : 'https://kingdom-chaos.vercel.app');
}

function downloadBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = FILE_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Gems({ s, size }: { s: Standing; size: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${s.gems} of 4 gems`}>
      {GEM_KINDS.map((k) => (
        <GemIcon key={k} kind={k} size={size} empty={!s.player.gems.includes(k)} />
      ))}
    </span>
  );
}

const MEDAL = ['bg-[#f4a81d]', 'bg-[#c9ced8]', 'bg-[#d99a62]', 'bg-[#e9e3d6]'];

/** The game-over screen: a results card (winner up top, everyone else ranked) that can be shared as an image. */
export function ResultsOverlay({ view, primary, secondary }: { view: PlayerView; primary?: Btn; secondary?: Btn }) {
  const { reducedMotion } = useSettings();
  const r = view.result!;
  const rows = useMemo(() => standings(view), [view]);
  const winners = rows.filter((s) => s.winner);
  const rest = winners.length ? rows.filter((s) => !s.winner) : rows;
  const lead = seatTheme((winners[0] ?? rows[0]).player.seat);
  const title = headline(view);
  const moment = bestMoment(view);
  const momentTheme = seatTheme(view.players.find((p) => p.id === moment?.playerId)?.seat ?? 0);

  const [image, setImage] = useState<Blob | null>(null);
  const [status, setStatus] = useState('');
  // Render the image up front: share sheets need the file ready inside the tap, not after an await.
  useEffect(() => {
    let live = true;
    renderResultsCard(view, siteUrl())
      .then((b) => live && setImage(b))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [view]);

  const text = shareText(view, siteUrl());
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function share() {
    setStatus('');
    try {
      const file = image ? new File([image], FILE_NAME, { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Kingdom Chaos results', text });
      } else if (canShare) {
        await navigator.share({ title: 'Kingdom Chaos results', text, url: siteUrl() });
      } else if (image) {
        downloadBlob(image);
        setStatus('Image saved.');
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setStatus('Sharing did not work here. Try Save image.');
    }
  }

  function save() {
    if (!image) return;
    downloadBlob(image);
    setStatus('Image saved.');
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Results copied.');
    } catch {
      setStatus('Could not copy here.');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#1d2440]/55 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="results-title" data-results>
      <motion.div
        className="panel relative my-auto w-full max-w-xl overflow-hidden text-center"
        initial={reducedMotion ? false : { scale: 0.85, y: 30, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      >
        <div className="relative overflow-hidden px-5 pt-4 pb-3 text-white" style={{ background: `linear-gradient(135deg, ${lead.color}, ${lead.dark})` }} data-results-card>
          <div
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{ background: 'repeating-conic-gradient(from 0deg at 50% 70%, #fff 0deg 6deg, transparent 6deg 22.5deg)' }}
            aria-hidden="true"
          />
          {!reducedMotion &&
            Array.from({ length: 12 }, (_, i) => (
              <motion.span
                key={i}
                className="pointer-events-none absolute text-white/80"
                style={{ left: `${(i * 8.3) % 100}%`, top: -20 }}
                animate={{ y: [0, 360], rotate: [0, 260], opacity: [1, 0] }}
                transition={{ duration: 2.6 + (i % 4) * 0.4, delay: (i % 5) * 0.25, repeat: 1 }}
                aria-hidden="true"
              >
                <Gem size={12 + (i % 3) * 5} />
              </motion.span>
            ))}
          <p className="relative text-[0.7rem] font-extrabold tracking-[0.18em] text-white/85 uppercase">Kingdom Chaos · Match results</p>
          <h2 id="results-title" className="relative text-3xl font-bold drop-shadow sm:text-4xl">
            {title}
          </h2>
          {winners.length > 0 && (
            <div className="relative mt-2 flex items-end justify-center gap-3">
              {winners.map((s) => {
                const t = seatTheme(s.player.seat);
                return (
                  <div key={s.player.id} className="flex min-w-0 flex-col items-center" data-results-winner>
                    <Crown className="text-[#ffd75a] drop-shadow" size={30} fill="#f4a81d" aria-hidden="true" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={portrait(s.player.seat, 'king')} alt="" className={`${winners.length > 1 ? 'h-24 sm:h-28' : 'h-32 sm:h-40'} w-auto object-contain drop-shadow-lg`} />
                    <div className="-mt-2 rounded-2xl border-[3px] border-[#f4a81d] bg-white px-4 py-1 text-[#1d2440] shadow-md">
                      <div className="font-display max-w-[14rem] truncate text-xl font-bold">{s.player.name}</div>
                      <div className="text-[0.7rem] font-extrabold tracking-wide uppercase" style={{ color: t.dark }}>
                        Winner · {t.kingdom} kingdom
                      </div>
                      <div className="mt-0.5 flex justify-center">
                        <Gems s={s} size={20} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-4 pt-3 sm:p-5 sm:pt-3">
          <ol className="space-y-2 text-left" aria-label="Final standings">
            {rest.map((s) => {
              const t = seatTheme(s.player.seat);
              return (
                <li
                  key={s.player.id}
                  className={`relative flex items-center gap-2 overflow-hidden rounded-2xl border-2 py-1.5 pr-3 pl-4 shadow-sm ${s.winner ? 'bg-[#fff4d6]' : 'bg-white/90'}`}
                  style={{ borderColor: t.light }}
                  data-results-row
                >
                  <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: t.color }} aria-hidden="true" />
                  <span className={`font-display grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg font-bold text-[#1d2440] ${MEDAL[Math.min(3, s.place - 1)]}`} aria-label={`Place ${s.place}`}>
                    {s.place}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={portrait(s.player.seat, 'king')} alt="" className="h-12 w-9 shrink-0 object-contain" />
                  <span className="min-w-0 flex-1">
                    <span className="font-display block truncate text-base font-bold">{s.player.name}</span>
                    <span className="block text-[0.68rem] font-extrabold tracking-wide uppercase" style={{ color: t.dark }}>
                      {placeTag(s, rows.length)}
                      <span className="hidden sm:inline"> · {t.kingdom}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <Gems s={s} size={18} />
                    <span className="text-[0.7rem] text-[#4a5374]">
                      {s.captures} capture{s.captures === 1 ? '' : 's'}
                      <span className="hidden sm:inline">
                        {' '}
                        · {s.cardsPlayed} card{s.cardsPlayed === 1 ? '' : 's'}
                      </span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
          {moment && (
            <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 bg-gradient-to-r from-[#fff4d6] to-white px-3 py-2 text-left" style={{ borderColor: momentTheme.color }} data-results-moment={moment.kind}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white" style={{ background: momentTheme.color }}>
                <Zap size={20} fill="currentColor" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[0.68rem] font-extrabold tracking-wide text-[#8a5a00] uppercase">Moment of the match · turn {moment.turn}</p>
                <p className="font-display text-lg leading-tight font-bold">{moment.title}</p>
                <p className="text-sm leading-snug text-[#4a5374]">{moment.text}</p>
              </div>
            </div>
          )}
          <p className="mt-3 text-sm text-[#4a5374]">{reasonText(view)}</p>
          <p className="text-sm text-[#4a5374]">
            Match length {formatClock(r.durationMs)} · {r.turns} turns
          </p>

          <div className="mt-3 flex flex-wrap justify-center gap-2" data-results-share>
            <button className="btn btn-blue" onClick={share} disabled={!image && !canShare}>
              <Share2 size={18} aria-hidden="true" /> Share
            </button>
            <button className="btn btn-ghost" onClick={save} disabled={!image}>
              <Download size={18} aria-hidden="true" /> Save image
            </button>
            <button className="btn btn-ghost" onClick={copy}>
              {status === 'Results copied.' ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} Copy
            </button>
          </div>
          <p className="mt-1 min-h-5 text-xs text-[#4a5374]" aria-live="polite">
            {status}
          </p>

          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {primary && (
              <button className="btn btn-primary" onClick={primary.onClick} data-autofocus>
                {primary.label}
              </button>
            )}
            {secondary && (
              <button className="btn btn-ghost" onClick={secondary.onClick}>
                {secondary.label}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
