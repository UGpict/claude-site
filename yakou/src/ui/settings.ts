/**
 * Always-on controls (6.4): sound, and settings with "動きを控えめにする" and "最初から".
 * Laid out after Apple's Human Interface Guidelines (owner request, 2026-12-29):
 * icon buttons with accessible names and 44 pt targets, a popover with grouped rows, a switch for the on/off setting,
 * and the destructive action in red with a confirmation and a cancel. "最初から" still asks once before it clears the dex.
 */
import { icon, type IconName } from './icons';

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
  private cancelBtn: HTMLButtonElement;
  private confirmNote: HTMLElement;
  private armed = false;

  constructor(parent: HTMLElement, private h: SettingsHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'controls';

    const sound = iconButton('sound', 'speaker-off', '音を出す');
    sound.setAttribute('aria-pressed', 'false');
    sound.addEventListener('click', () => {
      const on = h.toggleSound();
      sound.setAttribute('aria-pressed', String(on));
      sound.setAttribute('aria-label', on ? '音を止める' : '音を出す');
      sound.title = on ? '音を止める' : '音を出す';
      sound.classList.toggle('on', on);
      sound.replaceChildren(icon(on ? 'speaker' : 'speaker-off'));
    });

    const gear = iconButton('gear', 'gear', '設定');
    gear.setAttribute('aria-expanded', 'false');
    gear.setAttribute('aria-controls', 'settings-panel');
    gear.setAttribute('aria-haspopup', 'dialog');

    this.panel = document.createElement('div');
    this.panel.className = 'panel popover';
    this.panel.id = 'settings-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '設定');
    this.panel.hidden = true;

    // group 1: the switch, with a footnote that says what it does
    const group = document.createElement('div');
    group.className = 'group';
    const label = document.createElement('label');
    label.className = 'row';
    const text = document.createElement('span');
    text.textContent = '動きを控えめにする';
    this.reduce = document.createElement('input');
    this.reduce.type = 'checkbox';
    this.reduce.setAttribute('role', 'switch');
    this.reduce.className = 'switch';
    this.reduce.addEventListener('change', () => h.setReduced(this.reduce.checked));
    label.append(text, this.reduce);
    group.append(label);
    const foot = document.createElement('p');
    foot.className = 'footnote';
    foot.textContent = '海の動きと光の流れをゆっくりにします。';

    // group 2: the destructive action, then its cancel
    const group2 = document.createElement('div');
    group2.className = 'group';
    this.restartBtn = document.createElement('button');
    this.restartBtn.type = 'button';
    this.restartBtn.className = 'row restart';
    this.restartBtn.textContent = '最初から';
    this.cancelBtn = document.createElement('button');
    this.cancelBtn.type = 'button';
    this.cancelBtn.className = 'row cancel';
    this.cancelBtn.textContent = 'キャンセル';
    this.cancelBtn.hidden = true;
    this.cancelBtn.addEventListener('click', () => { this.disarm(); this.restartBtn.focus(); });
    group2.append(this.restartBtn, this.cancelBtn);
    this.confirmNote = document.createElement('p');
    this.confirmNote.className = 'footnote';
    this.confirmNote.setAttribute('aria-live', 'polite');
    this.confirmNote.textContent = '新しい海にします。';
    this.restartBtn.addEventListener('click', () => {
      if (!this.armed) { this.arm(); return; }
      this.disarm();
      this.close(gear);
      h.restart();
    });

    this.panel.append(group, foot, group2, this.confirmNote);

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
    gear.classList.add('on');
  }

  private close(gear: HTMLButtonElement): void {
    this.panel.hidden = true;
    gear.setAttribute('aria-expanded', 'false');
    gear.classList.remove('on');
    this.disarm();
  }

  /** first press: say what will be lost, turn the row into the confirm button and offer a cancel */
  private arm(): void {
    this.armed = true;
    this.restartBtn.textContent = '図鑑を消して最初から';
    this.restartBtn.classList.add('armed');
    this.cancelBtn.hidden = false;
    this.confirmNote.textContent = '集めた生き物も消えます。元には戻せません。';
  }

  private disarm(): void {
    this.armed = false;
    this.restartBtn.textContent = '最初から';
    this.restartBtn.classList.remove('armed');
    this.cancelBtn.hidden = true;
    this.confirmNote.textContent = '新しい海にします。';
  }
}

function iconButton(cls: string, name: IconName, label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `icon-button ${cls}`;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(icon(name));
  return b;
}
