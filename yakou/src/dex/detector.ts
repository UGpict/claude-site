import { DEX } from '../config';
import { Life } from '../sim/life';
import { normalize, orient, plant, type Cells } from '../sim/seeds';
import { SPECIES } from './patterns';

/** A creature found on the board. Coordinates are unwrapped: they may run past the edge by a few cells. */
export interface Found {
  id: number;
  cells: Cells;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const keyOf = (cells: Cells): string => {
  const n = normalize(cells).map(([x, y]) => y * 256 + x);
  n.sort((a, b) => a - b);
  return n.join(',');
};

/** Every phase of every species in all 8 orientations → species id (4.3). Built once. */
export function buildIndex(): Map<string, number> {
  const index = new Map<string, number>();
  for (const sp of SPECIES) {
    const life = new Life(40, 40);
    plant(life, sp.cells, 20, 20, 0, 0);
    for (let phase = 0; phase < sp.period; phase++) {
      const cells: [number, number][] = [];
      for (let y = 0; y < life.h; y++) for (let x = 0; x < life.w; x++) if (life.get(x, y)) cells.push([x, y]);
      for (let o = 0; o < 8; o++) index.set(keyOf(orient(cells, o)), sp.id);
      life.step();
    }
  }
  return index;
}

let shared: Map<string, number> | null = null;
const index = (): Map<string, number> => (shared ??= buildIndex());

/**
 * Group living cells that lie within 2 cells of each other (Chebyshev, wrapping at the edges),
 * skip groups of 80 or more, and look the rest up in the index (4.3).
 */
export function detect(life: Life): Found[] {
  const { w, h, cells } = life;
  const idx = index();
  const seen = new Uint8Array(w * h);
  const out: Found[] = [];
  const stackX: number[] = [], stackY: number[] = [];
  const R = DEX.clusterReach;
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || seen[start]) continue;
    seen[start] = 1;
    const group: [number, number][] = [];
    let big = false;
    stackX.length = 0; stackY.length = 0;
    stackX.push(start % w); stackY.push(Math.floor(start / w));
    while (stackX.length) {
      const ux = stackX.pop()!, uy = stackY.pop()!;
      if (!big) group.push([ux, uy]);
      if (group.length >= DEX.maxClusterCells) { big = true; }
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (!dx && !dy) continue;
        const vx = ux + dx, vy = uy + dy;
        const i = (((vy % h) + h) % h) * w + (((vx % w) + w) % w);
        if (cells[i] && !seen[i]) { seen[i] = 1; stackX.push(vx); stackY.push(vy); }
      }
    }
    if (big) continue;
    const id = idx.get(keyOf(group));
    if (id === undefined) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of group) {
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
    // keep the box's corner on the board so callers can map it straight to the screen
    const sx = Math.floor(minX / w) * w, sy = Math.floor(minY / h) * h;
    out.push({
      id,
      cells: group.map(([x, y]) => [x - sx, y - sy] as [number, number]),
      minX: minX - sx, minY: minY - sy, maxX: maxX - sx, maxY: maxY - sy,
    });
  }
  return out;
}
