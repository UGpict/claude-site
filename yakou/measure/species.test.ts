// Owner 12/31 (one at a time): each species in turn is the one being looked for. How long after it becomes the target is it
// on the board? It is collected the moment it appears (a person's reaction time is not counted), so this is the sea's side.
// Not part of `npm test`; run with `npx vitest run measure/species --silent=false`. RUNS / MINUTES via env.
// The real page scans every generation and runs the seeker every frame; this does both once per generation.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SIM } from '../src/config';
import { Life, gridSize } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { populate } from '../src/sim/seeds';
import { Tide } from '../src/sim/tide';
import { detect } from '../src/dex/detector';
import { Seeker, carryRadius, speciesCells } from '../src/dex/progress';
import { SPECIES } from '../src/dex/patterns';

const RUNS = Number(process.env.RUNS ?? 12);
const MINUTES = Number(process.env.MINUTES ?? 10);
const results: Record<string, unknown> = {};

function run(w: number, h: number, gps: number): void {
  const dt = 1 / gps;
  const waits: number[][] = SPECIES.map(() => []);
  const totals: number[] = [];
  for (let r = 0; r < RUNS; r++) {
    const rng = createRng(7000 + r);
    const life = new Life(w, h);
    populate(life, rng);
    const tide = new Tide(rng);
    const seeker = new Seeker();
    const collected = new Set<number>();
    let since = 0, t = 0;
    for (let g = 0; g < MINUTES * 60 * gps && collected.size < SPECIES.length; g++) {
      life.step();
      tide.update(dt, life);
      t += dt;
      const want = SPECIES.find((sp) => !collected.has(sp.id))!.id;
      const cells = speciesCells(want);
      const here = detect(life).some((f) => f.id === want);
      if (here) {
        waits[want - 1]!.push(t - since);
        collected.add(want);
        since = t;
        seeker.reset();
        continue;
      }
      const m = Math.min(8, Math.floor(Math.min(w, h) / 4));
      if (seeker.update(dt, false, tide.runs.some((x) => x.cargo.cells === cells)).launch) {
        tide.launch({ cells, x: m + rng.int(w - 2 * m), y: m + rng.int(h - 2 * m), o: rng.int(8), clearRadius: carryRadius(want) });
      }
    }
    totals.push(collected.size === SPECIES.length ? t : Infinity);
    SPECIES.forEach((sp, i) => { if (!collected.has(sp.id)) waits[i]!.push(Infinity); });
  }
  const rows = SPECIES.map((sp, i) => {
    const v = [...waits[i]!].sort((a, b) => a - b);
    return { id: sp.id, name: sp.name, median: v[Math.floor(v.length / 2)]!, worst: v[v.length - 1]! };
  });
  const tt = [...totals].sort((a, b) => a - b);
  results[`${w}x${h}@${gps}`] = { rows, allMedian: tt[Math.floor(tt.length / 2)], allWorst: tt[tt.length - 1], runs: RUNS, minutes: MINUTES };
  if (process.env.SPECIES_OUT) writeFileSync(process.env.SPECIES_OUT, JSON.stringify(results, null, 2));
  const s = (v: number): string => (Number.isFinite(v) ? `${v.toFixed(0)} s` : 'never');
  console.log(`\n${w}×${h} at ${gps} gen/s, ${RUNS} runs — wait from becoming the target to being on the board`);
  for (const r of rows) console.log(`  ${String(r.id).padStart(2)} ${r.name.padEnd(12)} median ${s(r.median).padStart(6)}  worst ${s(r.worst)}`);
  console.log(`  all 12: median ${s(tt[Math.floor(tt.length / 2)]!)}  worst ${s(tt[tt.length - 1]!)}`);
}

for (const [cw, ch] of [[1440, 900], [390, 844]] as const) {
  const { cols, rows } = gridSize(cw, ch);
  it(`${cols}x${rows} at ${SIM.gensPerSecond} gen/s`, () => run(cols, rows, SIM.gensPerSecond), 1_800_000);
  it(`${cols}x${rows} reduced motion (${SIM.gensPerSecondReduced} gen/s)`, () => run(cols, rows, SIM.gensPerSecondReduced), 1_800_000);
}
