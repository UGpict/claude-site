import { describe, expect, it } from 'vitest';
import { Life } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { orient, plant, populate } from '../src/sim/seeds';
import { SPECIES } from '../src/dex/patterns';
import { detect } from '../src/dex/detector';
import { Guarantee, deserialize, load, serialize } from '../src/dex/progress';

describe('detector (spec 9)', () => {
  for (const sp of SPECIES) {
    it(`finds ${sp.name} in every phase and orientation, straddling the edge`, () => {
      for (let o = 0; o < 8; o++) {
        const life = new Life(160, 90);
        plant(life, orient(sp.cells, o), 0, 0, 0, 0); // centred on the corner: wraps both ways
        for (let phase = 0; phase < sp.period; phase++) {
          const found = detect(life);
          expect(found.map((f) => f.id), `${sp.name} o${o} phase ${phase}`).toEqual([sp.id]);
          life.step();
        }
      }
    });
  }

  it('does not detect a Block with another cell two cells away', () => {
    const life = new Life(40, 40);
    plant(life, SPECIES[0]!.cells, 10, 10, 0, 0); // cells (9..10, 9..10)
    life.set(13, 10, true); // gap of two empty columns → within reach 2? distance from x=10 is 3
    expect(detect(life).map((f) => f.id)).toEqual([1]);
    life.set(13, 10, false);
    life.set(12, 10, true); // distance 2 from (10,10): same group, no match
    expect(detect(life).filter((f) => f.id === 1)).toEqual([]);
  });

  it('finds several creatures and reports on-board boxes', () => {
    const life = new Life(60, 40);
    plant(life, SPECIES[0]!.cells, 10, 10, 0, 0);
    plant(life, SPECIES[2]!.cells, 30, 20, 0, 0);
    plant(life, SPECIES[3]!.cells, 59, 39, 0, 0);
    const found = detect(life).sort((a, b) => a.id - b.id);
    expect(found.map((f) => f.id)).toEqual([1, 3, 4]);
    for (const f of found) {
      expect(f.minX).toBeGreaterThanOrEqual(0);
      expect(f.minY).toBeGreaterThanOrEqual(0);
    }
  });

  it('runs on a busy board without throwing', () => {
    const life = new Life(160, 90);
    populate(life, createRng(7));
    for (let g = 0; g < 400; g++) life.step();
    const found = detect(life);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe('save data (spec 9: broken data must not stop the piece)', () => {
  it('round-trips dex, settings and board', () => {
    const life = new Life(30, 20);
    plant(life, SPECIES[0]!.cells, 5, 5, 0, 0);
    plant(life, SPECIES[2]!.cells, 20, 10, 0, 0);
    const s = deserialize(serialize([3, 1], { reducedMotion: true }, life))!;
    expect(s.dex).toEqual([1, 3]);
    expect(s.settings.reducedMotion).toBe(true);
    expect(s.board!.w).toBe(30);
    expect(Array.from(s.board!.cells)).toEqual(Array.from(life.cells));
  });

  const broken = [
    null, '', 'not json', '{', '[]', 'null', '42', '"text"', '{"v":999}',
    '{"v":1,"dex":"x","board":{"w":10,"h":10,"data":"%%%"}}',
    '{"v":1,"dex":[1,2,99,-1,2.5,"3"],"board":{"w":30,"h":20,"data":"AAAA"}}',
    '{"v":1,"board":{"w":1e9,"h":1e9,"data":""}}',
    '{"v":1,"settings":{"reducedMotion":"yes"}}',
  ];
  for (const b of broken) {
    it(`survives ${JSON.stringify(b)}`, () => {
      expect(() => deserialize(b)).not.toThrow();
      const s = deserialize(b);
      if (s) {
        expect(s.dex.every((x) => Number.isInteger(x) && x >= 1 && x <= 12)).toBe(true);
        expect(s.board === null || s.board.w * s.board.h <= 1_000_000).toBe(true);
      }
    });
  }

  it('survives a storage that throws', () => {
    const store = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(load(store)).toBeNull();
  });
});

describe('guarantee (spec 4.2)', () => {
  it('carries Beacon at 3 minutes if unseen, then every 40 s until collected', () => {
    const g = new Guarantee();
    const collected = new Set<number>(), seen = new Set<number>();
    const carried: [number, number][] = [];
    for (let i = 0; i < 4000; i++) {
      for (const id of g.update(0.1, collected, seen)) carried.push([Math.round(g.seconds), id]);
      if (g.seconds > 310 && !collected.has(10)) collected.add(10);
    }
    const beacon = carried.filter(([, id]) => id === 10).map(([t]) => t);
    expect(beacon).toEqual([180, 220, 260, 300]);
  });

  it('skips Beacon when it already appeared by itself', () => {
    const g = new Guarantee();
    const ids: number[] = [];
    for (let i = 0; i < 2000; i++) ids.push(...g.update(0.1, new Set(), new Set([10])));
    expect(ids).not.toContain(10);
  });

  it('carries Pond, Ship and Toad only while they stay away (v2 10)', () => {
    const g = new Guarantee();
    const carried: [number, number][] = [];
    // Toad shows up by itself at 100 s and stays until 150 s; Pond and Ship never do
    for (let i = 0; i < 3500; i++) {
      const present = g.seconds >= 100 && g.seconds < 150 ? [9] : [];
      for (const id of g.update(0.1, new Set(), new Set(), present)) if (id >= 7 && id <= 9) carried.push([Math.round(g.seconds), id]);
    }
    const at = (id: number): number[] => carried.filter(([, x]) => x === id).map(([t]) => t);
    expect(at(7)[0]).toBe(150);
    expect(at(8)[0]).toBe(280);
    // Toad was last seen at 150 s, so it is not carried before 270 s (120 s away), though its start time is 200 s
    expect(at(9)[0]).toBe(270);
    expect(at(7).slice(0, 3)).toEqual([150, 190, 230]);
  });

  it('stops carrying a rare creature once it is collected', () => {
    const g = new Guarantee();
    const collected = new Set<number>();
    const ids: number[] = [];
    for (let i = 0; i < 2000; i++) {
      if (g.seconds > 160) collected.add(7);
      ids.push(...g.update(0.1, collected, new Set()).filter((id) => id === 7));
    }
    expect(ids).toEqual([7]);
  });

  it('starts LWSS at 10 collected and Pulsar at 11, before their time limits', () => {
    const g = new Guarantee();
    const ten = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(g.update(1, ten, new Set())).toEqual([11]);
    ten.add(11);
    expect(g.update(1, ten, new Set())).toEqual([12]);
  });
});
