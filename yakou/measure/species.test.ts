// Phase 3 (v2 10): with the sea slowed to 1 gen/s, do all 12 species still appear, and how soon?
// Not part of `npm test`; run with `npx vitest run measure/species --silent=false`. RUNS / MINUTES via env.
// Nothing is collected, so the guarantee runs on its time rules only (the worst case for 1–9 and Beacon).
// The real page keeps scanning every generation; this does the same.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SIM } from '../src/config';
import { Life, gridSize } from '../src/sim/life';
import { createRng } from '../src/sim/rng';
import { populate } from '../src/sim/seeds';
import { Tide } from '../src/sim/tide';
import { detect } from '../src/dex/detector';
import { Guarantee, carryRadius, speciesCells } from '../src/dex/progress';
import { SPECIES } from '../src/dex/patterns';

const RUNS = Number(process.env.RUNS ?? 12);
const MINUTES = Number(process.env.MINUTES ?? 10);
const results: Record<string, unknown> = {};

function run(w: number, h: number, gps: number): void {
  const dt = 1 / gps;
  const first: number[][] = SPECIES.map(() => []);
  for (let r = 0; r < RUNS; r++) {
    const rng = createRng(7000 + r);
    const life = new Life(w, h);
    populate(life, rng);
    const tide = new Tide(rng);
    const guarantee = new Guarantee();
    const seen = new Set<number>();
    const at = new Map<number, number>();
    for (let g = 0; g < MINUTES * 60 * gps; g++) {
      life.step();
      tide.update(dt, life);
      const found = detect(life);
      for (const f of found) {
        seen.add(f.id);
        if (!at.has(f.id)) at.set(f.id, (g + 1) * dt);
      }
      // the page updates the guarantee every frame on shown time; once per generation is the same at this resolution
      for (const id of guarantee.update(dt, new Set(), seen, found.map((f) => f.id))) {
        tide.launch({ cells: speciesCells(id), x: rng.int(w), y: rng.int(h), o: rng.int(8), clearRadius: carryRadius(id) });
      }
    }
    SPECIES.forEach((sp, i) => first[i]!.push(at.get(sp.id) ?? Infinity));
  }
  const rows = SPECIES.map((sp, i) => {
    const t = [...first[i]!].sort((a, b) => a - b);
    const ok = t.filter(Number.isFinite);
    return { id: sp.id, name: sp.name, seenRuns: ok.length, median: t[Math.floor(t.length / 2)]!, worst: t[t.length - 1]! };
  });
  results[`${w}x${h}@${gps}`] = { rows, runs: RUNS, minutes: MINUTES };
  if (process.env.SPECIES_OUT) writeFileSync(process.env.SPECIES_OUT, JSON.stringify(results, null, 2));
  const s = (v: number): string => (Number.isFinite(v) ? `${v.toFixed(0)} s` : 'never');
  console.log(`\n${w}×${h} at ${gps} gen/s, ${RUNS} runs × ${MINUTES} min — first time on the board (nothing collected)`);
  for (const r of rows) console.log(`  ${String(r.id).padStart(2)} ${r.name.padEnd(12)} seen in ${r.seenRuns}/${RUNS}  median ${s(r.median).padStart(6)}  worst ${s(r.worst)}`);
}

for (const [cw, ch] of [[1440, 900], [390, 844]] as const) {
  const { cols, rows } = gridSize(cw, ch);
  it(`${cols}x${rows} at ${SIM.gensPerSecond} gen/s`, () => run(cols, rows, SIM.gensPerSecond), 1_800_000);
  it(`${cols}x${rows} reduced motion (${SIM.gensPerSecondReduced} gen/s)`, () => run(cols, rows, SIM.gensPerSecondReduced), 1_800_000);
}
