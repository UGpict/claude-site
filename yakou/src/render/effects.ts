import { FX } from '../config';

/** k: strength after the pile-up cap (1 for a lone tap) */
export interface Ripple { x: number; y: number; t0: number; k: number }
/** the soft light where a tap planted life (v2 8.1); t0 is the press time so its timeline starts at the touch */
export interface Glow { x: number; y: number; t0: number; k: number }
export interface WakePoint { x: number; y: number; dx: number; dy: number; t0: number }
export interface Streak { x0: number; y0: number; x1: number; y1: number; p: number }

/**
 * Short-lived water effects, in css px. Times are on the renderer's clock.
 * Phase 2 (v2 8): a tap gets a ripple at once and, if it plants, a light that rises, spreads and hands over to the cells;
 * repeated taps nearby are weaker so light and ripples never pile up; a drag is drawn by a "lure" that trails the finger,
 * keeps a little inertia after release, and leaves a wake that fades over a few seconds.
 */
export class Effects {
  ripples: Ripple[] = [];
  glows: Glow[] = [];
  wake: WakePoint[] = [];
  streaks: Streak[] = [];
  /** false when motion is reduced: ripples light up without bending the water, and a drag has no inertia (7.5) */
  distort = true;
  private lastWake: WakePoint | null = null;
  private lure: { x: number; y: number; vx: number; vy: number } | null = null;
  private target: { x: number; y: number } | null = null;

  /** How much is already going on near (x, y): recent effects within FX.tapStackRadius, each counted by its own strength. */
  private crowd(list: { x: number; y: number; t0: number; k: number }[], x: number, y: number, now: number): number {
    let n = 0;
    for (const r of list) {
      if (now - r.t0 > FX.tapStackSeconds) continue;
      if (Math.hypot(r.x - x, r.y - y) < FX.tapStackRadius) n += r.k;
    }
    return n;
  }

  private stacked(n: number): number {
    return Math.max(FX.tapStackFloor, 1 / (1 + FX.tapStackFalloff * n));
  }

  ripple(x: number, y: number, now: number): void {
    this.ripples.push({ x, y, t0: now, k: this.stacked(this.crowd(this.ripples, x, y, now)) });
    if (this.ripples.length > FX.maxRipples) this.ripples.shift();
  }

  glow(x: number, y: number, t0: number): void {
    this.glows.push({ x, y, t0, k: this.stacked(this.crowd(this.glows, x, y, t0)) });
    if (this.glows.length > FX.maxRipples) this.glows.shift();
  }

  dragStart(x: number, y: number, now: number): void {
    this.lure = { x, y, vx: 0, vy: 0 };
    this.target = { x, y };
    this.lastWake = null;
    this.addWake(x, y, now);
  }

  dragMove(x: number, y: number): void {
    if (this.target) { this.target.x = x; this.target.y = y; }
  }

  /** the finger left; the lure drifts on and slows (none when motion is reduced) */
  dragEnd(): void {
    this.target = null;
  }

  /** Move the lure: trail the finger while it is down, coast with decaying speed after. */
  update(dt: number, now: number): void {
    const l = this.lure;
    if (!l || dt <= 0) return;
    if (this.target) {
      const k = 1 - Math.exp(-dt / FX.wakeLag);
      const nx = l.x + (this.target.x - l.x) * k, ny = l.y + (this.target.y - l.y) * k;
      l.vx = (nx - l.x) / dt; l.vy = (ny - l.y) / dt;
      l.x = nx; l.y = ny;
    } else {
      if (!this.distort) { this.lure = null; this.lastWake = null; return; }
      const d = Math.exp(-dt / FX.wakeInertia);
      l.vx *= d; l.vy *= d;
      l.x += l.vx * dt; l.y += l.vy * dt;
      if (Math.hypot(l.vx, l.vy) < FX.wakeStopSpeed) { this.lure = null; this.lastWake = null; return; }
    }
    this.addWake(l.x, l.y, now);
  }

  /** Add a wake sample; samples closer than FX.wakeSpacing are skipped. */
  private addWake(x: number, y: number, now: number): void {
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

  prune(now: number): void {
    this.ripples = this.ripples.filter((r) => now - r.t0 < FX.rippleSeconds);
    this.glows = this.glows.filter((g) => now - g.t0 < FX.tapFade[1]);
    this.wake = this.wake.filter((w) => now - w.t0 < FX.wakeSeconds);
  }
}
