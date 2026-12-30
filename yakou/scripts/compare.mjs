// Contact sheet for Phase 1 (v2 14): columns are looks, rows are times. Reads shots/look/<label>/.
// Usage: node scripts/compare.mjs --cols=before:before,deep:r7,plankton:r7,fluid:r7 --size=desktop --seed=1
//          --times=0,10,60,180,600 --out=shots/look/compare-desktop-s1.png
import sharp from 'sharp';
import { existsSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const cols = arg('cols', 'before:before,deep:final,plankton:final,fluid:final').split(',').map((c) => c.split(':'));
const size = arg('size', 'desktop');
const seed = arg('seed', '1');
const times = arg('times', '0,10,60,180,600').split(',');
const out = arg('out', `shots/look/compare-${size}-s${seed}.png`);
const NAMES = { before: '改修前', before2: '改修前', deep: 'A 静かな深海', plankton: 'B 夜光虫の海', plankton2: 'B2 調整版', fluid: 'C 水中に溶ける光', p4: '最終（Phase 4）' };

const W = size === 'phone' ? 195 : 360;
const H = size === 'phone' ? 422 : 225;
const pad = 8, head = 34, side = 56;
const width = side + cols.length * (W + pad) + pad, height = head + times.length * (H + pad) + pad;
const text = (s, x, y, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="#B9CFD1" font-family="Zen Kaku Gothic New, Yu Gothic, sans-serif" font-size="15" text-anchor="${anchor}">${s}</text>`;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
cols.forEach(([style], i) => { svg += text(NAMES[style] ?? style, side + pad + i * (W + pad) + W / 2, 23, 'middle'); });
times.forEach((t, j) => { svg += text(`${t}秒`, 8, head + j * (H + pad) + H / 2 + 5); });
svg += '</svg>';

const layers = [{ input: Buffer.from(svg), left: 0, top: 0 }];
for (const [i, [style, label]] of cols.entries()) {
  for (const [j, t] of times.entries()) {
    const file = `shots/look/${label}/${style === 'before' ? 'before' : style}-${size}-s${seed}-${t}s.png`;
    if (!existsSync(file)) { console.warn('missing', file); continue; }
    layers.push({ input: await sharp(file).resize(W, H).png().toBuffer(), left: side + pad + i * (W + pad), top: head + j * (H + pad) });
  }
}
await sharp({ create: { width, height, channels: 3, background: '#02080c' } }).composite(layers).png().toFile(out);
console.log(out);
