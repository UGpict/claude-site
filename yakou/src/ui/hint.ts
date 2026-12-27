import { TOUCH } from '../config';

/** "水面にふれる" appears after a few seconds and leaves for good at the first touch (2). */
export class Hint {
  private gone = false;
  constructor(private el: HTMLElement) {}

  update(time: number): void {
    if (!this.gone && time >= TOUCH.hintDelaySeconds) this.el.classList.add('show');
  }

  dismiss(): void {
    if (this.gone) return;
    this.gone = true;
    this.el.classList.remove('show');
  }
}
