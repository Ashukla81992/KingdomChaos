'use client';

import { motion } from 'framer-motion';
import { Check, EyeOff, Flame, Map as MapIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CHARACTER_INFO, charLabel, gemList, gemsOf, nodeName, wrathExposed, wrathHides, wrathMarks, WRATH_REVEAL_MS, type Character, type GameAction, type PlayerView, type WrathResult } from '@/engine';
import { portrait, seatTheme } from '@/lib/seats';
import type { SoundName } from '@/lib/sound';
import { GemIcon } from '../art/gems';
import type { SendResult } from './GameScreen';

interface Props {
  view: PlayerView;
  me: string | null;
  /** The server's clock. */
  now: number;
  reduced: boolean;
  play: (s: SoundName) => void;
  onChoose: (action: GameAction) => Promise<SendResult>;
}

const seatOf = (view: PlayerView, c: Character) => view.players.find((p) => p.id === c.owner)?.seat ?? 0;
const nameOf = (view: PlayerView, id: string) => (id === view.viewerId ? 'You' : (view.players.find((p) => p.id === id)?.name ?? 'Someone'));

/** One piece as a big tappable picture: whose it is, where it stands and what it carries. */
function PieceButton({ view, c, on, tone, onClick }: { view: PlayerView; c: Character; on: boolean; tone: 'mark' | 'hide'; onClick: () => void }) {
  const theme = seatTheme(seatOf(view, c));
  const gems = gemsOf(view, c);
  const ring = tone === 'mark' ? '#ff6a2b' : '#5fd08f';
  const mine = c.owner === view.viewerId;
  return (
    <button
      type="button"
      className="relative flex min-h-11 w-[5.6rem] shrink-0 flex-col items-center rounded-2xl border-[3px] bg-[#fffaf0] px-1 pt-1 pb-1.5 text-[#1d2440] transition"
      style={{ borderColor: on ? ring : theme.light, boxShadow: on ? `0 0 0 3px ${ring}, 0 0 22px ${ring}` : undefined }}
      aria-pressed={on}
      aria-label={`${mine ? `Your ${CHARACTER_INFO[c.kind].name}` : charLabel(view, c.id)} at ${nodeName(view.boardId, c.node)}${gems.length ? `, carrying ${gemList(gems.map((g) => g.kind))}` : ''}`}
      onClick={onClick}
      {...{ [`data-wrath-${tone}`]: c.id }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={portrait(seatOf(view, c), c.kind)} alt="" className="h-14 w-12 object-contain [@media(max-height:500px)]:h-9" />
      <span className="text-xs leading-tight font-extrabold" style={{ color: theme.dark }}>
        {mine ? '' : `${theme.kingdom} `}
        {CHARACTER_INFO[c.kind].name}
      </span>
      <span className="line-clamp-2 text-[0.65rem] leading-tight text-[#4a5374]">{nodeName(view.boardId, c.node)}</span>
      {gems.length > 0 && (
        <span className="absolute top-1 right-1 flex flex-col rounded-full bg-white/90 p-0.5">
          {gems.map((g) => (
            <GemIcon key={g.id} kind={g.kind} size={16} />
          ))}
        </span>
      )}
      {on && (
        <span className="absolute top-1 left-1 grid h-6 w-6 place-items-center rounded-full text-white" style={{ background: tone === 'mark' ? '#d9480f' : '#2e9e62' }}>
          {tone === 'mark' ? <Flame size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
        </span>
      )}
    </button>
  );
}

/** The dragon is awake: mark a rival piece, hide one of yours, before the countdown ends. Mount one per viewer and round. */
function Choose({ view, me, now, reduced, onChoose }: Omit<Props, 'play'>) {
  const w = view.wrath!;
  const marks = me ? wrathMarks(view, me) : [];
  const hides = me ? wrathHides(view, me) : [];
  const exposed = me ? wrathExposed(view, me) : null;
  const [mark, setMark] = useState<string | null>(null);
  const [hide, setHide] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [peek, setPeek] = useState(false);
  const total = view.config.wrathChoiceMs ?? 0;
  // The first seconds only cover the time the news takes to arrive, so the countdown starts full.
  const left = w.deadline === null ? null : Math.max(0, Math.min(total, w.deadline - now));
  const myPick = !!me && w.waiting.includes(me);
  const ready = (!marks.length || !!mark) && (!hides.length || !!hide);
  const lock = async () => {
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    const r = await onChoose({ type: 'wrath', mark, hide });
    setBusy(false);
    if (!r.ok) setError(r.error);
  };
  const clock = left !== null && (
    <span className={`font-display rounded-full px-3 py-0.5 text-2xl font-extrabold tabular-nums ${left <= 5000 ? 'bg-[#c8281e] text-white' : 'bg-[#ffcf33] text-[#5a3d00]'}`} aria-label={`${Math.ceil(left / 1000)} seconds left`} data-wrath-clock>
      {Math.ceil(left / 1000)}
    </span>
  );

  if (peek)
    return (
      <div className="fixed inset-x-0 bottom-3 z-30 flex justify-center px-3 max-lg:bottom-20" data-wrath="peek">
        <button className="flex items-center gap-3 rounded-full border-2 border-[#ff6a2b] bg-[#1a0f1f] px-5 py-2 font-bold text-white shadow-2xl" onClick={() => setPeek(false)} autoFocus>
          <Flame size={18} className="text-[#ff8a4c]" aria-hidden="true" /> {myPick ? 'Back to your choice' : 'Back to the dragon'} {clock}
        </button>
      </div>
    );

  return (
    <motion.div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#12081a]/82 p-2 sm:p-4"
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="wrath-title"
      data-wrath="choose"
    >
      <div className="flex max-h-full w-[min(100%,40rem)] flex-col overflow-hidden rounded-3xl border-2 border-[#ff6a2b] bg-gradient-to-b from-[#3a1420] to-[#1a0f1f] p-3 text-white shadow-[0_0_60px_rgba(255,90,30,0.45)] sm:p-5 [@media(max-height:500px)]:p-2.5! [@media(max-height:500px)]:w-[min(100%,46rem)]">
        <div className="flex shrink-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/art/dragon.png" alt="" className={`h-14 w-14 shrink-0 object-contain sm:h-20 sm:w-20 [@media(max-height:500px)]:h-10! [@media(max-height:500px)]:w-10! ${reduced ? '' : 'kc-dragon-loom'}`} />
          <div className="min-w-0 flex-1">
            <h2 id="wrath-title" className="font-display text-2xl leading-tight font-extrabold text-[#ffb27a] sm:text-3xl [@media(max-height:500px)]:text-lg!">
              Dragon&apos;s Wrath
            </h2>
            <p className="text-sm leading-snug [@media(max-height:500px)]:text-xs">The most-marked piece burns, unless its owner hid it. A tie burns nobody.</p>
          </div>
          {clock}
        </div>

        {myPick ? (
          <>
            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2" data-wrath-options>
            {marks.length > 0 && (
              <section className="mt-3 [@media(max-height:500px)]:mt-1">
                <h3 className="mb-1.5 [@media(max-height:500px)]:mb-1 [@media(max-height:500px)]:text-sm flex items-center gap-1.5 font-bold text-[#ffb27a]">
                  <Flame size={16} aria-hidden="true" /> Mark a rival piece to burn
                </h3>
                <div className="flex flex-wrap gap-2">
                  {marks.map((c) => (
                    <PieceButton key={c.id} view={view} c={c} tone="mark" on={mark === c.id} onClick={() => setMark(c.id)} />
                  ))}
                </div>
              </section>
            )}
            <section className="mt-3 [@media(max-height:500px)]:mt-2">
              <h3 className="mb-1.5 [@media(max-height:500px)]:mb-1 [@media(max-height:500px)]:text-sm flex items-center gap-1.5 font-bold text-[#9be8bb]">
                <EyeOff size={16} aria-hidden="true" /> Hide one of your own
              </h3>
              {hides.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {hides.map((c) => (
                    <PieceButton key={c.id} view={view} c={c} tone="hide" on={hide === c.id} onClick={() => setHide(c.id)} />
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-white/10 px-3 py-2 text-sm" data-wrath-no-hide>
                  {exposed ? `Your ${CHARACTER_INFO[exposed.kind].name} is alone in the open, so it cannot hide. With two or more pieces out, you can hide one.` : 'None of your pieces is in the open, so you are safe this time.'}
                </p>
              )}
            </section>
            </div>
            {error && (
              <p className="mt-2 text-sm font-bold text-[#ffb3a3]" role="alert">
                {error}
              </p>
            )}
            <div className="mt-2 flex shrink-0 flex-wrap gap-2">
              <button className="btn btn-primary min-h-11 flex-1 text-lg" disabled={!ready || busy} onClick={() => void lock()} data-wrath-lock>
                {busy ? 'Sending…' : ready ? 'Lock it in' : !mark && marks.length ? 'Mark a rival first' : 'Now hide one of yours'}
              </button>
              <button className="btn btn-ghost min-h-11" onClick={() => setPeek(true)}>
                <MapIcon size={16} aria-hidden="true" /> See the map
              </button>
            </div>
          </>
        ) : (
          <div className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-center" role="status" data-wrath-waiting>
            <p className="font-display text-lg font-bold">{w.mine ? 'Locked in. No going back!' : 'Watch and wait.'}</p>
            {w.mine && (
              <p className="mt-0.5 text-sm">
                {w.mine.mark && `You marked ${charLabel(view, w.mine.mark)}.`} {w.mine.hide && `Your ${CHARACTER_INFO[view.characters[w.mine.hide].kind].name} is hidden.`}
              </p>
            )}
            <button className="btn btn-ghost mt-2" onClick={() => setPeek(true)}>
              <MapIcon size={16} aria-hidden="true" /> See the map
            </button>
          </div>
        )}
        <ul className="mt-2 flex shrink-0 flex-wrap gap-1.5 text-xs font-bold [@media(max-height:500px)]:hidden" aria-label="Who has chosen">
          {view.players
            .filter((p) => w.chosen.includes(p.id) || w.waiting.includes(p.id))
            .map((p) => {
              const done = w.chosen.includes(p.id);
              return (
                <li key={p.id} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: seatTheme(p.seat).color }} aria-hidden="true" /> {nameOf(view, p.id)}
                  {done ? <Check size={13} className="text-[#9be8bb]" aria-label="has chosen" /> : <span className="opacity-70">choosing…</span>}
                </li>
              );
            })}
        </ul>
      </div>
    </motion.div>
  );
}

export function wrathHeadline(view: PlayerView, r: WrathResult): { title: string; text: string } {
  const c = r.targetId ? view.characters[r.targetId] : null;
  const mine = !!c && c.owner === view.viewerId;
  const piece = c ? (mine ? `Your ${CHARACTER_INFO[c.kind].name}` : charLabel(view, c.id)) : 'The piece';
  if (r.outcome === 'burned')
    return { title: `${piece} burns!`, text: `${r.marks === 1 ? 'One mark was' : `${r.marks} marks were`} enough. It flees home${r.dropped.length ? ` and drops ${gemList(r.dropped)}${r.node ? ` at ${nodeName(view.boardId, r.node)}` : ''}` : ''}.` };
  if (r.outcome === 'hidden') return { title: `${piece} was hidden!`, text: `The dragon came for it with ${r.marks} mark${r.marks === 1 ? '' : 's'} and found nothing.` };
  if (r.outcome === 'tie') return { title: 'A tie! Nobody burns.', text: 'The marks were split, so the dragon goes back to sleep.' };
  return { title: 'Nobody was marked.', text: 'The dragon goes back to sleep.' };
}

/** Everybody's secret, all at once. */
function Reveal({ view, result, reduced, auto, onClose }: { view: PlayerView; result: WrathResult; reduced: boolean; auto: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(onClose, WRATH_REVEAL_MS + 1500);
    return () => clearTimeout(t);
  }, [auto, onClose]);
  const c = result.targetId ? view.characters[result.targetId] : null;
  const { title, text } = wrathHeadline(view, result);
  const short = (id: string | null) => {
    const x = id ? view.characters[id] : null;
    return x ? `${seatTheme(seatOf(view, x)).kingdom} ${CHARACTER_INFO[x.kind].name}` : null;
  };
  const pop = (i: number) => (reduced ? {} : { initial: { opacity: 0, x: -14 }, animate: { opacity: 1, x: 0 }, transition: { delay: 0.15 + i * 0.25 } });
  const rows = view.players.filter((p) => result.choices[p.id]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#12081a]/82 p-3" role="dialog" aria-modal="true" aria-labelledby="wrath-result" data-wrath="reveal" data-wrath-outcome={result.outcome}>
      <div className="max-h-full w-[min(100%,30rem)] overflow-y-auto rounded-3xl border-2 border-[#ff6a2b] bg-gradient-to-b from-[#4a1a1c] to-[#1a0f1f] p-4 text-center text-white shadow-[0_0_60px_rgba(255,90,30,0.55)] sm:p-6 [@media(max-height:500px)]:p-3!">
        <div className="relative mx-auto h-28 w-40 [@media(max-height:500px)]:h-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/art/dragon.png" alt="" className={`absolute inset-x-0 mx-auto h-24 object-contain [@media(max-height:500px)]:h-14 ${reduced ? '' : 'kc-dragon-loom'} ${c ? 'opacity-45' : ''}`} />
          {c && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={portrait(seatOf(view, c), c.kind)} alt="" className={`absolute inset-x-0 bottom-0 mx-auto h-24 object-contain [@media(max-height:500px)]:h-14 ${result.outcome === 'burned' && !reduced ? 'kc-burn' : ''}`} />
          )}
        </div>
        <h2 id="wrath-result" className="font-display mt-1 text-2xl font-extrabold text-[#ffb27a] sm:text-3xl">
          {title}
        </h2>
        <p className="mt-0.5 text-sm">{text}</p>
        <ul className="mt-3 space-y-1.5 [@media(max-height:500px)]:mt-1.5 [@media(max-height:500px)]:space-y-1 text-left text-sm" aria-label="What everyone chose">
          {rows.map((p, i) => {
            const ch = result.choices[p.id];
            return (
              <motion.li key={p.id} {...pop(i)} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl bg-white/10 px-3 py-1.5 [@media(max-height:500px)]:py-1">
                <span className="flex min-w-24 items-center gap-1.5 font-extrabold">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: seatTheme(p.seat).color }} aria-hidden="true" /> {nameOf(view, p.id)}
                </span>
                <span className="flex items-center gap-1">
                  <Flame size={14} className="text-[#ff8a4c]" aria-hidden="true" /> {short(ch.mark) ? `marked ${short(ch.mark)}` : 'no mark'}
                </span>
                <span className="flex items-center gap-1">
                  <EyeOff size={14} className="text-[#9be8bb]" aria-hidden="true" /> {short(ch.hide) ? `hid ${short(ch.hide)}` : 'hid nothing'}
                </span>
              </motion.li>
            );
          })}
        </ul>
        <button className="btn btn-primary mt-4 min-h-11 [@media(max-height:500px)]:mt-2 w-full" onClick={onClose} autoFocus data-wrath-continue>
          Play on
        </button>
      </div>
    </div>
  );
}

