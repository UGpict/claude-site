// Every tunable number lives here. Note why when you change one.

export const SIM = {
  /** generations per second (spec 3.1, fixed). Never raise: Blinker would flash faster than 2.5/s (7.5). */
  gensPerSecond: 5,
  /** generations per second when motion is reduced (7.5, fixed) */
  gensPerSecondReduced: 2,
  /** at most this many generations per animation frame (3.1, fixed) */
  maxGensPerFrame: 2,
  /** cell budget: min(maxCells, w*h/cssPxPerCell) (3.1, fixed) */
  maxCells: 14400,
  cssPxPerCell: 36,
  /** consecutive-alive counter saturates here (Uint16) */
  ageCap: 65535,
  /** generations-since-death counter saturates here (Uint8) */
  deadCap: 255,
};

export const SEEDS = {
  /** seeds placed at start (3.2, fixed) */
  initialCount: 14,
  /** generations run before the first frame (3.2, fixed) */
  warmupGens: 60,
  /** clear this radius before planting (3.2, fixed) */
  clearRadius: 4,
};

export const TIDE = {
  /** seconds between tides on a full 14400-cell board (3.3); stretched on smaller boards. Tune by measurement (3.4). */
  baseSeconds: 10,
  /** how long the faint streak travels before the seed sprouts */
  streakSeconds: 1.4,
  /** streak length in cells */
  streakLengthCells: 30,
};

export const TOUCH = {
  /** seeds per second; extra taps only ripple (2, fixed) */
  maxPlantsPerSecond: 4,
  /** a press that moves less than this (css px) and ends within tapMs is a tap */
  tapSlop: 10,
  tapMs: 400,
  /** UI fades into viewing mode after this long without input (2, fixed) */
  idleSeconds: 8,
  /** the hint appears after this many seconds (2: 3–10 s) */
  hintDelaySeconds: 3,
};

export const FX = {
  /** ripple lifetime, seconds (6.3) */
  rippleSeconds: 1.5,
  /** ripple ring speed, css px per second */
  rippleSpeed: 220,
  /** ring width, css px */
  rippleWidth: 34,
  /** refraction strength, css px */
  rippleDistort: 7,
  /** ring light */
  rippleLight: 0.05,
  maxRipples: 8,
  /** wake samples kept and how long each lives, seconds. 24 → 48 with 12 px spacing: 24 only covered the last ~290 px of a drag */
  wakePoints: 48,
  wakeSpacing: 12,
  wakeSeconds: 1.6,
  /** wake light radius (css px) and strength. 16/0.07 → 22/0.18: the wake was invisible in captures */
  wakeRadius: 22,
  wakeLight: 0.18,
  /** how far motes are pushed by the wake (css px) and over what radius */
  wakePush: 26,
  wakePushRadius: 70,
  /** tide streak brightness. 0.06 → 0.16: the streak was invisible in captures; still fainter than any creature */
  tideLight: 0.16,
};

export const DEX = {
  /** cells within this Chebyshev distance belong to one group (4.3, fixed) */
  clusterReach: 2,
  /** groups this large are ignored (4.3, fixed) */
  maxClusterCells: 80,
  /** board scan interval in generations (4.3, fixed: 1 s at 5 gens/s) */
  scanEveryGens: 5,
  /** hit slop from the creature's bounding box, css px (4.4, fixed) */
  hitMouse: 16,
  hitTouch: 28,
  /** undiscovered creatures pulse with this period, seconds (4.5) */
  pulseSeconds: 3,
  /** name label lifetime, seconds (4.5) */
  nameSeconds: 2.5,
  /** collected light flies to the dex over this long, ms */
  flyMs: 1300,
  /** guarantee (4.2): when the tide starts carrying each rare creature, and how often it repeats */
  guarantee: {
    beaconAfterSeconds: 180,
    lwssAfterSeconds: 240,
    lwssAfterCollected: 10,
    pulsarAfterSeconds: 360,
    pulsarAfterCollected: 11,
    repeatSeconds: 40,
    clearBeacon: 6,
    clearLwss: 6,
    clearPulsar: 12,
  },
};

export const FINALE = {
  /** timeline, seconds (5: about 12 s in all) */
  pullStart: 0.4,
  pullEnd: 6.5,
  lifeStart: 6.0,
  lineAt: 8.5,
  choiceAt: 11.5,
  /** outer generations advance this slowly so each step reads as one breath */
  genSeconds: 0.5,
  /** final spacing of the outer lights, css px. 14 → 7: at 14 the shapes read as a lattice of squares (6.1) */
  pitchPx: 7,
  /** outer grid size (odd, so the Blinker sits in the middle). 161×121 → 261×161: at 7 px it must cover a 1440×900 screen */
  outerCols: 261,
  outerRows: 161,
  /**
   * Other seas sit on a lattice this many cells apart: every allowed kind fits in 4×4 in all phases.
   * 7 → 10 to make room for the jitter below.
   */
  lattice: 10,
  /**
   * Each sea is nudged by up to this many cells off its lattice point, so the field does not read as a grid.
   * 10 − 4 − 2×2 leaves a gap of at least 2 empty cells, which is enough to keep neighbours apart.
   */
  latticeJitter: 2,
  /** each outer light is drawn off its cell centre by up to this fraction of the spacing */
  lightJitter: 0.3,
  /** share of lattice slots that hold a sea */
  fill: 0.7,
  /** still lifes and oscillators only: nothing that grows or travels */
  otherKinds: [1, 2, 4, 5, 6, 7, 8, 9, 10] as readonly number[],
};

