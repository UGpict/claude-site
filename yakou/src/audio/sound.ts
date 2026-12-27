import { SOUND } from '../config';

/**
 * Sound (6.5): silent until the button is pressed. A low drone and one note per species,
 * on a pentatonic scale so any notes sounding together stay clear. No audio files.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private drone: { stop(): void } | null = null;
  on = false;

  /** Toggle from a button press (the only way audio starts). */
  toggle(): boolean {
    if (this.on) this.off(); else this.start();
    return this.on;
  }

  private start(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx ??= new AC();
    void this.ctx.resume();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.gain.linearRampToValueAtTime(SOUND.master, ctx.currentTime + 1.5);
    this.master.connect(ctx.destination);

    // drone: two soft partials through a low-pass, breathing slowly
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = SOUND.droneCutoff; lp.Q.value = 0.4;
    const dg = ctx.createGain(); dg.gain.value = SOUND.droneGain;
    lp.connect(dg).connect(this.master);
    const oscs = SOUND.droneHz.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = i * 4;
      o.connect(lp);
      o.start();
      return o;
    });
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = SOUND.droneBreathHz; lg.gain.value = SOUND.droneGain * 0.35;
    lfo.connect(lg).connect(dg.gain);
    lfo.start();
    this.drone = { stop: () => { for (const o of [...oscs, lfo]) o.stop(); } };
    this.on = true;
  }

  private off(): void {
    if (!this.ctx || !this.master) { this.on = false; return; }
    const ctx = this.ctx, m = this.master, d = this.drone;
    m.gain.cancelScheduledValues(ctx.currentTime);
    m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
    m.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
    setTimeout(() => { d?.stop(); m.disconnect(); }, 700);
    this.master = null; this.drone = null;
    this.on = false;
  }

  /** One note for a species (1..12), only while sound is on. */
  collect(id: number): void {
    if (!this.on || !this.ctx || !this.master) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const f = noteHz(id);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; // a soft octave shimmer
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(SOUND.noteGain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SOUND.noteSeconds);
    o.connect(g); o2.connect(g2).connect(g); g.connect(this.master);
    o.start(t); o2.start(t); o.stop(t + SOUND.noteSeconds); o2.stop(t + SOUND.noteSeconds);
  }

  /** For checks: has an AudioContext been created at all? */
  get created(): boolean { return this.ctx !== null; }
}

/** Species id → frequency on a major pentatonic scale rising from SOUND.baseHz. */
export function noteHz(id: number): number {
  const steps = [0, 2, 4, 7, 9];
  const i = Math.max(0, id - 1);
  const semis = steps[i % 5]! + 12 * Math.floor(i / 5);
  return SOUND.baseHz * 2 ** (semis / 12);
}
