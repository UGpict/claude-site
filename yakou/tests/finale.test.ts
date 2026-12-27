import { describe, expect, it } from 'vitest';
import { buildOuter } from '../src/scene/finale';
import { createRng } from '../src/sim/rng';

describe('finale outer grid (spec 5)', () => {
  for (const seed of [1, 2, 3, 99, 12345]) {
    it(`our sea (Blinker centre) survives 500 generations, seed ${seed}`, () => {
      const life = buildOuter(createRng(seed));
      const cx = Math.floor(life.w / 2), cy = Math.floor(life.h / 2);
      const before = life.population();
      for (let g = 0; g < 500; g++) {
        life.step();
        expect(life.get(cx, cy)).toBe(1);
      }
      // nothing grows or dies out: the population only breathes with the oscillators
      expect(Math.abs(life.population() - before)).toBeLessThan(before * 0.2);
    });
  }
});