export const SOUND = {
  master: 0.5,
  /** drone partials (A1 and E2) and how they breathe */
  droneHz: [55, 82.41] as readonly number[],
  droneGain: 0.22,
  droneCutoff: 420,
  droneBreathHz: 0.07,
  /** species notes: major pentatonic from A3, two and a half octaves for 12 species */
  baseHz: 220,
  noteGain: 0.18,
  noteSeconds: 2.4,
};

export const QUALITY = {
  /** fps targets (7.3): desktop 60, phones 30 */
  targetDesktop: 60,
  targetTouch: 30,
  /** average over this window (7.3, fixed) */
  windowSeconds: 2,
  /** a window counts as slow below target × tolerance (vsync jitter keeps a healthy 60 at ~58–60) */
  tolerance: 0.9,
  /** after a step, wait this long before judging again so the new level is measured fairly */
  settleSeconds: 1,
  /** order is fixed by 7.3: resolution, then motes, then blur */
  levels: [
    { resolution: 1, particles: 1, blur: 2 },
    { resolution: 0.75, particles: 1, blur: 2 },
    { resolution: 0.5, particles: 1, blur: 2 },
    { resolution: 0.5, particles: 0.5, blur: 2 },
    { resolution: 0.5, particles: 0, blur: 2 },
    { resolution: 0.5, particles: 0, blur: 1 },
  ] as readonly { resolution: number; particles: number; blur: number }[],
};

export const SAVE = {
  /** localStorage key; every key of this piece starts with "yakou:" (7.4) */
  key: 'yakou:state',
  version: 1,
  /** autosave interval, seconds (7.4) */
  everySeconds: 30,
  /** restored cells get this age: the saved board keeps one bit per cell, so true ages are lost */
  restoredAge: 150,
};

export const RESIZE = {
  /**
   * Height changes below this fraction keep the grid (mobile address bar, 3.1).
   * 0.2: iOS Safari's bar collapse is ~10% of an 844px viewport.
   */
  ignoreHeightFraction: 0.2,
};

export const RENDER = {
  /** device pixel ratio cap (7.3, fixed) */
  maxPixelRatio: 2,
  /** light points render at this fraction of the canvas (7.2) */
  pointScale: 0.5,
  /** bloom renders at this fraction of the canvas (7.2) */
  bloomScale: 0.25,
  /** max jitter from cell centre, as fraction of cell size (6.3) */
  jitter: 0.15,
  /** birth swell duration, seconds (6.3) */
  birthSeconds: 0.2,
  /** death sink duration, seconds (6.3) */
  deathSeconds: 1.2,
  /** sprite radius in cell sizes. 1.6→2.4: neighbours must melt together, or dense swarms read as a dot grid (6.1) */
  spriteRadius: 2.4,
  /** gaussian falloff of the point core (higher = tighter core).
   * 12: sharp enough to read a creature's shape (stage 3), soft enough that swarms do not show a dot lattice (22 did, 6 smeared shapes) */
  coreSharpness: 12.0,
  /** brightness of a living point before tone mapping. 0.9→0.42: swarms blew out to white (6.1). 0.6 once the core got tighter */
  pointGain: 0.6,
  /** brightness of the death afterglow at its start */
  afterglowGain: 0.55,
  /** bloom strength in the composite */
  bloomGain: 1.4,
  /** how much the bloom lights the water itself */
  waterLight: 0.35,
  /** caustic shimmer strength (6.3: "ごく弱く") */
  caustics: 0.035,
  /** dither amplitude in 8-bit steps (6.3) */
  dither: 1.5,
  /** drifting particle density per layer (far, near) */
  particles: [0.6, 0.35] as const,
  /** Canvas 2D fallback: alpha of a living point. 0.9→0.5: additive sprites blew out without tone mapping */
  fallbackAlpha: 0.5,
  /** exposure for the 1 - exp(-x) tone curve; keeps the screen from blowing out (6.1) */
  exposure: 1.15,
};

/** Cell colours by age (6.2, fixed values). */
export const COLORS = {
  seaDeep: '#02060F',
  seaSurface: '#071A2E',
  newborn: '#F2FBFF',
  young: '#5FD9F2',
  mature: '#4FCF9A',
  elder: '#F0C36A',
  afterglow: '#1B4F8F',
  text: '#E6EEF5',
  /**
   * Blend knots in generations. Each pair is (start, end) of one smooth hand-over:
   * newborn→young over 0.3–2 (was 0.5–3: busy swarms stayed white), young→mature over 10–20, mature→elder over 150–300.
   * 6.2 names the colour at 0–1 / ~15 / ~150 / 300+; the knots keep each one dominant there.
   */
  ageKnots: [0.3, 2, 10, 20, 150, 300] as const,
};
