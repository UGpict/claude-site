import type { Life } from '../sim/life';

/** Pack age into 8 bits: exact to 127, then 128..300 squeezed into 128..254, 255 beyond. */
export function encodeAge(a: number): number {
  if (a < 128) return a;
  if (a > 300) return 255;
  return 128 + Math.round(((a - 128) * 126) / 172);
}

/** RGBA8 per cell: alive, packed age, generations since death, undiscovered-creature mark. */
export function packState(life: Life, out: Uint8Array, marks: Uint8Array | null): Uint8Array {
  const n = life.w * life.h;
  const { cells, age, dead } = life;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    out[j] = cells[i]! ? 255 : 0;
    out[j + 1] = encodeAge(age[i]!);
    out[j + 2] = dead[i]!;
    out[j + 3] = marks && marks.length === n ? marks[i]! : 0;
  }
  return out;
}
