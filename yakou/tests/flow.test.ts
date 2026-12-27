import { describe, expect, it } from 'vitest';
import { STYLES } from '../src/config';
import { flow, toBoard, toShown } from '../src/render/flow';

// v2 7.1: the current moves where light is shown; taps and hit tests must land on the same board cell
describe('current (v2 7.1)', () => {
  for (const [name, st] of Object.entries(STYLES)) {
    it(`${name}: toBoard undoes toShown to within 0.05 cell`, () => {
      let worst = 0;
      for (let i = 0; i < 2000; i++) {
        const x = (i * 37.3) % 96, y = (i * 17.9) % 60, t = i * 1.7;
        const [sx, sy] = toShown(x, y, t, st.currentStrength, st.currentSpeed);
        const [bx, by] = toBoard(sx, sy, t, st.currentStrength, st.currentSpeed);
        worst = Math.max(worst, Math.hypot(bx - x, by - y));
      }
      expect(worst).toBeLessThan(0.05);
    });
  }
  it('stays small and never drifts one way: the mean over 10 minutes is near zero', () => {
    const st = STYLES.fluid;
    let mx = 0, my = 0, peak = 0;
    const n = 6000;
    for (let i = 0; i < n; i++) {
      const [dx, dy] = flow(30, 20, i * 0.1, st.currentStrength, st.currentSpeed);
      mx += dx / n; my += dy / n; peak = Math.max(peak, Math.hypot(dx, dy));
    }
    expect(peak).toBeLessThanOrEqual(st.currentStrength * 1.3);
    expect(Math.hypot(mx, my)).toBeLessThan(st.currentStrength * 0.25);
  });
  it('neighbouring cells move almost together, so a swarm keeps its shape', () => {
    const st = STYLES.fluid;
    let worst = 0;
    for (let i = 0; i < 500; i++) {
      const t = i * 1.3, x = (i * 7.1) % 96, y = (i * 3.3) % 60;
      const a = flow(x, y, t, st.currentStrength, st.currentSpeed), b = flow(x + 3, y + 3, t, st.currentStrength, st.currentSpeed);
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    expect(worst).toBeLessThan(0.6);
  });
});
