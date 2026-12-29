import { TOUCH } from '../config';

const FIRST = '水面に、ふれてみてください。';
const SHAPE = '形を保つ光に、ふれてみてください。';

/**
 * First experience (v2 9). Two small lines at the bottom, never more:
 * - FIRST after a few seconds; leaves for good at the first touch
 * - SHAPE once ever, after the first tap, when a creature that keeps its shape is on screen and nothing is collected yet;
 *   it leaves after TOUCH.shapeHintSeconds or at the next touch. `seen` remembers it across visits.
 */
export class Hint {
  private gone = false;
  private shapeShown: boolean;
  private shapeUntil = -1;

  constructor(private el: HTMLElement, private seen: { get(): boolean; set(): void }) {
    this.shapeShown = seen.get();
    el.textContent = FIRST;
  }

  update(time: number): void {
    if (!this.gone && time >= TOUCH.hintDelaySeconds) this.el.classList.add('show');
    if (this.shapeUntil >= 0 && time >= this.shapeUntil) this.hide();
  }

  /** a touch: the first line leaves for good; the shape line, if up, leaves too */
  dismiss(): void {
    if (this.shapeUntil >= 0) { this.hide(); return; }
    if (this.gone) return;
    this.gone = true;
    this.el.classList.remove('show');
  }

  /** ask for the shape line; it shows at most once ever */
  offerShape(time: number): void {
    if (this.shapeShown || !this.gone) return;
    this.shapeShown = true;
    this.seen.set();
    this.el.textContent = SHAPE;
    this.el.classList.add('show');
    this.shapeUntil = time + TOUCH.shapeHintSeconds;
  }

  get shapeDone(): boolean { return this.shapeShown; }

  private hide(): void {
    this.shapeUntil = -1;
    this.el.classList.remove('show');
  }
}
