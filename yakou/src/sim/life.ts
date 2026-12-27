import { SIM } from '../config';

/**
 * B3/S23 on a torus. No DOM, no WebGL.
 * cells: 1 alive / 0 dead
 * age:   consecutive generations alive (0 on the generation of birth), saturating
 * dead:  generations since death (0 while alive), saturating; starts at deadCap for never-alive cells
 */
export class Life {
  readonly w: number;
  readonly h: number;
  cells: Uint8Array;
  age: Uint16Array;
  dead: Uint8Array;
  generation = 0;
  births = 0;
  private next: Uint8Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.cells = new Uint8Array(n);
    this.next = new Uint8Array(n);
    this.age = new Uint16Array(n);
    this.dead = new Uint8Array(n).fill(SIM.deadCap);
  }

  index(x: number, y: number): number {
    const w = this.w, h = this.h;
    return (((y % h) + h) % h) * w + (((x % w) + w) % w);
  }

  get(x: number, y: number): number {
    return this.cells[this.index(x, y)] ?? 0;
  }

  set(x: number, y: number, alive: boolean): void {
    const i = this.index(x, y);
    const was = this.cells[i] === 1;
    this.cells[i] = alive ? 1 : 0;
    if (alive && !was) { this.age[i] = 0; this.dead[i] = 0; }
    if (!alive && was) { this.dead[i] = 1; }
  }

  population(): number {
    let n = 0;
    const c = this.cells;
    for (let i = 0; i < c.length; i++) n += c[i]!;
    return n;
  }

  step(): void {
    const { w, h, cells, next, age, dead } = this;
    const cap = SIM.ageCap, dcap = SIM.deadCap;
    let births = 0;
    for (let y = 0; y < h; y++) {
      const up = ((y + h - 1) % h) * w;
      const row = y * w;
      const down = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const l = x === 0 ? w - 1 : x - 1;
        const r = x === w - 1 ? 0 : x + 1;
        const n =
          cells[up + l]! + cells[up + x]! + cells[up + r]! +
          cells[row + l]! + cells[row + r]! +
          cells[down + l]! + cells[down + x]! + cells[down + r]!;
        const i = row + x;
        const alive = cells[i]!;
        const live = n === 3 || (n === 2 && alive === 1) ? 1 : 0;
        next[i] = live;
        if (live) {
          if (alive) { const a = age[i]!; if (a < cap) age[i] = a + 1; }
          else { age[i] = 0; dead[i] = 0; births++; }
        } else if (alive) {
          dead[i] = 1;
        } else {
          const d = dead[i]!;
          if (d < dcap) dead[i] = d + 1;
        }
      }
    }
    this.next = cells;
    this.cells = next;
    this.births = births;
    this.generation++;
  }

  /** Copy the overlapping region of `src`, centred on both grids (3.1 resize). */
  static resizedFrom(src: Life, w: number, h: number): Life {
    const dst = new Life(w, h);
    const ox = Math.floor((w - src.w) / 2);
    const oy = Math.floor((h - src.h) / 2);
    for (let y = 0; y < src.h; y++) {
      const dy = y + oy;
      if (dy < 0 || dy >= h) continue;
      for (let x = 0; x < src.w; x++) {
        const dx = x + ox;
        if (dx < 0 || dx >= w) continue;
        const si = y * src.w + x, di = dy * w + dx;
        dst.cells[di] = src.cells[si]!;
        dst.age[di] = src.age[si]!;
        dst.dead[di] = src.dead[si]!;
      }
    }
    dst.generation = src.generation;
    return dst;
  }
}

/** Grid dimensions for a viewport in CSS pixels (3.1). */
export function gridSize(cssW: number, cssH: number): { cols: number; rows: number; cell: number } {
  // v2 6: a cell is 12–18 css px across; the budget only caps very large screens
  const side = cssW < SIM.narrowWidth ? SIM.cellSizeNarrow : SIM.cellSize;
  const cells = Math.max(1, Math.min(SIM.maxCells, Math.floor((cssW * cssH) / (side * side))));
  const cell = Math.sqrt((cssW * cssH) / cells);
  let cols = Math.max(8, Math.round(cssW / cell));
  let rows = Math.max(8, Math.round(cssH / cell));
  // rounding can push past the budget; shrink the longer side until it fits
  while (cols * rows > SIM.maxCells) { if (cols >= rows) cols--; else rows--; }
  return { cols, rows, cell: Math.max(cssW / cols, cssH / rows) };
}
