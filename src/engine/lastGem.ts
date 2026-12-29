import { getBoard, other } from './board';
import { edgeOpen } from './graph';
import { gemsOf, houseOf, requiredGems } from './rules';
import type { BoardState } from './types';

/** A piece that wins the quick match the moment it gets home. */
export interface LastGemRun {
  playerId: string;
  characterId: string;
  /** Shortest open way home along the roads, from the piece to its gate (both included). */
  path: string[];
  steps: number;
}

/**
 * The last gem alarm: every piece that carries all the gems its kingdom still needs. Only in matches
 * won by banking the gems. Everything here is public (banked and carried gems are on the board).
 */
export function lastGemRuns(s: BoardState): LastGemRun[] {
  if (!s.config.gemsWin || s.status !== 'playing') return [];
  const out: LastGemRun[] = [];
  for (const p of s.players) {
    if (p.out) continue;
    const missing = requiredGems(s).filter((k) => !p.gems.includes(k));
    if (!missing.length) continue;
    for (const c of Object.values(s.characters)) {
      if (c.owner !== p.id || c.finished) continue;
      const has = gemsOf(s, c).map((g) => g.kind);
      if (!missing.every((k) => has.includes(k))) continue;
      const path = wayHome(s, c.node, houseOf(s, p.id).entry);
      out.push({ playerId: p.id, characterId: c.id, path, steps: path.length - 1 });
    }
  }
  return out;
}

/** Breadth-first over open roads and the dungeon doors; just the start when there is no way. */
function wayHome(s: BoardState, from: string, to: string): string[] {
  const { out, nodes, board } = getBoard(s.boardId);
  const prev: Record<string, string | null> = { [from]: null };
  const queue = [from];
  while (queue.length && !(to in prev)) {
    const cur = queue.shift()!;
    const next = out[cur].filter((ed) => edgeOpen(s, ed)).map((ed) => other(ed, cur));
    for (const t of board.transitions) {
      if (t.island === cur) next.push(t.dungeon);
      if (t.dungeon === cur) next.push(t.island);
    }
    for (const nx of next) {
      if (nx in prev || nodes[nx].type === 'castle') continue;
      prev[nx] = cur;
      queue.push(nx);
    }
  }
  if (!(to in prev)) return [from];
  const path: string[] = [];
  for (let n: string | null = to; n !== null; n = prev[n]) path.unshift(n);
  return path;
}
