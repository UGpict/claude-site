import { describe, expect, it } from 'vitest';
import { Life, gridSize } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { SEED_PATTERNS, normalize, orient, plant, populate, type Cells } from '../src/sim/seeds';
import { SPECIES } from '../src/dex/patterns';

function run(life: Life, gens: number): void {
  for (let g = 0; g < gens; g++) life.step();
}

function aliveCells(life: Life): Cells {
  const out: [number, number][] = [];
  for (let y = 0; y < life.h; y++) for (let x = 0; x < life.w; x++) if (life.get(x, y)) out.push([x, y]);
  return out;
}

const key = (c: Cells): string => normalize(c).map(([x, y]) => `${x},${y}`).sort().join(';');

/** Shape key that survives wrapping: shift the board so the pattern sits away from the edges. */
function shapeKey(life: Life, sx: number, sy: number): string {
  const c = aliveCells(life).map(([x, y]) => [((x - sx) % life.w + life.w) % life.w, ((y - sy) % life.h + life.h) % life.h] as [number, number]);
  return key(c);
}

describe('seed populations on an empty 160×90 (spec 9)', () => {
  const cases: [keyof typeof SEED_PATTERNS, number, number][] = [
    ['R', 39, 64],
    ['Pi', 49, 101],
    ['B', 16, 33],
  ];
  for (const [name, at25, at50] of cases) {
    it(`${name}: ${at25} after 25, ${at50} after 50`, () => {
      const life = new Life(160, 90);
      plant(life, SEED_PATTERNS[name], 80, 45, 0, 0);
      run(life, 25);
      expect(life.population()).toBe(at25);
      run(life, 25);
      expect(life.population()).toBe(at50);
    });
  }
});

describe('species periods match table 4.1, in every orientation, across the edge', () => {
  for (const sp of SPECIES) {
    it(`${sp.name} has period ${sp.period}`, () => {
      for (let o = 0; o < 8; o++) {
        const life = new Life(160, 90);
        // centre on the corner so the pattern straddles both wrapped edges
        plant(life, orient(sp.cells, o), 0, 0, 0, 0);
        const start = shapeKey(life, -20, -20);
        let period = 0;
        for (let g = 1; g <= 8; g++) {
          life.step();
          if (shapeKey(life, -20, -20) === start) { period = g; break; }
        }
        expect(period, `orientation ${o}`).toBe(sp.period);
      }
    });
  }
});

describe('determinism (spec 9)', () => {
  it('same seed gives the same board', () => {
    const a = new Life(160, 90), b = new Life(160, 90);
    populate(a, createRng(123));
    populate(b, createRng(123));
    run(a, 200); run(b, 200);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(Array.from(a.age)).toEqual(Array.from(b.age));
  });
  it('different seeds give different boards', () => {
    const a = new Life(160, 90), b = new Life(160, 90);
    populate(a, createRng(1));
    populate(b, createRng(2));
    expect(Array.from(a.cells)).not.toEqual(Array.from(b.cells));
  });
});

describe('age bookkeeping', () => {
  it('counts consecutive generations alive and saturates', () => {
    const life = new Life(20, 20);
    plant(life, SPECIES[0]!.cells, 10, 10, 0, 0); // Block
    run(life, 300);
    const i = life.index(9, 9);
    expect(life.cells[i]).toBe(1);
    expect(life.age[i]).toBe(300);
  });
  it('counts generations since death', () => {
    const life = new Life(20, 20);
    life.set(5, 5, true); // lone cell dies next step
    run(life, 3);
    expect(life.dead[life.index(5, 5)]).toBe(3);
  });
});

// v2 6 replaced 3.1's w·h/36 (6 px cells) with cells of 12–18 css px. Old expectations: 151×95 at 1440×900, 65×141 on a phone.
describe('grid size (v2 6: 12–18 px cells, square, covering the screen)', () => {
  for (const [w, h] of [[1440, 900], [1600, 900], [390, 844], [1920, 1080], [360, 640]] as const) {
    it(`${w}×${h}`, () => {
      const g = gridSize(w, h);
      expect(g.cell).toBeGreaterThanOrEqual(12);
      expect(g.cell).toBeLessThanOrEqual(18);
      expect(g.cols * g.rows).toBeLessThanOrEqual(14400);
      expect(g.cols * g.cell).toBeGreaterThanOrEqual(w - 1e-6);
      expect(g.rows * g.cell).toBeGreaterThanOrEqual(h - 1e-6);
    });
  }
  it('1440×900 is 96×60', () => {
    expect(gridSize(1440, 900)).toMatchObject({ cols: 96, rows: 60 });
  });
  it('resize keeps the centred overlap', () => {
    const a = new Life(40, 30);
    plant(a, SPECIES[0]!.cells, 20, 15, 0, 0);
    const b = Life.resizedFrom(a, 20, 50);
    expect(b.population()).toBe(4);
    expect(b.get(10, 25)).toBe(1);
  });
});

describe('tide low water (Phase 4)', () => {
  it('sends the next tide early when the board is thin, and on the interval otherwise', async () => {
    const { Tide, tideInterval } = await import('../src/sim/tide');
    const { TIDE } = await import('../src/config');
    const first = (life: Life): number => {
      const tide = new Tide(createRng(1));
      for (let t = 0; t < 200; t += 0.1) { tide.update(0.1, life); if (tide.runs.length) return t; }
      return Infinity;
    };
    const empty = new Life(32, 70);
    expect(first(empty)).toBeCloseTo(TIDE.lowGapSeconds, 0);
    const full = new Life(32, 70);
    for (let i = 0; i < full.cells.length; i += 5) full.cells[i] = 1; // well above lowCells
    expect(first(full)).toBeCloseTo(tideInterval(32 * 70), 0);
  });
});
