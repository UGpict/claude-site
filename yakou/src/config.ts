// Every tunable number lives here. Note why when you change one.

export const SIM = {
  /**
   * simulationSpeed: generations per second. v2 6: 5 → 1. At 5 the sea never stopped twitching;
   * at 1 each step is slow enough for the light to breathe between generations (see RENDER birth/decay).
   */
  gensPerSecond: 1,
  /** reduced motion (7.5): half again, so oscillators breathe over 4 s */
  gensPerSecondReduced: 0.5,
  /** at most this many generations per animation frame (3.1, fixed) */
  maxGensPerFrame: 2,
  /** cell budget cap (3.1) */
  maxCells: 14400,
  /**
   * cellSize: one cell's side in css px (v2 6: 12–18). Was 6 px (36 px²): 14 000 tiny lights read as star dust.
   * 15 on wide screens gives 96×60 at 1440×900; phones use cellSizeNarrow so the board stays big enough for Pulsar.
   */
  cellSize: 15,
  cellSizeNarrow: 12,
  /** screens narrower than this (css px) use cellSizeNarrow */
  narrowWidth: 600,
  /** consecutive-alive counter saturates here (Uint16) */
  ageCap: 65535,
  /** generations-since-death counter saturates here (Uint8) */
  deadCap: 255,
};

export const SEEDS = {
  /** initialSeedCount (v2 6: 3 groups). Was 14: the first screen was already crowded and nothing read as "mine" */
  initialCount: 3,
  /** generations run before the first frame (v2 6: 20–40). 30 lets the seeds open up without filling the screen */
  warmupGens: 30,
  /** clear this radius before planting (3.2, fixed) */
  clearRadius: 4,
};

export const TIDE = {
  /**
   * seconds between tides on a referenceCells board (v2 6: 30–60 s); stretched on smaller boards so density per cell holds.
   * 45 → 60 s (round 6): at 45 the ash covered a third of the screen by 3 minutes. 60 generations per tide, against the old 50.
   */
  baseSeconds: 60,
  /** board size the base interval applies to: 96×60, the 1440×900 board */
  referenceCells: 5760,
  /**
   * never longer than this (v2 6: 30–60 s). Without the cap a 32×70 phone board waited 154 s and thinned to 46 cells
   * in the measurement (8.2 wants > 50).
   */
  maxSeconds: 90,
  /**
   * Low water (Phase 4): when fewer than lowCells cells are alive, an extra tide comes lowGapSeconds after the last one
   * instead of waiting the full interval. The 40×30 min run found a 32×70 phone board thinning to 29 cells (8.2 wants > 50)
   * while its average stayed in 4–7%; the interval itself is left alone (owner, 12/28: not to change the tide for density).
   * 40×30 min, phone board: none 6.8% / min 29 · 70 cells 20 s 7.0% / 43 · 60 cells 6 s 7.1% / 53 · 90 cells 10 s 7.5% / 57.
   * A higher floor raises the phone average; 60 / 6 is the lowest floor that clears 50 (desktop 6.2% / 127, unchanged)
   */
  lowCells: 60,
  lowGapSeconds: 6,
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
  /**
   * The title and one line ("夜の海にすむ、12の光の生き物をさがす。") stay this long on arrival, or until the first touch.
   * Owner 12/30: with no title and every collection cue turned down, it was unclear what the page was for. This overrides
   * v2 9's "no title": it is small, there is no start screen or button, and the sea is live behind it
   */
  introSeconds: 6,
  /** the hint appears after this many seconds (v2 9: 3–5 s; was 3). 4 → 7: after the intro has gone */
  hintDelaySeconds: 7,
  /**
   * The second hint, once ever (v2 9): after the first tap, when a creature that keeps its shape is on screen and nothing
   * has been collected yet. Shown for shapeHintSeconds, gone at the next touch. Remembered under its own localStorage key.
   */
  shapeHintAfter: 4,
  shapeHintSeconds: 8,
};

