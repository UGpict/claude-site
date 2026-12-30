import { SEEDS, SIM, TIDE } from '../config';
import type { Life } from './life';
import type { Rng } from './rng';
import { ALL_SEEDS, SEED_PATTERNS, plant, type Cells } from './seeds';

/** What the tide carries and where it lands (a random seed, or a creature for the dex guarantee). */
export interface TideCargo {
  cells: Cells;
  x: number;
  y: number;
  o: number;
  clearRadius: number;
}

/** A streak that is travelling and will plant its cargo on arrival. */
export interface TideRun {
  cargo: TideCargo;
  /** start point in cells (may lie outside the board: it comes in from the edge) */
  fromX: number;
  fromY: number;
  /** seconds since the streak set off */
  t: number;
}

/** Seconds between tides for a board of `cells` cells (3.3). */
export function tideInterval(cells: number): number {
  return Math.min(TIDE.maxSeconds, TIDE.baseSeconds * Math.max(1, TIDE.referenceCells / cells));
}

/**
 * The tide (3.3): every interval, a faint streak crosses the water and a seed sprouts where it ends.
 * Time is counted in seconds while the tab is visible, so reduced motion does not change the rhythm.
 */
export class Tide {
  elapsed = 0;
  runs: TideRun[] = [];
  private queue: TideCargo[] = [];

  constructor(private rng: Rng) {}

  /** Ask the next tide to carry this pattern instead of a random seed. */
  carry(cargo: TideCargo): void {
    this.queue.push(cargo);
  }

  /** Advance by dt seconds. Returns the cargos that landed this call. */
  update(dt: number, life: Life): TideCargo[] {
    const landed: TideCargo[] = [];
    this.elapsed += dt;
    const interval = tideInterval(life.w * life.h);
    // low water: a thin board gets the next tide early (but never more often than lowGapSeconds)
    const low = this.elapsed >= TIDE.lowGapSeconds && this.runs.length === 0 && life.population() < TIDE.lowCells;
    if (low) {
      this.elapsed = 0;
      this.launch(this.queue.shift() ?? this.randomCargo(life));
    } else if (this.elapsed >= interval) {
      this.elapsed -= interval;
      this.launch(this.queue.shift() ?? this.randomCargo(life));
    }
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i]!;
      r.t += dt;
      if (r.t >= TIDE.streakSeconds) {
        const c = r.cargo;
        plant(life, c.cells, c.x, c.y, c.o, c.clearRadius);
        landed.push(c);
        this.runs.splice(i, 1);
      }
    }
    return landed;
  }

  /** Send a streak now (also used by the dex guarantee). */
  launch(cargo: TideCargo): void {
    const ang = this.rng.next() * Math.PI * 2;
    const len = TIDE.streakLengthCells;
    this.runs.push({ cargo, fromX: cargo.x - Math.cos(ang) * len, fromY: cargo.y - Math.sin(ang) * len, t: 0 });
  }

  private randomCargo(life: Life): TideCargo {
    const kind = ALL_SEEDS[this.rng.int(ALL_SEEDS.length)]!;
    return {
      cells: SEED_PATTERNS[kind],
      x: this.rng.int(life.w),
      y: this.rng.int(life.h),
      o: this.rng.int(8),
      clearRadius: SEEDS.clearRadius,
    };
  }
}
