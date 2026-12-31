import { SPECIES } from '../dex/patterns';
import { moves, shapeSvg } from './dex-bar';

/**
 * The one being looked for (owner 12/31). Always at the top: its shape as dots, how many dots and how it moves,
 * and how many have been found. When all are found it says so; the dex's 沖へ takes it from there.
 */
export class Seek {
  readonly el: HTMLElement;
  private pic: HTMLElement;
  private meta: HTMLElement;
  private label: HTMLElement;
  private shown: number | null | undefined = undefined;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('section');
    this.el.className = 'seek';
    this.el.setAttribute('aria-live', 'polite');
    this.label = document.createElement('p');
    this.label.className = 'head';
    this.pic = document.createElement('div');
    this.pic.className = 'pic';
    this.meta = document.createElement('p');
    this.meta.className = 'meta';
    this.el.append(this.label, this.pic, this.meta);
    parent.append(this.el);
  }

  /** `id` null: all found */
  set(id: number | null, found: number, total: number): void {
    if (id === this.shown) return;
    this.shown = id;
    this.el.classList.remove('in');
    void this.el.offsetWidth; // restart the fade-in
    this.el.classList.add('in');
    if (id === null) {
      this.label.textContent = `${total}の光が、そろいました`;
      this.pic.replaceChildren();
      this.meta.textContent = '図鑑の「沖へ」から、海の外へ';
      return;
    }
    const sp = SPECIES.find((s) => s.id === id)!;
    this.label.textContent = `さがしている光　${found + 1} / ${total}`;
    this.pic.replaceChildren(shapeSvg(sp));
    this.meta.textContent = `${sp.cells.length}つの点、${moves(id)}`;
  }
}
