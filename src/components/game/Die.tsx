'use client';

import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

// Rotation that brings each face to the front.
const FACE_ROT: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

const FACE_TRANSFORM: Record<number, string> = {
  1: 'rotateY(0deg)',
  2: 'rotateY(90deg)',
  3: 'rotateX(90deg)',
  4: 'rotateX(-90deg)',
  5: 'rotateY(-90deg)',
  6: 'rotateY(180deg)',
};

function Face({ n, half }: { n: number; half: number }) {
  return (
    <div
      className="absolute inset-0 rounded-[18%] border-2 border-[#e6dcc6]"
      style={{
        transform: `${FACE_TRANSFORM[n]} translateZ(${half}px)`,
        background: 'radial-gradient(circle at 30% 25%, #ffffff, #fff6e3 60%, #f1e3c2)',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
      }}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        {PIPS[n].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={9} fill={n === 1 ? '#e5484d' : '#1d2440'} />
        ))}
      </svg>
    </div>
  );
}

type Flight = {
  id: number;
  value: number;
  size: number;
  xs: number[];
  ys: number[];
  scales: number[];
  rx: number[];
  ry: number[];
  times: number[];
  duration: number;
};

/** The flying die: 96px on a phone, growing with the screen so it still reads on a big laptop or a TV. */
function flySize(vw: number, vh: number) {
  return Math.round(Math.min(220, Math.max(96, Math.min(vw, vh) * 0.13)));
}

/** Plan a romp across the viewport: random bounces all over the screen, a rest showing the rolled face, then home. */
function planFlight(anchor: DOMRect, value: number, id: number, fast: boolean): Flight {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const size = flySize(vw, vh);
  const half = size / 2;
  const clampX = (x: number) => Math.min(vw - half - 8, Math.max(half + 8, x));
  const clampY = (y: number) => Math.min(vh - half - 8, Math.max(half + 8, y));
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const hx = anchor.left + anchor.width / 2;
  const hy = anchor.top + anchor.height / 2;
  // Roam the whole screen while rolling: bounce to random spots, each in a different quarter of the
  // screen from the last so it never just hovers in one place, then settle showing the rolled face and
  // go home. Tumbling keeps going until it settles.
  const bounces = fast ? 3 : 5;
  const xs = [hx];
  const ys = [hy];
  let quarter = (hx > vw / 2 ? 1 : 0) + (hy > vh / 2 ? 2 : 0);
  for (let i = 0; i < bounces; i++) {
    const pick = (quarter + 1 + Math.floor(Math.random() * 3)) % 4;
    quarter = pick;
    xs.push(clampX(vw * ((pick % 2) * 0.5 + rnd(0.08, 0.42))));
    ys.push(clampY(vh * ((pick > 1 ? 1 : 0) * 0.5 + rnd(0.08, 0.42))));
  }
  const restX = clampX(vw / 2 + rnd(-0.15, 0.15) * vw);
  const restY = clampY(vh / 2 + rnd(-0.12, 0.12) * vh);
  xs.push(restX, restX, hx);
  ys.push(restY, restY, hy);
  const f = FACE_ROT[value];
  const spins = bounces + 2;
  const rx = [-18];
  const ry = [24];
  for (let i = 1; i <= bounces; i++) {
    rx.push(-18 + i * rnd(250, 330) * (i % 2 ? 1 : 1.1));
    ry.push(24 + i * rnd(260, 350));
  }
  rx.push(f.x + 360 * spins, f.x + 360 * spins, f.x + 360 * spins);
  ry.push(f.y + 360 * spins, f.y + 360 * spins, f.y + 360 * spins);
  const start = Math.max(0.2, anchor.width / size);
  const scales = [start, ...Array.from({ length: bounces }, (_, i) => (i % 2 ? 1 : 1.15)), 1.25, 1.25, start];
  // Rolling takes most of the time; a short rest shows the number, then a quick trip home.
  const roll = 0.72;
  const times = [0, ...Array.from({ length: bounces }, (_, i) => (roll * (i + 1)) / (bounces + 1)), roll, 0.88, 1];
  return {
    id,
    value,
    size,
    xs: xs.map((x) => x - half),
    ys: ys.map((y) => y - half),
    scales,
    rx,
    ry,
    times,
    duration: fast ? 1.9 : 3.2,
  };
}

