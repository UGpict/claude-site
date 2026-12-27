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

describe('grid size (spec 3.1)', () => {
  it('caps at 14400 cells with square cells', () => {
    const g = gridSize(1440, 900);
    expect(g.cols * g.rows).toBeLessThanOrEqual(14400);
    expect(g.cols * g.rows).toBeGreaterThan(14000);
    expect(g.cols * g.cell).toBeGreaterThanOrEqual(1440 - 1e-6);
    expect(g.rows * g.cell).toBeGreaterThanOrEqual(900 - 1e-6);
    expect(gridSize(1600, 900)).toMatchObject({ cols: 160, rows: 90 });
  });
  it('uses w*h/36 on a phone', () => {
    const g = gridSize(390, 844);
    expect(g.cols * g.rows).toBeLessThanOrEqual(14400);
    expect(Math.abs(g.cols * g.rows - Math.floor((390 * 844) / 36))).toBeLessThan(200);
    // square cells covering the viewport
    expect(g.cols * g.cell).toBeGreaterThanOrEqual(390 - 1e-6);
    expect(g.rows * g.cell).toBeGreaterThanOrEqual(844 - 1e-6);
  });
  it('resize keeps the centred overlap', () => {
    const a = new Life(40, 30);
    plant(a, SPECIES[0]!.cells, 20, 15, 0, 0);
    const b = Life.resizedFrom(a, 20, 50);
    expect(b.population()).toBe(4);
    expect(b.get(10, 25)).toBe(1);
  });
});
