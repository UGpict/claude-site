/**
 * The slow current (v2 7.1). Light drawn at board point b appears at b + flow(b, t), in cells.
 * Low spatial frequency, so a swarm moves as one body; two incommensurate periods, so it never drifts one way for long.
 * TypeScript and GLSL below are the same formula: hit tests and labels use this file, the composite uses FLOW_GLSL.
 */

/** base periods in seconds, divided by the style's currentSpeed */
export const FLOW_PERIODS = [23, 37] as const;
/**
 * spatial wavelengths in cells. 41/29 → 70/55: at 41/29 two points 3 cells apart drifted 1.15 cells apart
 * under the strongest current, enough to stretch a swarm (tests/flow.test.ts)
 */
const WAVE = [70, 55] as const;
const TAU = Math.PI * 2;

export function flow(x: number, y: number, t: number, strength: number, speed: number): [number, number] {
  const w0 = (TAU / FLOW_PERIODS[0]) * speed, w1 = (TAU / FLOW_PERIODS[1]) * speed;
  const k0 = TAU / WAVE[0], k1 = TAU / WAVE[1];
  const dx = Math.sin(y * k0 + t * w0 + 0.5 * Math.sin(x * k1 * 0.7 - t * w1 * 0.5));
  const dy = Math.sin(x * k1 - t * w1 + 0.5 * Math.sin(y * k0 * 0.6 + t * w0 * 0.4));
  return [dx * strength, dy * strength * 0.7];
}

/** Screen-side board point → where its light is shown (cells). */
export function toShown(x: number, y: number, t: number, strength: number, speed: number): [number, number] {
  const [dx, dy] = flow(x, y, t, strength, speed);
  return [x + dx, y + dy];
}

/** Shown point → the board point whose light is there. Two fixed-point steps, as in the shader. */
export function toBoard(x: number, y: number, t: number, strength: number, speed: number): [number, number] {
  let [dx, dy] = flow(x, y, t, strength, speed);
  [dx, dy] = flow(x - dx, y - dy, t, strength, speed);
  return [x - dx, y - dy];
}

export const FLOW_GLSL = /* glsl */ `
const float FLOW_TAU = 6.28318530718;
vec2 flowAt(vec2 p, float t, float strength, float speed) {
  float w0 = FLOW_TAU / ${FLOW_PERIODS[0].toFixed(1)} * speed, w1 = FLOW_TAU / ${FLOW_PERIODS[1].toFixed(1)} * speed;
  float k0 = FLOW_TAU / ${WAVE[0].toFixed(1)}, k1 = FLOW_TAU / ${WAVE[1].toFixed(1)};
  float dx = sin(p.y * k0 + t * w0 + 0.5 * sin(p.x * k1 * 0.7 - t * w1 * 0.5));
  float dy = sin(p.x * k1 - t * w1 + 0.5 * sin(p.y * k0 * 0.6 + t * w0 * 0.4));
  return vec2(dx, dy * 0.7) * strength;
}
vec2 flowToBoard(vec2 s, float t, float strength, float speed) {
  vec2 d = flowAt(s, t, strength, speed);
  d = flowAt(s - d, t, strength, speed);
  return s - d;
}
`;
