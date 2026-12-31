import { DEX } from '../config';
import { SPECIES, type Species } from '../dex/patterns';
import { bounds } from '../sim/seeds';
import { icon } from './icons';

const SVG = 'http://www.w3.org/2000/svg';

/** The creature's shape as dots. Undiscovered ones show the same shape, faint (owner 12/30: so you know what to look for). */
export function shapeSvg(sp: Species): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const { w, h } = bounds(sp.cells);
  const side = Math.max(w, h, 3);
  svg.setAttribute('viewBox', `${-(side - w) / 2} ${-(side - h) / 2} ${side} ${side}`);
  for (const [x, y] of sp.cells) {
    const c = document.createElementNS(SVG, 'circle');
    c.setAttribute('cx', String(x + 0.5)); c.setAttribute('cy', String(y + 0.5)); c.setAttribute('r', '0.36');
    svg.append(c);
  }
  return svg;
}

/** What the shape does on the sea, in a few words (the dex card and the seek panel). */
export function moves(id: number): string {
  const sp = SPECIES.find((s) => s.id === id)!;
  return sp.period === 1 ? '動かない' : id === 3 || id === 11 ? '泳いでいく' : '同じ場所でまたたく';
}

/**
 * The dex (4.5): 12 small dot pictures along the bottom. Each opens a card: a found one says what it is,
 * an undiscovered one shows its shape faintly and says what to look for (owner 12/30).
 * HIG pass (2026-12-29): a count of what was found, the card as a popover with a close button,
 * focus moves into the card and back to its slot, 44 pt targets throughout.
 */
export class DexBar {
  readonly el: HTMLElement;
  private items = new Map<number, HTMLButtonElement>();
  private card: HTMLElement;
  private open: number | null = null;
  private count: HTMLElement;
  onOpen: (() => void) | null = null;
  readonly finaleButton: HTMLButtonElement;

  constructor(parent: HTMLElement, private known: Set<number>) {
    this.el = document.createElement('nav');
    this.el.className = 'dex';
    this.el.setAttribute('aria-label', '図鑑');
    this.count = document.createElement('p');
    this.count.className = 'count';
    const list = document.createElement('ol');
    for (const sp of SPECIES) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.addEventListener('click', () => this.toggle(sp.id));
      li.append(b);
      list.append(li);
      this.items.set(sp.id, b);
    }
    this.card = document.createElement('div');
    this.card.hidden = true;
    this.card.className = 'card popover';
    this.card.setAttribute('role', 'dialog');
    this.card.tabIndex = -1;
    this.finaleButton = document.createElement('button');
    this.finaleButton.type = 'button';
    this.finaleButton.className = 'offshore';
    this.finaleButton.textContent = '沖へ';
    this.finaleButton.hidden = true;
    this.el.append(this.card, this.count, list, this.finaleButton);
    parent.append(this.el);
    this.refresh();
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.open !== null) this.close(true); });
    addEventListener('pointerdown', (e) => { if (this.open !== null && !this.el.contains(e.target as Node)) this.close(); });
  }

  private litTimer = 0;

  /** v2 10: the dex comes forward for a moment after a find, then settles back */
  light(): void {
    this.el.classList.add('lit');
    clearTimeout(this.litTimer);
    this.litTimer = window.setTimeout(() => this.el.classList.remove('lit'), DEX.dexLitSeconds * 1000);
  }

  refresh(): void {
    this.count.textContent = `見つけた光 ${this.known.size} / ${SPECIES.length}`;
    for (const sp of SPECIES) {
      const b = this.items.get(sp.id)!;
      const k = this.known.has(sp.id);
      b.replaceChildren(shapeSvg(sp));
      b.classList.toggle('known', k);
      b.setAttribute('aria-label', k ? `${sp.ja}（${sp.name}）` : `${sp.id}番 まだ見つけていない`);
    }
  }

  /** the slot of the one being looked for stands out from the other undiscovered ones (owner 12/31) */
  setCurrent(id: number | null): void {
    for (const [i, b] of this.items) b.classList.toggle('current', i === id);
  }

  /** Centre of a dex slot in css px, where collected light flies to. */
  slotCenter(id: number): [number, number] {
    const r = this.items.get(id)!.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  private toggle(id: number): void {
    if (this.open === id) { this.close(); return; }
    const sp = SPECIES.find((s) => s.id === id)!;
    const k = this.known.has(id);
    this.card.replaceChildren();
    const h = document.createElement('p'); h.className = 'name';
    const meta = document.createElement('p'); meta.className = 'meta';
    const note = document.createElement('p'); note.className = 'note';
    if (k) {
      h.textContent = sp.ja;
      const en = document.createElement('span'); en.textContent = sp.name; h.append(en);
      meta.textContent = sp.period === 1 ? '周期 1（動かない）' : `周期 ${sp.period}`;
      note.textContent = sp.note;
    } else {
      // an undiscovered one tells you what to look for, not what it is (owner 12/30)
      h.textContent = 'まだ見つけていない光';
      meta.textContent = `${sp.cells.length}つの点、${moves(sp.id)}`;
      note.textContent = 'この形の光が、海のどこかにいます。見つけたら、ふれてください。';
    }
    const pic = shapeSvg(sp); pic.classList.add('pic'); pic.classList.toggle('known', k);
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'close'; x.setAttribute('aria-label', '閉じる'); x.title = '閉じる';
    x.append(icon('close'));
    x.addEventListener('click', () => this.close(true));
    this.card.append(x, pic, h, meta, note);
    this.card.setAttribute('aria-label', k ? sp.ja : 'まだ見つけていない光');
    this.card.hidden = false;
    for (const [i, b] of this.items) b.setAttribute('aria-expanded', String(i === id));
    this.open = id;
    // keyboard users land in the card; a pointer tap leaves focus where it was
    if (this.items.get(id)!.matches(':focus-visible')) this.card.focus();
    this.onOpen?.();
  }

  /** `restore` puts focus back on the slot that opened the card (Esc, the close button) */
  close(restore = false): void {
    const was = this.open;
    this.card.hidden = true;
    this.open = null;
    for (const b of this.items.values()) b.removeAttribute('aria-expanded');
    if (restore && was !== null) this.items.get(was)!.focus();
  }
}

