import { SEEDS } from '../config';
import type { Life } from './life';
import type { Rng } from './rng';

export type Cells = ReadonlyArray<readonly [number, number]>;

/** Parse an `O`/`.` picture into cell coordinates. */
export function parse(rows: readonly string[]): Cells {
  const out: [number, number][] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === 'O') out.push([x, y]);
  });
  return out;
}

/** One of the 8 rotations/reflections (0..7), shifted back to the top-left. */
export function orient(cells: Cells, o: number): Cells {
  const t = cells.map(([x, y]): [number, number] => {
    let a = x, b = y;
    if (o & 4) a = -a;          // mirror
    for (let r = 0; r < (o & 3); r++) { const n = a; a = -b; b = n; } // rotate 90°
    return [a, b];
  });
  return normalize(t);
}

export function normalize(cells: Cells): Cells {
  let mx = Infinity, my = Infinity;
  for (const [x, y] of cells) { if (x < mx) mx = x; if (y < my) my = y; }
  return cells.map(([x, y]) => [x - mx, y - my] as [number, number]);
}

export function bounds(cells: Cells): { w: number; h: number } {
  let w = 0, h = 0;
  for (const [x, y] of cells) { if (x + 1 > w) w = x + 1; if (y + 1 > h) h = y + 1; }
  return { w, h };
}

export const SEED_PATTERNS = {
  R: parse(['.OO', 'OO.', '.O.']),
  Pi: parse(['OOO', 'O.O', 'O.O']),
  B: parse(['O.OO', 'OOO.', '.O..']),
} as const;
export type SeedName = keyof typeof SEED_PATTERNS;
export const ALL_SEEDS: readonly SeedName[] = ['R', 'Pi', 'B'];
export const TAP_SEEDS: readonly SeedName[] = ['R', 'Pi'];

/** Kill every cell within `radius` of (cx, cy), wrapping at the edges. */
export function clearCircle(life: Life, cx: number, cy: number, radius: number): void {
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++)
      if (dx * dx + dy * dy <= r2) life.set(cx + dx, cy + dy, false);
}

/** Place a pattern centred on (cx, cy) in orientation `o`, clearing a circle first. */
export function plant(life: Life, cells: Cells, cx: number, cy: number, o: number, clearRadius: number): void {
  const c = orient(cells, o);
  const { w, h } = bounds(c);
  if (clearRadius > 0) clearCircle(life, cx, cy, clearRadius);
  const x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
  for (const [x, y] of c) life.set(x0 + x, y0 + y, true);
}

/** Plant one random seed of the given kinds at a random place and orientation. */
export function plantRandom(life: Life, rng: Rng, kinds: readonly SeedName[]): void {
  const kind = kinds[rng.int(kinds.length)]!;
  plant(life, SEED_PATTERNS[kind], rng.int(life.w), rng.int(life.h), rng.int(8), SEEDS.clearRadius);
}

/** The opening sea (3.2): 14 seeds from all three kinds, then 60 generations. */
export function populate(life: Life, rng: Rng): void {
  for (let i = 0; i < SEEDS.initialCount; i++) plantRandom(life, rng, ALL_SEEDS);
  for (let g = 0; g < SEEDS.warmupGens; g++) life.step();
}
