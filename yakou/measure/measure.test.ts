// Reproduces the measurements of spec 3.4. Not part of `npm test`; run with `npm run measure`.
// RUNS and MINUTES can be lowered through env for a quick look: RUNS=8 MINUTES=10 npm run measure
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SIM } from '../src/config';
import { Life, gridSize } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { SEED_PATTERNS, plant, populate } from '../src/sim/seeds';
import { Tide, tideInterval } from '../src/sim/tide';

const RUNS = Number(process.env.RUNS ?? 40);
const MINUTES = Number(process.env.MINUTES ?? 30);
const GENS = MINUTES * 60 * SIM.gensPerSecond;
const DT = 1 / SIM.gensPerSecond;

const results: Record<string, unknown> = {};

function measure(w: number, h: number): void {
  let alive = 0, births = 0, elder = 0, samples = 0;
  const grown = { R: [0, 0], Pi: [0, 0] } as Record<'R' | 'Pi', [number, number]>;
  let minAlive = Infinity;
  for (let run = 0; run < RUNS; run++) {
    const rng = createRng(1000 + run);
    const life = new Life(w, h);
    populate(life, rng);
    const tide = new Tide(rng);
    for (let g = 0; g < GENS; g++) {
      tide.update(DT, life);
      life.step();
      // skip the first minute so the opening burst does not dominate
      if (g >= 300 && g % 10 === 0) {
        const pop = life.population();
        let old = 0;
        for (let i = 0; i < life.cells.length; i++) if (life.cells[i] && life.age[i]! >= 300) old++;
        alive += pop / (w * h); births += life.births; elder += pop ? old / pop : 0; samples++;
        if (pop < minAlive) minAlive = pop;
      }
      // tap probe: every 3 s on a copy, plant a tap seed and see whether it grew 5 s later
      if (g % 15 === 7 && g >= 300) {
        const kind = g % 30 === 7 ? 'R' : 'Pi';
        const probe = Life.resizedFrom(life, w, h);
        const x = rng.int(w), y = rng.int(h);
        plant(probe, SEED_PATTERNS[kind], x, y, rng.int(8), 4);
        for (let k = 0; k < 25; k++) probe.step();
        let near = 0;
        for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) near += probe.get(x + dx, y + dy);
        const g0 = grown[kind];
        g0[1]++;
        if (near > SEED_PATTERNS[kind].length) g0[0]++;
      }
    }
  }
  results[`${w}x${h}`] = {
    alive: alive / samples, births: births / samples, elder: elder / samples,
    tapR: grown.R[0] / grown.R[1], tapPi: grown.Pi[0] / grown.Pi[1], minAlive, runs: RUNS, minutes: MINUTES,
  };
  if (process.env.MEASURE_OUT) writeFileSync(process.env.MEASURE_OUT, JSON.stringify(results, null, 2));
  const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;
  console.log(
    `\n${w}×${h} (${w * h} cells, tide every ${tideInterval(w * h).toFixed(1)} s), ${RUNS} runs × ${MINUTES} min\n` +
    `  alive            ${pct(alive / samples)}   (target 4–7%; spec measured 5.3%)\n` +
    `  births / gen     ${(births / samples).toFixed(0)}\n` +
    `  age ≥ 300        ${pct(elder / samples)}   (spec ~15%)\n` +
    `  tap seed grows   R ${pct(grown.R[0] / grown.R[1])}, Pi ${pct(grown.Pi[0] / grown.Pi[1])}   (spec R 92%, Pi 95%)\n` +
    `  lowest alive     ${minAlive} cells`,
  );
}

// the boards the two reference screens actually get (v2 6 changed the cell size; was 160×90 and 65×141)
for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  const g = gridSize(w, h);
  it(`${g.cols}×${g.rows} (${w}×${h})`, () => measure(g.cols, g.rows), 3_600_000);
}
