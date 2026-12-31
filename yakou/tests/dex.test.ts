import { describe, expect, it } from 'vitest';
import { Life } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { orient, plant, populate } from '../src/sim/seeds';
import { SPECIES } from '../src/dex/patterns';
import { detect } from '../src/dex/detector';
import { Seeker, deserialize, load, serialize } from '../src/dex/progress';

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

describe('one at a time (owner 12/31)', () => {
  const run = (seconds: number, here: (t: number) => boolean, coming: (t: number) => boolean = () => false) => {
    const sk = new Seeker();
    const launches: number[] = [], beckons: number[] = [];
    for (let i = 1; i <= seconds * 10; i++) {
      const t = i / 10;
      const r = sk.update(0.1, here(t), coming(t));
      if (r.launch) launches.push(Math.round(t));
      if (r.beckon) beckons.push(Math.round(t));
    }
    return { launches, beckons };
  };

  it('brings the one being looked for after 3 s away, and again while it stays away', () => {
    expect(run(10, () => false).launches).toEqual([3, 6, 9]);
  });

  it('does not send another while one is on its way', () => {
    // the tide launched at 3 s takes until 9 s to land; nothing more is sent before then
    expect(run(10, () => false, (t) => t > 3 && t < 9).launches).toEqual([3, 9]);
  });

  it('never brings it while it is on the sea, and beckons after 8 s, then every 6 s', () => {
    const r = run(30, () => true);
    expect(r.launches).toEqual([]);
    expect(r.beckons).toEqual([8, 14, 20, 26]);
  });

  it('starts the wait again when it comes back', () => {
    // on the sea 0–10 s, away 10–20 s, back from 20 s
    const r = run(32, (t) => t <= 10 || t > 20);
    expect(r.beckons).toEqual([8, 28]);
    expect(r.launches).toEqual([13, 16, 19]);
  });
});
