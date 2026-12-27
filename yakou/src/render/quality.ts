import { QUALITY } from '../config';

export interface QualityLevel {
  /** multiplier on the device pixel ratio */
  resolution: number;
  /** multiplier on mote density */
  particles: number;
  /** bloom blur iterations */
  blur: number;
}

/**
 * 7.3: when the 2-second average falls below target, step down: resolution first, then motes, then blur.
 * Never steps back up within a visit, so the picture does not flicker between levels.
 */
export class Quality {
  level = 0;
  private sum = 0;
  private frames = 0;
  private windowStart = -1;
  private settle = 0;

  constructor(private target: number) {}

  get current(): QualityLevel {
    return QUALITY.levels[this.level]!;
  }

  /** Feed one frame (time in seconds). Returns true when the level changed. */
  frame(now: number, dt: number): boolean {
    if (this.windowStart < 0) { this.windowStart = now; return false; }
    if (this.settle > 0) { this.settle -= dt; this.windowStart = now; this.sum = 0; this.frames = 0; return false; }
    this.sum += dt; this.frames++;
    if (now - this.windowStart < QUALITY.windowSeconds) return false;
    const fps = this.frames / Math.max(1e-6, this.sum);
    this.windowStart = now; this.sum = 0; this.frames = 0;
    if (fps < this.target * QUALITY.tolerance && this.level < QUALITY.levels.length - 1) {
      this.level++;
      this.settle = QUALITY.settleSeconds;
      return true;
    }
    return false;
  }
}
