import { describe, expect, it } from 'vitest';
import { FX } from '../src/config';
import { Effects } from '../src/render/effects';

describe('tap effects do not pile up (v2 8.1)', () => {
  it('a lone tap is full strength', () => {
    const fx = new Effects();
    fx.ripple(100, 100, 0);
    fx.glow(100, 100, 0);
    expect(fx.ripples[0]!.k).toBe(1);
    expect(fx.glows[0]!.k).toBe(1);
  });

  it('ten quick taps on one spot add up to far less than ten taps', () => {
    const fx = new Effects();
    for (let i = 0; i < 10; i++) { fx.ripple(200, 200, i * 0.15); fx.glow(200, 200, i * 0.15); }
    const sum = fx.glows.slice(-FX.maxRipples).reduce((s, g) => s + g.k, 0);
    expect(sum).toBeLessThan(4);
    for (const g of fx.glows) expect(g.k).toBeGreaterThanOrEqual(FX.tapStackFloor);
  });

  it('taps far apart or long apart stay full strength', () => {
    const fx = new Effects();
    fx.glow(100, 100, 0);
    fx.glow(100 + FX.tapStackRadius + 1, 100, 0.1);
    fx.glow(100, 100, FX.tapStackSeconds + 0.1);
    expect(fx.glows.map((g) => g.k)).toEqual([1, 1, 1]);
  });
});

describe('the drag light trails the finger and coasts (v2 8.2)', () => {
  const step = (fx: Effects, seconds: number, t0: number): number => {
    let t = t0;
    for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; fx.update(1 / 60, t); }
    return t;
  };

  it('lags behind a moving finger and catches up', () => {
    const fx = new Effects();
    fx.dragStart(0, 0, 0);
    fx.dragMove(300, 0);
    step(fx, 0.05, 0);
    const early = fx.wake.at(-1)!.x;
    expect(early).toBeLessThan(300 * 0.5);
    step(fx, 1, 0.05);
    expect(fx.wake.at(-1)!.x).toBeGreaterThan(300 - FX.wakeSpacing - 1);
  });

  it('keeps going a little after release, then stops', () => {
    const fx = new Effects();
    fx.dragStart(0, 0, 0);
    let t = 0;
    for (let i = 1; i <= 30; i++) { fx.dragMove(i * 20, 0); t = step(fx, 1 / 60, t); }
    const atRelease = fx.wake.at(-1)!.x;
    fx.dragEnd();
    t = step(fx, 2, t);
    const coasted = fx.wake.at(-1)!.x;
    expect(coasted).toBeGreaterThan(atRelease);
    expect(coasted - atRelease).toBeLessThan(600);
    const n = fx.wake.length;
    step(fx, 1, t);
    expect(fx.wake.length).toBe(n);
  });

  it('has no inertia when motion is reduced', () => {
    const fx = new Effects();
    fx.distort = false;
    fx.dragStart(0, 0, 0);
    let t = 0;
    for (let i = 1; i <= 30; i++) { fx.dragMove(i * 20, 0); t = step(fx, 1 / 60, t); }
    const n = fx.wake.length;
    fx.dragEnd();
    step(fx, 1, t);
    expect(fx.wake.length).toBe(n);
  });

  it('the trail lasts 3–5 s', () => {
    expect(FX.wakeSeconds).toBeGreaterThanOrEqual(3);
    expect(FX.wakeSeconds).toBeLessThanOrEqual(5);
  });
});