export const FX = {
  /** rippleDuration, seconds (v2 6: 4). Was 1.5 */
  rippleSeconds: 4,
  /** ripple ring speed, css px per second. 220 → 70 so a 4 s ripple spreads about as far as the old one, slowly */
  rippleSpeed: 70,
  /** ring width, css px */
  rippleWidth: 34,
  /** rippleStrength: refraction, css px. 7 → 4: calmer water */
  rippleDistort: 4,
  /** ring light. 0.05 → 0.02 (Phase 1) → 0.05 (Phase 2): at 0.02 the 0–100 ms ripple of v2 8.1 could not be seen */
  rippleLight: 0.05,
  maxRipples: 8,
  /**
   * Tap light (Phase 2, v2 8.1), on the press time: rises over tapRise (0.1–0.8 s), spreads from tapRadius[0] to [1] css px
   * over tapSpread (0.8–2 s), fades over tapFade (until 5 s) while the planted cells take over.
   * Only a tap that plants gets it, and only around the tap: the screen never flashes.
   */
  /** 0.16 → 0.3: at 0.16 the 0.1–0.8 s light was almost invisible on a paused-clock capture (shots/touch) */
  tapLight: 0.3,
  tapRise: [0.08, 0.7] as const,
  tapRadius: [16, 58] as const,
  tapSpread: [0.6, 2.2] as const,
  /** fade 1.6–5 → 1.8–5.5 s: at 5 s the light was gone before the new cells had risen, and the spot dipped */
  tapFade: [1.8, 5.5] as const,
  /**
   * Pile-up cap for repeated taps (v2 8.1): a new ripple or tap light is weaker by 1 / (1 + falloff × n), where n counts
   * effects within tapStackRadius css px from the last tapStackSeconds (each by its own strength), never below tapStackFloor.
   * The shader also soft-clips the sum.
   */
  tapStackRadius: 120,
  tapStackSeconds: 2,
  /** 0.6 / 0.25 → 1.0 / 0.2: ten taps in 1.4 s still peaked at 1.6× one tap */
  tapStackFalloff: 1.0,
  tapStackFloor: 0.2,
  /** wake samples kept and how long each lives, seconds. 1.6 → 4 (v2 8.2: the trail fades over 3–5 s); 48 → 64 points for the longer trail */
  wakePoints: 64,
  wakeSpacing: 12,
  wakeSeconds: 4,
  /** wake light radius (css px) and strength */
  wakeRadius: 22,
  wakeLight: 0.06,
  /** the newest part of the wake rises over this share of its life, so the fingertip is never the brightest point (v2 8.2) */
  wakeHeadRise: 0.12,
  /** the light trails the finger with this time constant, seconds (v2 8.2: a little behind) */
  wakeLag: 0.14,
  /** after release the lure coasts and slows with this time constant, and stops below wakeStopSpeed css px/s (v2 8.2: weak inertia) */
  wakeInertia: 0.35,
  wakeStopSpeed: 25,
  /** how far motes are pushed by the wake (css px) and over what radius. B2 has no free motes, so this only shows in A/B/C */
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
  /** board scan interval in generations. 5 → 1: at 1 gen/s this keeps the 1 s scan of 4.3 */
  scanEveryGens: 1,
  /** hit slop from the creature's bounding box, css px (4.4, fixed) */
  hitMouse: 16,
  hitTouch: 28,
  /** pulseDuration: undiscovered creatures breathe with this period, seconds (v2 10: 10–15). Was 3 */
  pulseSeconds: 12,
  /**
   * How much an undiscovered creature's swarm brightens at the top of its pulse. 0.25 → 0.1 (v2 10: weaken the highlight a lot;
   * no rings or markers) → 0.3 (owner 12/30: finding is the point; at 0.1 the creatures could not be told from the rest).
   * The pulse itself stays at pulseSeconds
   */
  markPulse: 0.3,
  /**
   * An undiscovered creature's own cells get an extra, even core (× markCore) that the swarm does not fade, and the haze over it
   * thins by markHaze, so its shape can be read and matched to the dex (owner 12/30: a Glider read as a soft blob like any other)
   */
  markCore: 1.6,
  markHaze: 0.45,
  /** name label lifetime, seconds (4.5). 2.5 → 4.5 with a 1 s fade in and a 1.5 s fade out (v2 10: quiet fades) */
  nameSeconds: 4.5,
  nameFadeIn: 1,
  nameFadeOut: 1.5,
  /** collected light flies to the dex over this long, ms. 1300 → 1800: slower, calmer */
  flyMs: 1800,
  /** at most this many motes fly to the dex; was one per cell (a Pulsar sent 48). v2 10: fewer particles. 5 → 12 (owner 12/30: a find should be felt) */
  flyMotes: 12,
  /** the dex slots sit at this opacity until needed: hover, focus, an open card, or a few seconds after a find (v2 10). The count line stays readable (Phase 4: 4.5:1) */
  dexRestOpacity: 0.8,
  dexLitSeconds: 4,
  /** guarantee (4.2): when the tide starts carrying each rare creature, and how often it repeats */
  guarantee: {
    beaconAfterSeconds: 180,
    lwssAfterSeconds: 240,
    lwssAfterCollected: 10,
    pulsarAfterSeconds: 360,
    pulsarAfterCollected: 11,
    repeatSeconds: 40,
    /**
     * Phase 3 (v2 10): at 1 gen/s Pond, Ship and Toad no longer turn up reliably by themselves (10 min, nothing collected:
     * Toad on 4/12 runs, Ship 9/12, Pond 12/12 but as late as 582 s on 96×60; worse on 32×70 and with reduced motion).
     * From `rareAfter` seconds the tide carries each one that is not collected and has not been on the board for
     * `rareAbsentSeconds`, then every repeatSeconds while it stays away. Times are seconds the page was shown.
     */
    // 1–6 usually appear in the first minutes; the late 420 s entry is only a floor for reduced motion (0.5 gen/s),
    // where Loaf (96×60) and Glider (32×70) still missed 10 min on 1–2 of 12 runs
    rareAfter: { 7: 150, 9: 200, 8: 280, 1: 420, 2: 420, 3: 420, 4: 420, 5: 420, 6: 420 } as Record<number, number>,
    rareAbsentSeconds: 120,
    clearBeacon: 6,
    /** room cleared around a carried Pond, Ship or Toad */
    clearRare: 5,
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
  /** outer generations advance this slowly so each step reads as one breath. 0.5 → 2 (Phase 3: Blinkers blinked twice a second) */
  genSeconds: 2,
  /** outer lights rise and fade over these many seconds instead of switching (Phase 3, like the sea's birth/decay) */
  outerBirth: 1.5,
  outerDecay: 3,
  /**
   * Outer light size as a share of the spacing, and its strength. 0.32 / 0.75 → 1.0 / 0.2 (Phase 3): sharp points on black read as
   * a starfield (v2 3), and at 0.62 small rings still showed; large faint lights let each sea's cells melt into one soft body
   */
  lightSize: 1.0,
  lightAlpha: 0.2,
  /**
   * While the camera is still close the outer lights are huge; their strength is scaled by min(1, lightNearPx / pitch) so the
   * screen does not wash over (Phase 3: at 2 s the whole screen turned teal). Each outer sea also gets a depth of
   * depthMin..1, so the field reads as distance rather than an even sprinkle of stars
   */
  lightNearPx: 14,
  depthMin: 0.35,
  /** our sea breathes on this period, seconds. ~3 → 12 (same as the dex pulse) */
  breatheSeconds: 12,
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
  /** share of lattice slots that hold a sea. 0.7 → 0.3 (Phase 3: at 0.45 still an even sprinkle; more dark between them, v2 3) */
  fill: 0.3,
  /** still lifes and oscillators only: nothing that grows or travels */
  otherKinds: [1, 2, 4, 5, 6, 7, 8, 9, 10] as readonly number[],
};

export const SOUND = {
  /** overall level. 0.5 → 0.32 (v2 11: quiet) */
  master: 0.32,
  /** seconds for the sound to come in after the button (the drone takes twice as long) */
  fadeInSeconds: 2.5,
  /** low-pass over everything, Hz (v2 11: no sharp highs). The highest note (880 Hz) and its faint octave (1.76 kHz) sit under it */
  topCutoff: 2400,
  /** drone partials (A1 and E2) */
  droneHz: [55, 82.41] as readonly number[],
  droneGain: 0.22,
  droneCutoff: 420,
  /**
   * The drone breathes on two slow cycles that never line up (gain, then filter), periods ≈ 32 s and 21 s; was one 14 s
   * sine, which read as a loop (v2 11). driftHz / driftCents move the upper partial a few cents over ≈ 77 s.
   */
  droneBreathHz: [0.031, 0.047] as readonly number[],
  driftHz: 0.013,
  driftCents: 6,
  /** species notes: major pentatonic from 196 Hz (G3; was A3 220), two and a half octaves for 12 species */
  baseHz: 196,
  noteGain: 0.16,
  /** note attack 0.02 → 0.12 s (v2 11: soft start); the note fades on a quarter of noteSeconds */
  attackSeconds: 0.12,
  noteSeconds: 2.8,
  octaveGain: 0.1,
  /** notes within duckSeconds of each other share the level: the n-th is 1 / n as loud (v2 11: no pile-up) */
  duckSeconds: 2,
  /** the collect note's tail: a short echo through a dark filter */
  echoSend: 0.35,
  echoSeconds: 0.38,
  echoFeedback: 0.38,
  echoCutoff: 1100,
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
  /** dither amplitude in 8-bit steps: the dark gradients band without it */
  dither: 1.5,
  /** Canvas 2D fallback: alpha of a fully lit cell */
  fallbackAlpha: 0.32,
  /** 8-bit targets cannot hold a slow exponential fade; stochastic rounding keeps the average right */
  stochasticRounding: true,
  /**
   * Visual exposure eases down when the sea gets crowded (v2 6.2), so 30 s of tapping does not light the screen up.
   * Above adaptDensity (share of live cells) brightness scales by 1 / (1 + adaptStrength × excess / adaptDensity).
   */
  adaptDensity: 0.05,
  adaptStrength: 0.8,
  /** how fast that exposure follows, seconds */
  adaptSeconds: 6,
  /**
   * Long-lived cells settle to this share of full glow, easing between these ages (generations).
   * Round 6: with every cell equally bright the still ash filled the screen like a petri dish; dimming it leaves
   * the bright light to young, active swarms, so the eye has somewhere to go and most of the sea stays quiet.
   */
  elderGlow: 0.35,
  elderDimAges: [12, 90] as const,
};

export type StyleName = 'deep' | 'plankton' | 'plankton2' | 'fluid';

/**
 * The three looks compared in Phase 1 (v2 14). They differ in structure, not only colour:
 * how visible single cells are, how wide and how sharp-edged the swarm field is, how long light lingers, and how the water moves.
 * Every value is a starting point found by looking at captures; see docs/plans/yakou.md for the rounds.
 */
export interface Style {
  /** coreIntensity: Layer 1, the faint light at each live cell (0 = no visible cells) */
  coreIntensity: number;
  /** core radius in cells */
  coreRadius: number;
  /** coreJitter: how far each core sits off its cell centre, as a share of a cell (0.7 = up to ±0.35) */
  coreJitter: number;
  /** coreVary: per-cell spread of core brightness and size (0 = every core alike, which reads as a dot grid when packed) */
  coreVary: number;
  /** coreDenseFade: how much cores fade inside a dense swarm (0 = none). The body's soft light carries the interior instead */
  coreDenseFade: number;
  /** glowIntensity: Layer 2, the swarm light made from the density field */
  glowIntensity: number;
  /** densityRadius: blur of the swarm field, in cells. Larger joins neighbours into one body */
  densityRadius: number;
  /**
   * swarm edge: the field is shaped by smoothstep(edgeLow, edgeHigh, density). A narrow band gives a metaball outline.
   * Blurred Life ash measures about 0.2–0.4 in a swarm, so edgeHigh sits around 0.3; at 0.7 the swarms never lit up (round 3).
   */
  edgeLow: number;
  edgeHigh: number;
  /** bloomRadius: Layer 3, the faint light the swarm casts on the water, in cells */
  bloomRadius: number;
  waterIntensity: number;
  /** birthTime: seconds for a new cell's light to rise (exponential; ~95% after this long) */
  birthTime: number;
  /** freshTint: how far a new birth leans to the newborn colour before settling (0.6 until B2). A brighter flash per birth reads as blinking */
  freshTint: number;
  /** decayTime: seconds for a dead cell's light to fade (~95% gone after this long) */
  decayTime: number;
  /** particleCount: mote density as a share of the old one (v2 6: 10%) */
  particleCount: number;
  /** particleSpeed: as a share of the old drift speed (v2 6: 20%) */
  particleSpeed: number;
  /** currentStrength: how far the current carries the light, in cells. Hit tests use the same offset */
  currentStrength: number;
  /** currentSpeed: 1 = the base periods of 23 s and 37 s (v2 7.1: 15–40 s) */
  currentSpeed: number;
  /** ink: how much the field outline is warped by slow noise (0 = round) */
  ink: number;
  /** surface light from above (v2 7.2) */
  surfaceLight: number;
  /** exposure for the tone curve; brightest possible light is capped at maxLight luminance */
  exposure: number;
  maxLight: number;
}

export const STYLES: Record<StyleName, Style> = {
  /**
   * A: the quietest. Small tight swarms, almost no visible cells, nearly no water light, no motes.
   * densityRadius 0.9 → 1.2 and a wider edge band: at 0.9 the field was barely blurred, each birth crossed the edge at once,
   * and 10% of pixels changed every 250 ms while idle (3% for B) — the darkest look was the most restless
   */
  deep: {
    coreIntensity: 0.05, coreRadius: 0.4, coreJitter: 0.7, coreVary: 0, coreDenseFade: 0,
    glowIntensity: 0.5, densityRadius: 1.2, edgeLow: 0.06, edgeHigh: 0.36,
    bloomRadius: 3, waterIntensity: 0.06,
    birthTime: 1.5, freshTint: 0.6, decayTime: 5,
    particleCount: 0, particleSpeed: 0.2,
    currentStrength: 0.35, currentSpeed: 0.8, ink: 0,
    surfaceLight: 0.4, exposure: 1.0, maxLight: 0.32,
  },
  /** B: noctiluca. Cells show as soft beads inside a teal body; the water around is lit; a few motes near the swarms */
  plankton: {
    coreIntensity: 0.42, coreRadius: 0.36, coreJitter: 0.7, coreVary: 0, coreDenseFade: 0,
    glowIntensity: 0.42, densityRadius: 1.1, edgeLow: 0.1, edgeHigh: 0.36,
    bloomRadius: 4, waterIntensity: 0.12,
    birthTime: 1.5, freshTint: 0.6, decayTime: 5,
    particleCount: 0.1, particleSpeed: 0.2,
    currentStrength: 0.7, currentSpeed: 1, ink: 0.15,
    surfaceLight: 0.8, exposure: 1.1, maxLight: 0.55,
  },
  /**
   * B2: B adjusted after the owner's review of Phase 1 (2026-12-28). B itself is kept above for comparison.
   * - cores at 75% of B (0.42 → 0.315); the swarm's soft light (glowIntensity, water) is unchanged
   * - packed cells read as a dot grid: wider nudge (0.7 → 0.95), per-cell brightness and size spread,
   *   and cores fade inside dense swarms so the interior is soft light, beads show mostly near the edges.
   *   coreDenseFade 0.6 → 0.35 (owner, 2026-12-29): at 0.6 the big bodies lost almost every bead inside and leaned toward C
   * - no free motes (particleCount 0)
   * - longer easing so less blinks: birth 1.5 → 3.5 s, decay 5 → 9 s, and a fresh birth leans less to the newborn colour (0.6 → 0.25).
   *   At 2.5 s / 7 s idle flicker only fell from 7.4% to 5.0% of pixels per 250 ms (same run, seed 1)
   * - the current is the same as B
   */
  plankton2: {
    coreIntensity: 0.315, coreRadius: 0.36, coreJitter: 0.95, coreVary: 0.6, coreDenseFade: 0.35,
    glowIntensity: 0.42, densityRadius: 1.1, edgeLow: 0.1, edgeHigh: 0.36,
    bloomRadius: 4, waterIntensity: 0.12,
    birthTime: 3.5, freshTint: 0.25, decayTime: 9,
    particleCount: 0, particleSpeed: 0.2,
    currentStrength: 0.7, currentSpeed: 1, ink: 0.15,
    surfaceLight: 0.8, exposure: 1.1, maxLight: 0.55,
  },
  /** C: light dissolving in water. No cells at all; a wide field with a warped ink edge; light lingers twice as long */
  fluid: {
    coreIntensity: 0, coreRadius: 0.4, coreJitter: 0.7, coreVary: 0, coreDenseFade: 0,
    glowIntensity: 0.5, densityRadius: 1.5, edgeLow: 0.08, edgeHigh: 0.3,
    bloomRadius: 4.5, waterIntensity: 0.1,
    birthTime: 2.5, freshTint: 0.6, decayTime: 10,
    particleCount: 0.05, particleSpeed: 0.15,
    currentStrength: 1.1, currentSpeed: 0.7, ink: 0.6,
    surfaceLight: 0.6, exposure: 1.0, maxLight: 0.5,
  },
};

/** the look used without ?style= */
// B2 approved by the owner on 2026-12-29 (Phase 1). B, A and C stay reachable through ?style= for comparison
export const DEFAULT_STYLE: StyleName = 'plankton2';

/**
 * Palette (v2 5). Teal-centred, small hue range, gold only for the rare; nothing near white.
 * The names below keep the old keys so the finale and the dex need no changes.
 */
export const COLORS = {
  /** 深海 */
  seaDeep: '#03131B',
  /** 背景中間色 */
  seaMid: '#05202A',
  /** 水面付近 */
  seaSurface: '#08303B',
  /** 誕生時の光 */
  newborn: '#79C7BD',
  /** 若い生命 */
  young: '#48AEA9',
  /** 成熟した生命 */
  mature: '#298E89',
  /** 長寿の生命 */
  elder: '#76B5A0',
  /** 希少な生命: very old cells only, kept small */
  rare: '#B5B98D',
  /** 弱い残光 */
  afterglow: '#124454',
  /** UI文字 */
  text: '#B9CFD1',
  /**
   * Age along the palette, in generations: newborn → young by 2, young → mature by 15, mature → elder by 150, elder → rare by 400.
   * At 1 gen/s these are seconds, so colour changes are slow by themselves.
   */
  ageKnots: [2, 15, 150, 400] as const,
};
