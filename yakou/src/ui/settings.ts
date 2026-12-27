/**
 * Always-on controls (6.4): sound, and settings with "動きを控えめにする" and "最初から".
 * "最初から" asks once more before it clears the dex.
 */
export interface SettingsHandlers {
  isReduced(): boolean;
  setReduced(v: boolean): void;
  toggleSound(): boolean;
  restart(): void;
}

export class Controls {
  readonly el: HTMLElement;
  private panel: HTMLElement;
  private reduce: HTMLInputElement;
  private restartBtn: HTMLButtonElement;
  private armed = false;

  constructor(parent: HTMLElement, private h: SettingsHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'controls';
    const sound = button('音', 'sound');
    sound.setAttribute('aria-pressed', 'false');
    sound.addEventListener('click', () => {
      const on = h.toggleSound();
      sound.setAttribute('aria-pressed', String(on));
      sound.classList.toggle('on', on);
    });
    const gear = button('設定', 'gear');
    gear.setAttribute('aria-expanded', 'false');
    gear.setAttribute('aria-controls', 'settings-panel');

    this.panel = document.createElement('div');
    this.panel.className = 'panel';
    this.panel.id = 'settings-panel';
    this.panel.hidden = true;
    const label = document.createElement('label');
    this.reduce = document.createElement('input');
    this.reduce.type = 'checkbox';
    this.reduce.addEventListener('change', () => h.setReduced(this.reduce.checked));
    label.append(this.reduce, document.createTextNode('動きを控えめにする'));
    this.restartBtn = button('最初から', 'restart');
    this.restartBtn.addEventListener('click', () => {
      if (!this.armed) { this.armed = true; this.restartBtn.textContent = 'もう一度押すと、図鑑も消えます'; return; }
      this.disarm();
      this.close(gear);
      h.restart();
    });
    this.panel.append(label, this.restartBtn);

    gear.addEventListener('click', () => (this.panel.hidden ? this.open(gear) : this.close(gear)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.panel.hidden) { this.close(gear); gear.focus(); } });
    addEventListener('pointerdown', (e) => { if (!this.panel.hidden && !this.el.contains(e.target as Node)) this.close(gear); });

    this.el.append(sound, gear, this.panel);
    parent.append(this.el);
  }

  private open(gear: HTMLButtonElement): void {
    this.reduce.checked = this.h.isReduced();
    this.panel.hidden = false;
    gear.setAttribute('aria-expanded', 'true');
  }

  private close(gear: HTMLButtonElement): void {
    this.panel.hidden = true;
    gear.setAttribute('aria-expanded', 'false');
    this.disarm();
  }

  private disarm(): void {
    this.armed = false;
    this.restartBtn.textContent = '最初から';
  }
}

function button(text: string, cls: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  return b;
}
