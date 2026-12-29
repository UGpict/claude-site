import { COLORS, FINALE } from '../config';
import { Life } from '../sim/life';
import type { Rng } from '../sim/rng';
import { plant } from '../sim/seeds';
import { SPECIES } from '../dex/patterns';

/**
 * Finale "沖へ" (5). The camera pulls back until this sea is one light in an outer Life grid,
 * sitting at the centre of a Blinker so it always survives. Esc or a tap jumps to the choice.
 */
export class Finale {
  private overlay: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private panel: HTMLElement;
  private outer: Life;
  /** eased light per outer cell (Phase 3): births rise and deaths fade instead of switching */
  private glow: Float32Array;
  private t = 0;
  private genAcc = 0;
  private done = false;
  private raf = 0;
  private last = 0;
  private cx = 0;
  private cy = 0;

  constructor(
    private sea: HTMLCanvasElement,
    private rng: Rng,
    private reduced: boolean,
    private onChoice: (choice: 'back' | 'new') => void,
  ) {
    document.body.classList.add('finale');
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'finale-sky';
    this.overlay.setAttribute('aria-hidden', 'true');
    this.g = this.overlay.getContext('2d')!;
    document.body.append(this.overlay);

    this.panel = document.createElement('div');
    this.panel.className = 'finale-panel';
    this.panel.innerHTML =
      '<p class="line" role="status"></p><div class="choices" hidden>' +
      '<button type="button" data-c="back">戻る</button><button type="button" data-c="new">新しい海</button></div>';
    document.body.append(this.panel);
    this.panel.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', (e) => { e.stopPropagation(); this.close(b.dataset.c as 'back' | 'new'); }));

    this.outer = buildOuter(rng);
    this.glow = Float32Array.from(this.outer.cells, (c) => (c ? 1 : 0));
    this.cx = Math.floor(this.outer.w / 2); this.cy = Math.floor(this.outer.h / 2);

    this.onKey = this.onKey.bind(this);
    this.onTap = this.onTap.bind(this);
    addEventListener('keydown', this.onKey);
    this.overlay.addEventListener('pointerdown', this.onTap);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }

  private onKey(e: KeyboardEvent): void { if (e.key === 'Escape') this.skip(); }
  private onTap(): void { this.skip(); }

