// Long idle check (owner request, 2026-12-28): does the sea get overcrowded when left alone for an hour?
// Not part of `npm test`; run with `npx vitest run measure/longrun --silent=false`. RUNS / MINUTES via env.
// Reports the live share per 10-minute block (mean and peak), the share of time above 10%, and how much of the sea is
// old still life (age ≥ 300 gens), the part that would pile up as a static crowd.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SIM } from '../src/config';
import { Life, gridSize } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { populate } from '../src/sim/seeds';
import { Tide } from '../src/sim/tide';

const RUNS = Number(process.env.RUNS ?? 10);
const MINUTES = Number(process.env.MINUTES ?? 60);
const DT = 1 / SIM.gensPerSecond;
const results: Record<string, unknown> = {};

function longRun(w: number, h: number): void {
  const blocks = Math.ceil(MINUTES / 10);
  const sum = new Array(blocks).fill(0), n = new Array(blocks).fill(0), peak = new Array(blocks).fill(0), old = new Array(blocks).fill(0);
  let over10 = 0, samples = 0;
  for (let run = 0; run < RUNS; run++) {
    const rng = createRng(5000 + run);
    const life = new Life(w, h);
    populate(life, rng);
    const tide = new Tide(rng);
    for (let g = 0; g < MINUTES * 60 * SIM.gensPerSecond; g++) {
      tide.update(DT, life);
      life.step();
      if (g % 5) continue;
      const b = Math.floor(g * DT / 600);
      const pop = life.population();
      const share = pop / (w * h);
      let o = 0;
      for (let i = 0; i < life.cells.length; i++) if (life.cells[i] && life.age[i]! >= 300) o++;
      sum[b] += share; n[b]++; peak[b] = Math.max(peak[b], share); old[b] += pop ? o / pop : 0;
      if (share > 0.1) over10++;
      samples++;
    }
  }
  const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;
  const rows = sum.map((s, b) => ({ minutes: `${b * 10}-${b * 10 + 10}`, mean: s / n[b], peak: peak[b], oldShare: old[b] / n[b] }));
  results[`${w}x${h}`] = { rows, over10: over10 / samples, runs: RUNS, minutes: MINUTES };
  if (process.env.MEASURE_OUT) writeFileSync(process.env.MEASURE_OUT, JSON.stringify(results, null, 2));
  console.log(`\n${w}×${h}, ${RUNS} runs × ${MINUTES} min — time above 10%: ${pct(over10 / samples)}`);
  for (const r of rows) console.log(`  ${r.minutes.padEnd(7)} min  mean ${pct(r.mean)}  peak ${pct(r.peak)}  old still life ${pct(r.oldShare)}`);
}

for (const [cw, ch] of [[1440, 900], [390, 844]] as const) {
  const { cols, rows } = gridSize(cw, ch);
  it(`${cols}x${rows} for an hour`, () => longRun(cols, rows), 600_000);
}
