import { SOUND } from '../config';

/**
 * Sound (6.5, v2 11): silent until the button is pressed. A low drone and one note per species,
 * on a pentatonic scale so any notes sounding together stay clear. No audio files.
 * Phase 3: quieter, the top end rolled off, soft attacks, a short dark echo as the collect note's tail,
 * repeated notes duck each other and pass a gentle compressor, the drone breathes on two unrelated slow cycles
 * so no loop can be heard, and everything is suspended while the tab is hidden.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: AudioNode | null = null;
  private drone: { stop(): void } | null = null;
  private recent: number[] = [];
  private hidden = false;
  on = false;

  /** Toggle from a button press (the only way audio starts). */
  toggle(): boolean {
    if (this.on) this.off(); else this.start();
    return this.on;
  }

  /** v2 11: stop while the tab is hidden, and come back where it was */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else if (this.on) void this.ctx.resume();
  }

  private start(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx ??= new AC();
    if (!this.hidden) void this.ctx.resume();
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // master: fade in, a low-pass over everything (no sharp highs), a soft compressor so nothing piles up
    const master = ctx.createGain();
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(SOUND.master, now + SOUND.fadeInSeconds);
    const top = ctx.createBiquadFilter();
    top.type = 'lowpass'; top.frequency.value = SOUND.topCutoff; top.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.05; comp.release.value = 0.6;
    master.connect(top).connect(comp).connect(ctx.destination);
    this.master = master;

    // drone: two soft partials through a low-pass; gain and filter drift on two slow, unrelated cycles
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = SOUND.droneCutoff; lp.Q.value = 0.4;
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0, now);
    dg.gain.linearRampToValueAtTime(SOUND.droneGain, now + SOUND.fadeInSeconds * 2);
    lp.connect(dg).connect(master);
    const oscs = SOUND.droneHz.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = i * 4;
      o.connect(lp);
      o.start();
      return o;
    });
    const lfos = SOUND.droneBreathHz.map((hz, i) => {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = hz;
      if (i === 0) { lg.gain.value = SOUND.droneGain * 0.3; lfo.connect(lg).connect(dg.gain); }
      else { lg.gain.value = SOUND.droneCutoff * 0.25; lfo.connect(lg).connect(lp.frequency); }
      lfo.start();
      return lfo;
    });
    // a third, slower drift of the upper partial's pitch (a few cents), so the beat between partials never repeats
    const drift = ctx.createOscillator(), dgn = ctx.createGain();
    drift.frequency.value = SOUND.driftHz; dgn.gain.value = SOUND.driftCents;
    drift.connect(dgn).connect(oscs[1]!.detune);
    drift.start();
    this.drone = { stop: () => { for (const o of [...oscs, ...lfos, drift]) o.stop(); } };

    // the collect notes go through a short, dark echo: their soft tail
    const send = ctx.createGain(); send.gain.value = SOUND.echoSend;
    const delay = ctx.createDelay(1); delay.delayTime.value = SOUND.echoSeconds;
    const fb = ctx.createGain(); fb.gain.value = SOUND.echoFeedback;
    const dark = ctx.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = SOUND.echoCutoff;
    send.connect(delay).connect(dark).connect(fb).connect(delay);
    dark.connect(master);
    const dry = ctx.createGain();
    dry.connect(master); dry.connect(send);
    this.bus = dry;
    this.on = true;
  }

  private off(): void {
    if (!this.ctx || !this.master) { this.on = false; return; }
    const ctx = this.ctx, m = this.master, d = this.drone;
    m.gain.cancelScheduledValues(ctx.currentTime);
    m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
    m.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    setTimeout(() => { d?.stop(); m.disconnect(); }, 900);
    this.master = null; this.bus = null; this.drone = null;
    this.on = false;
  }

  /** One note for a species (1..12), only while sound is on. Notes close together are quieter (v2 11). */
  collect(id: number): void {
    if (!this.on || !this.ctx || !this.bus) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.recent = this.recent.filter((x) => t - x < SOUND.duckSeconds);
    const level = SOUND.noteGain / (1 + this.recent.length);
    this.recent.push(t);
    const f = noteHz(id);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; // a faint octave, under the top cut
    const g2 = ctx.createGain(); g2.gain.value = SOUND.octaveGain;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + SOUND.attackSeconds);
    g.gain.setTargetAtTime(0, t + SOUND.attackSeconds, SOUND.noteSeconds / 4);
    o.connect(g); o2.connect(g2).connect(g); g.connect(this.bus);
    const end = t + SOUND.noteSeconds * 1.5;
    o.start(t); o2.start(t); o.stop(end); o2.stop(end);
  }

  /** For checks: has an AudioContext been created at all? */
  get created(): boolean { return this.ctx !== null; }
  /** For checks: is the context running (false while the tab is hidden)? */
  get running(): boolean { return this.ctx?.state === 'running'; }
}

/** Species id → frequency on a major pentatonic scale rising from SOUND.baseHz. */
export function noteHz(id: number): number {
  const steps = [0, 2, 4, 7, 9];
  const i = Math.max(0, id - 1);
  const semis = steps[i % 5]! + 12 * Math.floor(i / 5);
  return SOUND.baseHz * 2 ** (semis / 12);
}
