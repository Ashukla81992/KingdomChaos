'use client';

import { Check, Copy, Crown, Link2, LogOut, Play, UserX } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameScreen, type Presence } from '@/components/game/GameScreen';
import { ChatBody } from '@/components/game/MatchChat';
import { MenuShell } from '@/components/MenuShell';
import { JoinRoom } from '@/components/JoinRoom';
import { WrathChoice } from '@/components/WrathChoice';
import { TimerChoice } from '@/components/TimerChoice';
import { MapModeChoice } from '@/components/MapModeChoice';
import { DEFAULT_PACE, type MatchPace } from '@/engine';
import { leaveOnlineRoom, useOnlineRoom } from '@/lib/onlineClient';
import { useVoice } from '@/lib/voice';
import { recordMatch, savedPace, savePace } from '@/lib/storage';

export default function RoomPage() {
  const { code: raw } = useParams<{ code: string }>();
  const code = (raw ?? '').toUpperCase();
  const router = useRouter();
  const { lobby, view, connection, error, send, join, start, endMatch, refresh, clockSkew, chat, sendChat, onSignals, sendSignal, pollFast, report } = useOnlineRoom(code);
  const me = lobby?.youPlayerId ?? null;
  const seatKey = (lobby?.seats ?? []).map((s) => `${s.playerId}:${s.username}:${s.isAI ? 1 : 0}`).join('|');
  const others = useMemo(
    () =>
      seatKey
        .split('|')
        .filter(Boolean)
        .map((k) => k.split(':'))
        .filter(([id, , ai]) => ai === '0' && id !== me)
        .map(([playerId, username]) => ({ playerId, username })),
    [seatKey, me],
  );
  const sessionOpen = !!me && (lobby?.status === 'lobby' || lobby?.status === 'playing');
  const voice = useVoice({ enabled: sessionOpen, me, others, sendSignal, onSignals, pollFast });
  const reportPlayer = useCallback(async (playerId: string, reason: string) => {
    const r = await report(playerId, reason);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }, [report]);
  const chatController = useMemo(
    () => ({ messages: chat, send: sendChat, voice: sessionOpen ? voice : undefined, players: others, report: reportPlayer }),
    [chat, sendChat, sessionOpen, voice, others, reportPlayer],
  );
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [wrath, setWrath] = useState(true);
  const roomWrath = lobby?.wrath;
  const [timers, setTimers] = useState<MatchPace>(DEFAULT_PACE);
  const roomPace = lobby?.pace;
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    // The host already picked a length when making the room.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTimers(roomPace ?? savedPace());
  }, [roomPace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (roomWrath !== undefined) setWrath(roomWrath);
  }, [roomWrath]);

  const presence = useMemo(() => {
    const p: Record<string, Presence> = {};
    for (const m of lobby?.seats ?? []) {
      p[m.playerId] = { connected: !m.away, left: m.left, isHost: m.isHost };
    }
    return p;
  }, [lobby]);

  const recorded = useRef<number | null>(null);
  useEffect(() => {
    if (view?.status === 'finished' && view.result && recorded.current !== view.startedAt) {
      recorded.current = view.startedAt;
      recordMatch({
        at: new Date().toISOString(),
        mode: 'online',
        players: view.players.length,
        durationMs: view.result.durationMs,
        turns: view.result.turns,
        winners: view.result.winners,
        reason: view.result.reason,
      });
    }
  }, [view]);

  const exit = () => router.push('/');
  /** Give the seat up for good, then go home. If the server cannot be reached, stay so the player can try again. */
  const leave = async () => {
    const r = await leaveOnlineRoom(code);
    if (!r.ok && r.status !== 404 && r.status !== 410) return window.alert(r.error);
    exit();
  };
  const remove = async (playerId: string) => {
    setStartError(null);
    const r = await leaveOnlineRoom(code, playerId);
    if (!r.ok) setStartError(r.error);
    await refresh();
  };

  // A 404/410 means the room is really gone (not a network blip), so stop showing "Reconnecting…".
  if (error) {
    return (
      <MenuShell title="Room unavailable">
        <div className="panel space-y-4 p-5 text-center">
          <p role="alert" className="font-semibold">
            {lobby ? 'This room has closed, so the match cannot continue.' : error}
          </p>
          <Link className="btn btn-primary" href="/online">
            Make or join another room
          </Link>
        </div>
      </MenuShell>
    );
  }

  if (!lobby) {
    return (
      <MenuShell title={`Room ${code}`}>
        <p className="panel p-5 text-center" role="status">
          Loading the room…
        </p>
      </MenuShell>
    );
  }

  const isHost = lobby.isHost;
  const inGame = (lobby.status === 'playing' || lobby.status === 'finished' || lobby.status === 'ended') && view && view.startedAt;

  if (inGame && view) {
    return (
      <GameScreen
        controller={{ view, send, mode: 'online', connection, presence, clockSkew, chat: lobby.youPlayerId ? chatController : undefined }}
        onExit={exit}
        onForfeit={lobby.status === 'playing' && me && !lobby.seats.find((s) => s.isYou)?.left ? leave : undefined}
        hostEndMatch={
          isHost && lobby.status === 'playing'
            ? {
                label: 'End match',
                busy: ending,
                onClick: () => {
                  if (!window.confirm('End this match for everyone? There will be no winner.')) return;
                  setEnding(true);
                  void endMatch()
                    .then((r) => {
                      if (!r.ok) setStartError(r.error);
                    })
                    .finally(() => setEnding(false));
                },
              }
            : undefined
        }
        results={{
          secondary: { label: 'Leave to menu', onClick: exit },
        }}
      />
    );
  }

  if (!me) {
    const host = lobby.seats.find((s) => s.isHost)?.username ?? 'The host';
    return (
      <MenuShell title={`Room ${lobby.code}`}>
        <JoinRoom code={lobby.code} host={host} full={lobby.seats.length >= lobby.seatCount} join={join} />
        <p className="mt-3 text-center text-sm text-[#4a5374]">
          In the room: {lobby.seats.map((s) => s.username).join(', ')} ({lobby.seats.length} of {lobby.seatCount})
        </p>
      </MenuShell>
    );
  }

  const humanCount = lobby.seats.filter((s) => !s.isAI).length;
  const canStart = isHost && lobby.seats.length >= lobby.minPlayers;
  const shareLink = typeof window !== 'undefined' ? `${window.location.origin}/room/${lobby.code}` : '';

  const copy = async (what: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(what === 'code' ? lobby.code : shareLink);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const doStart = async () => {
    setStartError(null);
    savePace(timers);
    const r = await start(timers, wrath);
    if (!r.ok) setStartError(r.error);
  };

  return (
    <MenuShell title="Lobby" back={null}>
      <div className="space-y-4">
        <div className="panel p-5 text-center">
          <div className="text-sm font-bold tracking-wide text-[#4a5374] uppercase">Room code</div>
          <div className="font-display mt-1 text-5xl font-bold tracking-[0.25em]" data-testid="room-code">
            {lobby.code}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button className="btn btn-ghost" onClick={() => copy('code')}>
              {copied === 'code' ? <Check size={18} /> : <Copy size={18} />} {copied === 'code' ? 'Copied!' : 'Copy code'}
            </button>
            <button className="btn btn-ghost" onClick={() => copy('link')}>
              {copied === 'link' ? <Check size={18} /> : <Link2 size={18} />} {copied === 'link' ? 'Copied!' : 'Copy invite link'}
            </button>
          </div>
          <p className="mt-2 text-sm text-[#4a5374]" role="status">
            {connection === 'connected' ? 'Connected' : connection === 'reconnecting' ? 'Reconnecting…' : 'Offline'}
          </p>
        </div>

        <div className="panel p-5">
          <h3 className="mb-3 text-lg font-semibold">
            Players {lobby.seats.length}/{lobby.seatCount}
          </h3>
          <ul className="space-y-2" aria-label="Players in lobby">
            {lobby.seats.map((p) => (
              <li key={p.playerId} className="flex items-center gap-3 rounded-2xl bg-white/80 px-3 py-2">
                <span className={`h-3 w-3 rounded-full ${p.away ? 'bg-[#c9ced8]' : 'bg-[#2fd17a]'}`} aria-hidden="true" />
                <span className="font-display flex-1 truncate font-semibold">
                  {p.username} {p.isYou && <span className="text-sm text-[#4a5374]">(you)</span>}
                  {p.isAI && <span className="text-sm text-[#4a5374]"> · AI</span>}
                  {p.away && <span className="text-sm text-[#8c2a10]"> · away</span>}
                </span>
                {p.isHost && (
                  <span className="flex items-center gap-1 rounded-full bg-[#fff1b8] px-2 py-0.5 text-xs font-bold text-[#6b4a00]">
                    <Crown size={13} aria-hidden="true" /> Host
                  </span>
                )}
                {isHost && !p.isYou && (
                  <button className="btn btn-ghost icon-btn" onClick={() => void remove(p.playerId)} aria-label={`Remove ${p.username}`}>
                    <UserX size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
            {Array.from({ length: Math.max(0, lobby.seatCount - lobby.seats.length) }, (_, i) => (
              <li key={`empty-${i}`} className="rounded-2xl border-2 border-dashed border-[#e3d6b6] px-3 py-2 text-sm text-[#8a8370]">
                Waiting for a player…
              </li>
            ))}
          </ul>
          {isHost && (
            <div className="mt-4">
              <TimerChoice value={timers} onChange={setTimers} online />
              <div className="mt-4">
                <WrathChoice value={wrath} onChange={setWrath} players={lobby.seats.length} />
              </div>
            </div>
          )}
          <div className="mt-4">
            <MapModeChoice />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {isHost ? (
              <button className="btn btn-primary flex-1" onClick={doStart} disabled={!canStart}>
                <Play size={18} aria-hidden="true" /> Start match
              </button>
            ) : (
              <p className="flex-1 self-center text-sm text-[#4a5374]">Waiting for the host to start…</p>
            )}
            <button className="btn btn-ghost" onClick={() => void leave()}>
              <LogOut size={18} aria-hidden="true" /> Leave
            </button>
          </div>
          {isHost && !canStart && <p className="mt-2 text-sm text-[#4a5374]">At least {lobby.minPlayers} players are needed to start ({humanCount} joined).</p>}
          {startError && (
            <p role="alert" className="mt-2 font-semibold text-[#8c2a10]">
              {startError}
            </p>
          )}
        </div>
        {lobby.youPlayerId && (
          <div className="panel flex h-[22rem] flex-col p-5" data-lobby-chat>
            <h3 className="mb-2 text-lg font-semibold">Chat</h3>
            <ChatBody chat={chatController} me={lobby.youPlayerId} view={null} />
          </div>
        )}
      </div>
    </MenuShell>
  );
}