/**
 * Collected light: a few of the creature's cells rise as motes and drift into the dex slot (4.5).
 * v2 10: at most DEX.flyMotes motes, spread over the shape (was one per cell), slower and fainter.
 */
export function flyToDex(layer: HTMLElement, all: [number, number][], to: [number, number], reduced: boolean): Promise<void> {
  const anims: Promise<unknown>[] = [];
  const n = Math.min(DEX.flyMotes, all.length);
  const points = Array.from({ length: n }, (_, i) => all[Math.floor(((i + 0.5) * all.length) / n)]!);
  points.forEach(([x, y], i) => {
    const d = document.createElement('i');
    d.className = 'mote';
    d.style.left = `${x}px`; d.style.top = `${y}px`;
    layer.append(d);
    const dx = to[0] - x, dy = to[1] - y;
    const frames = reduced
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 },
          { transform: `translate(calc(-50% + ${(Math.random() - 0.5) * 14}px), calc(-50% - 18px)) scale(1)`, opacity: 0.7, offset: 0.3 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0 },
        ];
    const a = d.animate(frames, { duration: DEX.flyMs + i * 90, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    anims.push(a.finished.then(() => d.remove(), () => d.remove()));
  });
  return Promise.all(anims).then(() => undefined);
}

/** A name near a creature for 2.5 s (4.5); `small` is the hover label for found ones. */
export function showName(layer: HTMLElement, sp: Species, x: number, y: number, small = false): HTMLElement {
  const el = document.createElement('p');
  el.className = small ? 'label small' : 'label';
  el.textContent = `${sp.ja}`;
  const en = document.createElement('span');
  en.textContent = sp.name;
  el.append(en);
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  layer.append(el);
  if (!small) {
    // a quiet fade in and out (v2 10)
    const T = DEX.nameSeconds;
    el.animate([{ opacity: 0 }, { opacity: 0.9, offset: DEX.nameFadeIn / T }, { opacity: 0.9, offset: 1 - DEX.nameFadeOut / T }, { opacity: 0 }],
      { duration: T * 1000, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
  }
  return el;
}

