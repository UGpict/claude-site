/** Seeded PRNG (mulberry32). The simulation never uses Math.random(). */
export interface Rng {
  /** float in [0, 1) */
  next(): number;
  /** integer in [0, n) */
  int(n: number): number;
  /** current internal state, for saving */
  state(): number;
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    state: () => s,
  };
}

/** Parse ?seed=, falling back to a time-based seed. */
export function seedFrom(param: string | null, fallback: number): number {
  if (param !== null && /^\d+$/.test(param)) return Number(param) >>> 0;
  return fallback >>> 0;
}
