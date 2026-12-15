import type { MapId } from '@/engine';
import { mapArt, type MapMode } from './mapMode';

/**
 * Board paintings, fetched and decoded before they are needed.
 *
 * The board draws its painting with an SVG <image>, which shows nothing until the file has downloaded
 * and decoded. Switching Island/Dungeon or Simple/Detailed used to start that download on the click,
 * so on a phone connection the old painting stayed up for seconds with the new map's spaces drawn on
 * top of it. Keeping a decoded copy of every painting here makes a switch instant once it has loaded,
 * and `loadMapArt` lets the caller wait for it instead of showing a half-switched board.
 */
const loads = new Map<string, Promise<void>>();
/** Held so the browser keeps the decoded pixels in memory. */
const kept: HTMLImageElement[] = [];

function load(url: string): Promise<void> {
  let p = loads.get(url);
  if (p) return p;
  p = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    const done = () => resolve();
    img.onload = () => {
      if (typeof img.decode === 'function') img.decode().then(done, done);
      else done();
    };
    // A failed download never blocks the board: it switches and shows whatever the browser has.
    img.onerror = () => {
      loads.delete(url);
      done();
    };
    img.src = url;
    kept.push(img);
  });
  loads.set(url, p);
  return p;
}

/** True once both images of this map are downloaded and decoded. */
const ready = new Set<string>();
const key = (mode: MapMode, map: MapId) => `${mode}:${map}`;

export function isMapArtReady(mode: MapMode, map: MapId): boolean {
  return ready.has(key(mode, map));
}

/** Download and decode a map's painting and its bleed. Resolves (never rejects) when both are usable. */
export function loadMapArt(mode: MapMode, map: MapId): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const { art, bleed } = mapArt(mode, map);
  return Promise.all([load(art), load(bleed)]).then(() => {
    ready.add(key(mode, map));
  });
}

/**
 * Warm every painting, the one on screen first, then the other map in this style, then the other
 * style, one after another so they never compete with the board the player is looking at.
 */
export async function preloadBoardArt(mode: MapMode, map: MapId): Promise<void> {
  if (typeof window === 'undefined') return;
  const other: MapMode = mode === 'simple' ? 'complex' : 'simple';
  const otherMap: MapId = map === 'island' ? 'dungeon' : 'island';
  const order: [MapMode, MapId][] = [
    [mode, map],
    [mode, otherMap],
    [other, map],
    [other, otherMap],
  ];
  for (const [m, id] of order) await loadMapArt(m, id);
}