/** The Dragon's Wrath, from waking to the reveal. */
export function WrathPanel({ view, me, now, reduced, play, onChoose }: Props) {
  const w = view.wrath;
  const result = view.wrathResult ?? null;
  // A reveal is shown once, and never for one that was over before this screen opened.
  const [seen, setSeen] = useState<string>(() => (result ? `${view.startedAt}:${result.round}` : ''));
  const close = useCallback(() => result && setSeen(`${view.startedAt}:${result.round}`), [result, view.startedAt]);
  const showing = !!result && !w && seen !== `${view.startedAt}:${result.round}`;
  const sounded = useRef('');
  const stage = w ? `open:${w.round}` : showing ? `end:${result.round}` : '';
  const burned = result?.outcome === 'burned';
  useEffect(() => {
    if (!stage || sounded.current === stage) return;
    sounded.current = stage;
    play(stage.startsWith('open') ? 'dragonRoar' : burned ? 'dragonFire' : 'shieldBlock');
  }, [stage, burned, play]);
  if (w && view.status === 'playing') return <Choose key={`${w.round}:${me}`} view={view} me={me} now={now} reduced={reduced} onChoose={onChoose} />;
  if (showing) return <Reveal view={view} result={result} reduced={reduced} auto={(view.config.wrathChoiceMs ?? 0) > 0} onClose={close} />;
  return null;
}
