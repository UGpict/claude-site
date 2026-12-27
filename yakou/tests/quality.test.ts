import { describe, expect, it } from 'vitest';
import { QUALITY } from '../src/config';
import { Quality } from '../src/render/quality';

function run(q: Quality, fps: number, seconds: number, t0 = 0): number {
  const dt = 1 / fps;
  let t = t0;
  for (let i = 0; i < seconds * fps; i++) { t += dt; q.frame(t, dt); }
  return t;
}

describe('quality steps (spec 7.3)', () => {
  it('stays at full quality at 60 fps', () => {
    const q = new Quality(60);
    run(q, 60, 30);
    expect(q.level).toBe(0);
  });
  it('drops resolution first, then motes, then blur, and stops at the last level', () => {
    const q = new Quality(60);
    const seen = [q.current];
    let t = 0;
    for (let i = 0; i < 20; i++) { const before = q.level; t = run(q, 30, 3.5, t); if (q.level !== before) seen.push(q.current); }
    expect(q.level).toBe(QUALITY.levels.length - 1);
    const firstMote = seen.findIndex((l) => l.particles < 1);
    const firstBlur = seen.findIndex((l) => l.blur < 2);
    const lastRes = seen.map((l) => l.resolution).lastIndexOf(seen[seen.length - 1]!.resolution);
    expect(seen[1]!.resolution).toBeLessThan(1);
    expect(firstMote).toBeGreaterThan(1);
    expect(firstBlur).toBeGreaterThan(firstMote);
    expect(lastRes).toBeGreaterThan(0);
  });
  it('a phone at 40 fps is fine against its 30 fps target', () => {
    const q = new Quality(30);
    run(q, 40, 30);
    expect(q.level).toBe(0);
  });
});
