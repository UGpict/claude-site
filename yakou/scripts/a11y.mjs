// Phase 4 (v2 12): accessibility on the built page, desktop and phone.
// Names on every control, visible keyboard focus, touch targets (HIG: 44 pt), text contrast against the real sea
// behind it (text is hidden for a second screenshot to read the background), and the user's contrast setting.
// Usage: node scripts/a11y.mjs [--dist=<built dir>]  → prints a table and exits 1 if a check fails
import { preview } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';

const dist = process.argv.find((a) => a.startsWith('--dist='))?.slice(7) ?? '../public/portfolio/yakou';
const server = await preview({ preview: { port: 5204, strictPort: true }, build: { outDir: dist }, logLevel: 'error' });
const base = 'http://localhost:5204/portfolio/yakou/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const rows = [];
const add = (vp, check, ok, value, target) => rows.push({ vp, check, status: ok ? 'pass' : 'FAIL', value, target });

const lum = ([r, g, b]) => {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

async function contrast(page, vp, sel, name, min) {
  const info = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || !el.getClientRects().length) return null;
    // the box of the text itself: a full-width block would count bright water far from the words
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    let a = 1;
    for (let e = el; e; e = e.parentElement) a *= Number(getComputedStyle(e).opacity);
    const m = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
    return { box: { x: Math.max(0, Math.floor(r.left)), y: Math.max(0, Math.floor(r.top)), width: Math.ceil(r.width), height: Math.ceil(r.height) }, rgb: m.slice(0, 3), alpha: (m[3] ?? 1) * a };
  }, sel);
  if (!info) return add(vp, `contrast ${name}`, false, 'not shown', `≥ ${min}:1`);
  await page.addStyleTag({ content: `${sel}, ${sel} * { color: transparent !important; }` }).then((h) => h.evaluate((n) => n.setAttribute('data-a11y', '1')));
  const png = await page.screenshot({ clip: info.box });
  await page.evaluate(() => document.querySelectorAll('style[data-a11y]').forEach((n) => n.remove()));
  const { data, info: im } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  // the brightest background pixel under the text: the worst case for light text
  let worst = [0, 0, 0], wl = -1;
  for (let i = 0; i < data.length; i += im.channels) {
    const p = [data[i], data[i + 1], data[i + 2]], l = lum(p);
    if (l > wl) { wl = l; worst = p; }
  }
  const fg = info.rgb.map((c, i) => c * info.alpha + worst[i] * (1 - info.alpha));
  const r = ratio(fg, worst);
  add(vp, `contrast ${name}`, r >= min, `${r.toFixed(1)}:1 (opacity ${info.alpha.toFixed(2)})`, `≥ ${min}:1`);
}

for (const [vp, size, touch] of [['desktop', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  await page.goto(`${base}?seed=1`);
  await page.waitForTimeout(3200); // after the intro's 1.4 s fade-in (computed opacity does not show a running transition)
  await contrast(page, vp, '#intro h1', 'intro title', 3); // 34 px: large text, 3:1 (WCAG 1.4.3)
  await contrast(page, vp, '#intro p', 'intro line', 4.5);
  await contrast(page, vp, '.back', 'back link', 3); // before the UI fades for idleness
  await page.waitForTimeout(5800); // the first hint comes after TOUCH.hintDelaySeconds (7 s)

  const lang = await page.evaluate(() => document.documentElement.lang);
  add(vp, 'lang', lang === 'ja', lang || 'none', 'ja');
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, a, input')]
    .filter((e) => e.getClientRects().length)
    .filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim()))
    .map((e) => e.outerHTML.slice(0, 60)));
  add(vp, 'control names', unnamed.length === 0, unnamed.length ? unnamed.join(' | ') : 'all named', 'every control');

  // touch targets: HIG asks for 44×44 pt hit areas
  const small = await page.evaluate(() => [...document.querySelectorAll('button, a, input')]
    .filter((e) => e.getClientRects().length)
    .map((e) => { const r = e.getBoundingClientRect(); return { n: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 12) || e.className, w: Math.round(r.width), h: Math.round(r.height) }; })
    .filter((s) => s.w < 44 || s.h < 44));
  add(vp, 'touch targets', small.length === 0, small.length ? small.map((s) => `${s.n} ${s.w}×${s.h}`).join(', ') : 'all ≥ 44', '≥ 44×44');

  await contrast(page, vp, '#hint', 'hint', 4.5);
  await contrast(page, vp, '.seek .head', 'seek head', 4.5);
  await contrast(page, vp, '.seek .meta', 'seek meta', 4.5);

  // keyboard: each Tab stop shows a focus ring
  const stops = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const s = getComputedStyle(e);
      return { n: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 10), ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' };
    }));
  }
  const seen = stops.filter(Boolean);
  add(vp, 'focus visible', seen.length > 0 && seen.every((s) => s.ring), seen.map((s) => `${s.n}${s.ring ? '' : ' (no ring)'}`).join(' → '), 'ring on every stop');

  // the dex rests at 50%: its count line once there is one, at rest and with contrast "more"
  await page.evaluate(() => { const u = new URL(location.href); u.searchParams.set('dex', '3'); history.replaceState(null, '', u); });
  await page.goto(`${base}?seed=1&dex=3`);
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);
  await contrast(page, vp, '.dex .count', 'dex count (rest)', 4.5);
  await page.emulateMedia({ contrast: 'more' });
  await page.waitForTimeout(1500);
  await contrast(page, vp, '.dex .count', 'dex count (contrast more)', 4.5);
  await page.emulateMedia({ contrast: 'no-preference' });
  // settings popover text
  await page.click('.icon-button.gear');
  await page.waitForTimeout(500);
  await contrast(page, vp, '.panel .row span', 'settings row', 4.5); // the label text only: the switch knob is not background
  const dialog = await page.evaluate(() => { const p = document.querySelector('.panel'); return p ? { role: p.getAttribute('role'), label: p.getAttribute('aria-label') || p.getAttribute('aria-labelledby') } : null; });
  add(vp, 'settings has role', !!dialog?.role, dialog ? `${dialog.role} / ${dialog.label}` : 'none', 'dialog or group with a name');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => document.querySelector('.panel')?.hidden ?? true);
  add(vp, 'Esc closes settings', closed, closed ? 'closed' : 'still open', 'closes');
  await ctx.close();
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.table(rows);
process.exit(rows.every((r) => r.status === 'pass') ? 0 : 1);
