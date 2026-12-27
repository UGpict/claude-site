import { FX } from '../config';

export interface Ripple { x: number; y: number; t0: number }
export interface WakePoint { x: number; y: number; dx: number; dy: number; t0: number }
export interface Streak { x0: number; y0: number; x1: number; y1: number; p: number }

/** Short-lived water effects, in css px. Times are on the renderer's clock. */
export class Effects {
  ripples: Ripple[] = [];
  wake: WakePoint[] = [];
  streaks: Streak[] = [];
  /** false when motion is reduced: ripples light up without bending the water (7.5) */
  distort = true;
  private lastWake: WakePoint | null = null;

  ripple(x: number, y: number, now: number): void {
    this.ripples.push({ x, y, t0: now });
    if (this.ripples.length > FX.maxRipples) this.ripples.shift();
  }

  /** Add a wake sample; samples closer than FX.wakeSpacing are skipped. */
  wakeTo(x: number, y: number, now: number): void {
    const l = this.lastWake;
    let dx = 0, dy = 0;
    if (l) {
      dx = x - l.x; dy = y - l.y;
      const d = Math.hypot(dx, dy);
      if (d < FX.wakeSpacing) return;
      dx /= d; dy /= d;
    }
    const p = { x, y, dx, dy, t0: now };
    this.wake.push(p);
    this.lastWake = p;
    if (this.wake.length > FX.wakePoints) this.wake.shift();
  }

  endWake(): void { this.lastWake = null; }

  prune(now: number): void {
    this.ripples = this.ripples.filter((r) => now - r.t0 < FX.rippleSeconds);
    this.wake = this.wake.filter((w) => now - w.t0 < FX.wakeSeconds);
  }
}
