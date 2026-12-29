'use client';

import { Bot, GraduationCap, Play } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { GameScreen } from '@/components/game/GameScreen';
import { TimerChoice } from '@/components/TimerChoice';
import { WrathChoice } from '@/components/WrathChoice';
import { MapModeChoice } from '@/components/MapModeChoice';
import { MenuShell } from '@/components/MenuShell';
import { ROOM_CONFIG } from '@/engine';
import { count } from '@/lib/count';
import { clearLocalSave, loadLocalSave, savedName, savedPace, savedWrath, saveWrath, saveName, savePace, type LocalSave } from '@/lib/storage';
import { DEFAULT_PACE, paceConfig, wrathConfig, type MatchPace } from '@/engine';
import { useLocalGame, type LocalSetup } from '@/lib/useLocalGame';

const AI_NAMES = ['Sir Bumble', 'Lady Quill', 'Old Grimsby'];
const YOU = 'you';

export default function PracticePage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [opponents, setOpponents] = useState(1);
  const [wrath, setWrath] = useState(true);
  const [timers, setTimers] = useState<MatchPace>(DEFAULT_PACE);
  const [setup, setSetup] = useState<LocalSetup | null>(null);
  /** A match left unfinished in this browser: offered first, then resumed or dropped. */
  const [saved, setSaved] = useState<LocalSave | null>(null);
  const [resume, setResume] = useState<LocalSave | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(savedName() || 'You');
    setTimers(savedPace());
    setWrath(savedWrath());
    const existing = loadLocalSave('practice');
    if (existing?.state.status === 'playing') setSaved(existing);
  }, []);
  const viewer = useCallback(() => YOU, []);
  const { view, send, restart } = useLocalGame(setup, viewer, { resume });
  const over = view?.status === 'finished';
  useEffect(() => {
    if (over) count('practice_finished');
  }, [over]);

  if (setup && view) {
    return (
      <GameScreen
        controller={{ view, send, mode: 'practice' }}
        onExit={() => router.push('/')}
        results={{ primary: { label: 'Play again', onClick: () => (count('practice_started'), setResume(null), restart()) }, secondary: { label: 'Main menu', onClick: () => router.push('/') } }}
      />
    );
  }

  if (saved) {
    return (
      <MenuShell title="Practice vs AI">
        <div className="panel space-y-4 p-5 text-center" data-resume-practice>
          <h2 className="text-xl font-bold">Resume your match?</h2>
          <p className="text-sm text-[#4a5374]">
            You were playing {saved.setup.players.filter((p) => p.isAI).map((p) => p.name).join(', ')}, on turn {saved.state.turn.number}.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              className="btn btn-primary"
              onClick={() => {
                // The match clock stops while the page is closed.
                const away = Math.max(0, Date.now() - saved.savedAt);
                const state = { ...saved.state, wrath: saved.state.wrath && { ...saved.state.wrath, deadline: saved.state.wrath.deadline && saved.state.wrath.deadline + away }, endsAt: saved.state.endsAt && saved.state.endsAt + away, turn: { ...saved.state.turn, deadline: saved.state.turn.deadline && saved.state.turn.deadline + away } };
                setResume({ ...saved, state });
                setSetup({ mode: 'practice', players: saved.setup.players, config: saved.setup.config as LocalSetup['config'] });
                setSaved(null);
              }}
            >
              Resume
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                clearLocalSave('practice');
                setSaved(null);
              }}
            >
              New game
            </button>
          </div>
        </div>
      </MenuShell>
    );
  }

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    count('practice_started');
    const n = name.trim().slice(0, ROOM_CONFIG.maxNameLength) || 'You';
    saveName(n);
    savePace(timers);
    saveWrath(wrath);
    setSetup({
      mode: 'practice',
      players: [{ id: YOU, name: n }, ...AI_NAMES.slice(0, opponents).map((a, i) => ({ id: `ai${i + 1}`, name: a, isAI: true }))],
      config: { ...paceConfig(timers), ...wrathConfig(wrath) },
    });
  };

  return (
    <MenuShell title="Practice vs AI">
      <form onSubmit={start} className="panel space-y-5 p-5">
        <label className="block">
          <span className="font-display mb-1 block font-semibold">Your name</span>
          <input className="field" value={name} maxLength={ROOM_CONFIG.maxNameLength} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </label>
        <fieldset>
          <legend className="font-display mb-2 font-semibold">AI opponents</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup">
            {[1, 2, 3].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={opponents === n} onClick={() => setOpponents(n)} className={`btn ${opponents === n ? 'btn-primary' : 'btn-ghost'}`}>
                <Bot size={18} aria-hidden="true" /> {n}
              </button>
            ))}
          </div>
        </fieldset>
        <TimerChoice value={timers} onChange={setTimers} />
        <WrathChoice value={wrath} onChange={setWrath} players={opponents + 1} />
        <MapModeChoice />
        <button className="btn btn-blue w-full text-lg" type="submit">
          <Play size={20} aria-hidden="true" /> Start practice
        </button>
        <Link href="/tutorial" className="btn btn-green w-full">
          <GraduationCap size={20} aria-hidden="true" /> Play the guided tutorial first
        </Link>
        <p className="text-sm text-[#4a5374]">Practice uses the same Island Adventure rules engine as online play. The AI only sees its own redacted view and can answer Diplomacy offers aimed at it.</p>
      </form>
    </MenuShell>
  );
}
