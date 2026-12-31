import { DEX, SAVE } from '../config';
import { Life } from '../sim/life';
import { parse, type Cells } from '../sim/seeds';
import { SPECIES } from './patterns';

export const TOTAL = SPECIES.length;

export interface Settings {
  /** null: follow the OS setting */
  reducedMotion: boolean | null;
}

export interface Saved {
  dex: number[];
  settings: Settings;
  board: Life | null;
}

/**
 * One at a time (owner 12/31, replaces the 4.2 guarantee that carried rare creatures after 150–420 s): the one being looked for
 * is brought by the tide whenever it has been away seekGapSeconds, and while it is on the sea and not touched it beckons after
 * beckonAfterSeconds, then every beckonEverySeconds. Time is seconds the sea was shown.
 */
export class Seeker {
  private away = 0;
  private sinceHere = -1;
  private nextBeckon = 0;

  /**
   * @param here the one being looked for is on the board now
   * @param coming a tide carrying it is on its way
   */
  update(dt: number, here: boolean, coming: boolean): { launch: boolean; beckon: boolean } {
    if (!here) {
      this.sinceHere = -1;
      this.away += dt;
      if (this.away >= DEX.seekGapSeconds && !coming) { this.away = 0; return { launch: true, beckon: false }; }
      return { launch: false, beckon: false };
    }
    this.away = 0;
    if (this.sinceHere < 0) { this.sinceHere = 0; this.nextBeckon = DEX.beckonAfterSeconds; }
    this.sinceHere += dt;
    if (this.sinceHere >= this.nextBeckon) { this.nextBeckon += DEX.beckonEverySeconds; return { launch: false, beckon: true }; }
    return { launch: false, beckon: false };
  }

  /** a new one is being looked for (a find, a new sea): it starts away, with no wait carried over */
  reset(): void {
    this.away = 0;
    this.sinceHere = -1;
  }
}

export function carryRadius(id: number): number {
  const g = DEX.guarantee;
  return id === 12 ? g.clearPulsar : id === 11 ? g.clearLwss : id === 10 ? g.clearBeacon : g.clearRare;
}

export function speciesCells(id: number): Cells {
  return SPECIES.find((s) => s.id === id)?.cells ?? parse(['OO', 'OO']);
}

// ---- save / load (7.4): version, collected species, settings, one bit per cell ----

export function encodeBoard(life: Life): string {
  const n = life.w * life.h;
  const bytes = new Uint8Array(Math.ceil(n / 8));
  for (let i = 0; i < n; i++) if (life.cells[i]) bytes[i >> 3]! |= 1 << (i & 7);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

export function decodeBoard(data: string, w: number, h: number): Life | null {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 8 || h < 8 || w * h > 1_000_000) return null;
  let raw: string;
  try { raw = atob(data); } catch { return null; }
  if (raw.length !== Math.ceil((w * h) / 8)) return null;
  const life = new Life(w, h);
  for (let i = 0; i < w * h; i++) {
    if ((raw.charCodeAt(i >> 3) >> (i & 7)) & 1) {
      life.cells[i] = 1;
      life.age[i] = SAVE.restoredAge;
      life.dead[i] = 0;
    }
  }
  return life;
}

export function serialize(dex: Iterable<number>, settings: Settings, life: Life): string {
  return JSON.stringify({
    v: SAVE.version,
    dex: [...dex].sort((a, b) => a - b),
    settings,
    board: { w: life.w, h: life.h, data: encodeBoard(life) },
  });
}

/** Never throws: anything broken or unknown gives null and the caller starts a new sea. */
export function deserialize(text: string | null): Saved | null {
  if (!text) return null;
  try {
    const o: unknown = JSON.parse(text);
    if (!o || typeof o !== 'object') return null;
    const r = o as Record<string, unknown>;
    if (r.v !== SAVE.version) return null;
    const dex = Array.isArray(r.dex) ? r.dex.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= TOTAL) : [];
    const st = (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>;
    const reducedMotion = typeof st.reducedMotion === 'boolean' ? st.reducedMotion : null;
    let board: Life | null = null;
    const b = r.board as Record<string, unknown> | undefined;
    if (b && typeof b === 'object' && typeof b.data === 'string' && typeof b.w === 'number' && typeof b.h === 'number') {
      board = decodeBoard(b.data, b.w, b.h);
    }
    return { dex: [...new Set(dex)], settings: { reducedMotion }, board };
  } catch {
    return null;
  }
}

export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function load(store: Store | null): Saved | null {
  try { return deserialize(store?.getItem(SAVE.key) ?? null); } catch { return null; }
}

export function save(store: Store | null, text: string): boolean {
  try { store?.setItem(SAVE.key, text); return true; } catch { return false; }
}