function FlyingDie({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[80]" aria-hidden="true" data-die-flight>
      <motion.div
        className="absolute top-0 left-0"
        style={{ width: flight.size, height: flight.size, perspective: flight.size * 5 }}
        initial={{ x: flight.xs[0], y: flight.ys[0], scale: flight.scales[0] }}
        animate={{ x: flight.xs, y: flight.ys, scale: flight.scales }}
        transition={{ duration: flight.duration, times: flight.times, ease: 'easeInOut' }}
        onAnimationComplete={onDone}
      >
        {/* The shadow is its own blob, not a CSS filter on the die: Safari flattens (and can blank out) a 3D die under a filter. */}
        <div
          className="absolute left-[10%] h-[18%] w-[80%] rounded-[50%]"
          style={{ top: '96%', background: 'radial-gradient(closest-side, rgba(29,36,64,0.35), rgba(29,36,64,0))' }}
        />
        <motion.div
          className="absolute inset-0"
          style={{ transformStyle: 'preserve-3d', WebkitTransformStyle: 'preserve-3d' } as React.CSSProperties}
          initial={{ rotateX: flight.rx[0], rotateY: flight.ry[0] }}
          animate={{ rotateX: flight.rx, rotateY: flight.ry }}
          transition={{ duration: flight.duration, times: flight.times, ease: 'linear' }}
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Face key={n} n={n} half={flight.size / 2} />
          ))}
        </motion.div>
      </motion.div>
    </div>,
    document.body,
  );
}

/**
 * A 3D CSS die that tumbles to `value` each time `rollId` changes.
 * On a fresh roll a big copy also tumbles across the whole screen and returns home (purely visual:
 * it ignores the pointer and never touches game state). Reduced motion skips the flight.
 */
export function Die({
  value,
  rollId,
  rollKey,
  size = 64,
  reducedMotion,
  fast,
}: {
  value: number | null;
  rollId: number;
  /** Identifies one roll (turn + roll count). A new key flies the die, even when the number repeats. */
  rollKey?: string | null;
  size?: number;
  reducedMotion: boolean;
  fast?: boolean;
}) {
  const half = size / 2;
  const spins = useRef(0);
  const anchor = useRef<HTMLDivElement>(null);
  const key = rollKey === undefined ? (value ? String(value) : null) : value ? rollKey : null;
  const lastKey = useRef<string | null>(key);
  const [rot, setRot] = useState({ x: -18, y: 24 });
  const [flight, setFlight] = useState<Flight | null>(null);
  useEffect(() => {
    if (!value) return;
    spins.current += 2;
    const f = FACE_ROT[value];
    setRot({ x: f.x + 360 * spins.current, y: f.y + 360 * spins.current });
  }, [value, rollId]);
  useEffect(() => {
    const prev = lastKey.current;
    lastKey.current = key;
    // Only a new roll flies. Keyed by the roll, not the number, so a 6 then a bonus 6 (or the same number
    // as the last roll, when a poll skipped the empty state between turns) still flies. Later board moves
    // keep the same key, and a die that mounts mid-turn (reload, rejoin) stays home.
    if (!value || !key || key === prev || reducedMotion) return;
    // The die's home can be mid-layout (a panel opening, a phone rotating) for a frame or two: wait for
    // it rather than silently dropping this roll's flight.
    let tries = 0;
    let raf = 0;
    const launch = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (rect && rect.width) setFlight(planFlight(rect, value, Date.now(), !!fast));
      else if (++tries < 10) raf = requestAnimationFrame(launch);
    };
    launch();
    return () => cancelAnimationFrame(raf);
  }, [key, value, reducedMotion, fast]);
  return (
    <div ref={anchor} className="relative" style={{ width: size, height: size, perspective: 400 }} aria-label={value ? `Die shows ${value}` : 'Die not rolled yet'} role="img">
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d', opacity: flight ? 0 : 1 }}
        animate={{ rotateX: rot.x, rotateY: rot.y }}
        transition={{ duration: reducedMotion ? 0 : fast ? 0.35 : 0.9, ease: [0.2, 0.8, 0.25, 1] }}
      >
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <Face key={n} n={n} half={half} />
        ))}
      </motion.div>
      {flight && <FlyingDie key={flight.id} flight={flight} onDone={() => setFlight((f) => (f?.id === flight.id ? null : f))} />}
    </div>
  );
}