  private resize(): void {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.overlay.width = Math.round(innerWidth * dpr);
    this.overlay.height = Math.round(innerHeight * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Jump to step 6 (5). */
  skip(): void {
    if (this.t < FINALE.choiceAt) this.t = FINALE.choiceAt;
  }

  private frame(now: number): void {
    if (this.done) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    const F = FINALE, t = this.t;
    const W = innerWidth, H = innerHeight;
    if (this.overlay.width !== Math.round(W * Math.min(2, devicePixelRatio || 1))) this.resize();

    // camera: 0 = our sea fills the screen, 1 = it is one cell among many
    const z = Math.min(1, Math.max(0, (t - F.pullStart) / (F.pullEnd - F.pullStart)));
    const ease = z * z * (3 - 2 * z);
    const pitchEnd = F.pitchPx;
    const pitch = Math.exp(Math.log(Math.max(W, H)) * (1 - ease) + Math.log(pitchEnd) * ease);
    const scale = pitch / Math.max(W, H);

    let seaShown: number;
    if (this.reduced) {
      // no camera move: fade to dark, then the wide view fades in (7.5)
      const k = Math.min(1, t / F.pullEnd);
      seaShown = Math.max(0, 1 - k * 2);
      this.sea.style.opacity = String(seaShown);
      this.sea.style.transform = '';
      this.overlay.style.opacity = String(Math.max(0, k * 2 - 1));
    } else {
      this.sea.style.transformOrigin = '50% 50%';
      this.sea.style.transform = `scale(${scale})`;
      seaShown = Math.max(0, Math.min(1, (scale - 0.004) / 0.03));
      this.sea.style.opacity = String(seaShown);
      this.overlay.style.opacity = String(Math.min(1, z * 2));
    }

    // the outer seas start living, one generation at a time
    if (t >= F.lifeStart) {
      this.genAcc += dt;
      if (this.genAcc >= F.genSeconds) { this.genAcc -= F.genSeconds; this.outer.step(); }
    }
    const kb = 1 - Math.exp(-dt / (F.outerBirth / 3)), kd = 1 - Math.exp(-dt / (F.outerDecay / 3));
    const cells = this.outer.cells, glow = this.glow;
    for (let i = 0; i < glow.length; i++) {
      const cur = glow[i]!, target = cells[i] ? 1 : 0;
      if (cur !== target) glow[i] = Math.abs(target - cur) < 0.002 ? target : cur + (target - cur) * (target ? kb : kd);
    }
    const shownPitch = this.reduced ? pitchEnd : pitch;
    this.draw(W, H, shownPitch, t, seaShown);

    const line = this.panel.querySelector('.line')!;
    if (t >= F.lineAt && !line.textContent) line.textContent = 'この海も、ひとつの光だった。';
    this.panel.classList.toggle('show', t >= F.lineAt);
    const choices = this.panel.querySelector<HTMLElement>('.choices')!;
    if (t >= F.choiceAt && choices.hidden) {
      choices.hidden = false;
      choices.querySelector('button')!.focus();
    }
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }

  private draw(W: number, H: number, pitch: number, t: number, seaShown: number): void {
    const g = this.g;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const o = this.outer, cx = W / 2, cy = H / 2;
    const r = Math.max(1.2, pitch * FINALE.lightSize);
    const near = Math.min(1, FINALE.lightNearPx / pitch);
    const span = Math.ceil(Math.max(W, H) / pitch / 2) + 1;
    for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
      const gx = this.cx + dx, gy = this.cy + dy;
      if (gx < 0 || gy < 0 || gx >= o.w || gy >= o.h) continue;
      if (dx === 0 && dy === 0) continue; // ours is drawn on its own
      const i = gy * o.w + gx;
      const lit = this.glow[i]!;
      if (lit < 0.01) continue;
      const L = FINALE.lattice;
      const depth = FINALE.depthMin + (1 - FINALE.depthMin) * hash(Math.floor(gx / L) + 0.25, Math.floor(gy / L) + 0.75);
      const a = lit * FINALE.lightAlpha * near * depth;
      const age = o.age[i]!;
      const col = !o.cells[i] ? COLORS.afterglow : age > 40 ? COLORS.elder : age > 6 ? COLORS.mature : COLORS.young;
      const jx = (hash(gx, gy) - 0.5) * 2 * FINALE.lightJitter, jy = (hash(gy + 0.5, gx) - 0.5) * 2 * FINALE.lightJitter;
      this.dot(cx + (dx + jx) * pitch, cy + (dy + jy) * pitch, r, col, a);
    }
    // our sea: always alive, breathing softly
    const breathe = 0.85 + 0.15 * Math.sin((t / FINALE.breatheSeconds) * Math.PI * 2);
    // it takes over from the sea image as that fades, so it never becomes a screen-wide glow while the camera is close
    this.dot(cx, cy, r * 1.15, COLORS.newborn, Math.min(1, 0.4 + t / 4) * breathe * (1 - seaShown));
    g.globalCompositeOperation = 'source-over';
  }

  private sprites = new Map<string, HTMLCanvasElement>();

  /** Soft light sprite per colour, drawn once and reused (a gradient per dot cost ~20 fps). */
  private sprite(color: string): HTMLCanvasElement {
    let c = this.sprites.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      grd.addColorStop(0, color); grd.addColorStop(0.3, color + '99'); grd.addColorStop(1, color + '00');
      g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
      this.sprites.set(color, c);
    }
    return c;
  }

  private dot(x: number, y: number, r: number, color: string, a: number): void {
    const g = this.g, s = r * 2.2;
    g.globalAlpha = a;
    g.drawImage(this.sprite(color), x - s, y - s, s * 2, s * 2);
    g.globalAlpha = 1;
  }

  private close(choice: 'back' | 'new'): void {
    this.done = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('keydown', this.onKey);
    this.overlay.remove();
    this.panel.remove();
    this.sea.style.transform = '';
    this.sea.style.opacity = '';
    document.body.classList.remove('finale');
    this.onChoice(choice);
  }

  /** Is the Blinker centre (our sea) alive? For tests and the debug view. */
  oursAlive(): boolean {
    return this.outer.get(this.cx, this.cy) === 1;
  }
}

/**
 * The outer grid (5). Other seas are still lifes and oscillators on a lattice wide enough that
 * no two can touch, so nothing ever travels toward ours; ours is the centre of a Blinker.
 */
export function buildOuter(rng: Rng): Life {
  const F = FINALE;
  const life = new Life(F.outerCols, F.outerRows);
  const cx = Math.floor(life.w / 2), cy = Math.floor(life.h / 2);
  const kinds = SPECIES.filter((s) => F.otherKinds.includes(s.id));
  for (let y = F.lattice / 2; y < life.h - F.lattice / 2; y += F.lattice)
    for (let x = F.lattice / 2; x < life.w - F.lattice / 2; x += F.lattice) {
      if (Math.abs(x - cx) < F.lattice + F.latticeJitter && Math.abs(y - cy) < F.lattice + F.latticeJitter) continue;
      if (rng.next() > F.fill) continue;
      const j = F.latticeJitter;
      const nx = Math.round(x) + rng.int(2 * j + 1) - j, ny = Math.round(y) + rng.int(2 * j + 1) - j;
      plant(life, kinds[rng.int(kinds.length)]!.cells, nx, ny, rng.int(8), 0);
    }
  for (const dx of [-1, 0, 1]) life.set(cx + dx, cy, true);
  return life;
}

function hash(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
