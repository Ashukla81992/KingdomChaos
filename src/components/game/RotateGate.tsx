'use client';

import { Maximize, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';

type LockableOrientation = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };

/** Ask for full screen, then hold the screen sideways. Both need a tap, and only some phones allow them (Android Chrome does, iPhone Safari does not). */
export async function goLandscape(): Promise<void> {
  try {
    if (document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    /* The browser said no: rotating by hand still works. */
  }
  try {
    await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch {
    /* Locking only works in full screen on some phones. */
  }
}

/**
 * Phones held upright can't fit the board and the turn panel, so the game asks for landscape instead
 * of being played squashed. CSS decides when this shows (a touch screen narrower than 600px in
 * portrait, see globals.css), so it is right from the first paint and needs no resize listener.
 */
export function RotateGate() {
  const [canLock, setCanLock] = useState(false);
  useEffect(() => {
    // Feature detection has to wait for the browser; the server render shows the plain message.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanLock(!!document.fullscreenEnabled);
  }, []);
  return (
    <div className="kc-rotate-gate fixed inset-0 z-[100] flex-col items-center justify-center gap-5 bg-[#1d2440] px-8 text-center text-white" role="alertdialog" aria-modal="true" aria-labelledby="kc-rotate-title" data-rotate-gate>
      <div className="kc-rotate-phone" aria-hidden="true">
        <div className="kc-rotate-screen">
          <RotateCw size={28} />
        </div>
      </div>
      <h2 id="kc-rotate-title" className="font-display text-2xl font-bold">
        Turn your phone sideways
      </h2>
      <p className="max-w-xs text-base leading-snug text-white/85">Kingdom of Four Gems is played in landscape, so the whole board and your turn fit on the screen.</p>
      {canLock && (
        <button type="button" className="btn btn-primary min-h-12 text-base" onClick={() => void goLandscape()} data-go-landscape>
          <Maximize size={18} aria-hidden="true" /> Play full screen
        </button>
      )}
      <p className="max-w-xs text-xs leading-snug text-white/65">If the screen doesn&apos;t turn, switch off rotation lock (Portrait Orientation Lock on iPhone) in your quick settings.</p>
    </div>
  );
}
