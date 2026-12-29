'use client';

import { DoorOpen } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchMe, guestAccount, type AccountInfo } from '@/lib/onlineClient';
import { savedName, saveName } from '@/lib/storage';

/** What a friend sees after opening an invite link: one name, one button. */
export function JoinRoom({ code, host, full, join }: { code: string; host: string; full: boolean; join: () => Promise<{ ok: true } | { ok: false; error: string }> }) {
  /** undefined: still checking. */
  const [account, setAccount] = useState<AccountInfo | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(savedName());
    void fetchMe().then((r) => setAccount(r.ok ? r.data.account : null));
  }, []);

  if (full) {
    return (
      <div className="panel p-5 text-center" data-join-room>
        <p className="font-semibold">This room is full. Ask {host} to make a bigger room.</p>
        <Link className="btn btn-ghost mt-3" href="/online">
          Make your own room
        </Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    if (!account) {
      const g = await guestAccount(name);
      if (!g.ok) {
        setBusy(false);
        return setError(g.error);
      }
      saveName(name.trim());
      setAccount(g.data.account);
    }
    const r = await join();
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  return (
    <form className="panel space-y-4 p-5" onSubmit={submit} data-join-room>
      <h3 className="text-lg font-semibold">{host} invited you to play</h3>
      {account ? (
        <p className="text-sm text-[#4a5374]">
          You are signed in as <strong>{account.username}</strong>.
        </p>
      ) : (
        <label className="block">
          <span className="font-display mb-1 block font-semibold">Your name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="nickname" placeholder="Leave empty for a guest name" />
        </label>
      )}
      <button className="btn btn-primary w-full text-lg" type="submit" disabled={busy || account === undefined}>
        <DoorOpen size={20} aria-hidden="true" /> {busy ? 'Joining…' : 'Join the match'}
      </button>
      {account === null && (
        <p className="text-center text-sm text-[#4a5374]">
          No account needed. Have one?{' '}
          <Link className="font-semibold underline" href={`/online?code=${code}&mode=login`}>
            Sign in
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="font-semibold text-[#8c2a10]">
          {error}
        </p>
      )}
    </form>
  );
}
