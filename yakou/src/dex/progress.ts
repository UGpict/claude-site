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

/** 4.2: which rare creatures the tide should carry, counted in visible seconds. */
export class Guarantee {
  /** seconds the page has been shown (v2 10: real time, not generations) */
  seconds = 0;
  private nextAt = new Map<number, number>();
  private lastSeen = new Map<number, number>();

  /**
   * @param seen ids that have appeared on the board at least once
   * @param present ids on the board right now (for Pond, Ship and Toad, which are carried while they stay away)
   * @returns ids to carry now
   */
  update(dt: number, collected: ReadonlySet<number>, seen: ReadonlySet<number>, present: Iterable<number> = []): number[] {
    this.seconds += dt;
    for (const id of present) this.lastSeen.set(id, this.seconds);
    const g = DEX.guarantee, t = this.seconds, n = collected.size;
    const due: number[] = [];
    const want = (id: number, active: boolean): void => {
      if (collected.has(id) || !active) { this.nextAt.delete(id); return; }
      const at = this.nextAt.get(id);
      if (at === undefined || t >= at) { due.push(id); this.nextAt.set(id, t + g.repeatSeconds); }
    };
    // Beacon starts only if it never showed up on its own; once started it repeats until collected
    want(10, (t >= g.beaconAfterSeconds && !seen.has(10)) || this.nextAt.has(10));
    want(11, t >= g.lwssAfterSeconds || n >= g.lwssAfterCollected);
    want(12, t >= g.pulsarAfterSeconds || n >= g.pulsarAfterCollected);
    for (const [k, after] of Object.entries(g.rareAfter)) {
      const id = Number(k);
      const away = t - (this.lastSeen.get(id) ?? -Infinity) >= g.rareAbsentSeconds;
      // once carrying has started it repeats every repeatSeconds until the creature shows up or is collected
      want(id, t >= after && away);
    }
    return due;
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
