import { DEX, FX } from '../../config';
import { FLOW_GLSL } from '../flow';

export const MAX_RIPPLES = FX.maxRipples;
export const MAX_WAKE = FX.wakePoints;

/**
 * Glow update, one texel per cell (v2 6.1). The board never reaches the screen directly:
 * each cell keeps a visual brightness that eases toward alive/dead with frame-rate independent exponentials.
 *   R glow      → 1 while alive (birth tau), → 0 after death (decay tau). Re-birth starts from what is left.
 *   G age       → palette position / 4, eased so colour never jumps
 *   B 0.5+0.5·f → f = +1 just born, −1 dying, 0 settled; tints toward the birth colour or the afterglow
 *   A mark      → undiscovered-creature mark, eased over 2 s
 */
export const GLOW_UPDATE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState, uPrev;
uniform float uDt, uBirthTau, uDecayTau, uRound, uSeed;
uniform vec3 uElder; // glow of long-lived cells, and the ages over which they dim
uniform vec4 uKnots; // age knots in generations
out vec4 o;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + uSeed) * 43758.5453); }
float decodeAge(float g) { return g < 127.5 ? g : (g > 254.5 ? 500.0 : 128.0 + (g - 128.0) * 172.0 / 126.0); }
float ease(float cur, float target, float tau) { return cur + (target - cur) * (1.0 - exp(-uDt / max(tau, 1e-3))); }

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, c, 0);
  vec4 p = texelFetch(uPrev, c, 0);
  bool alive = s.r > 0.5;
  float age = decodeAge(floor(s.g * 255.0 + 0.5));
  float a = smoothstep(0.0, uKnots.x, age) + smoothstep(uKnots.x, uKnots.y, age)
          + smoothstep(uKnots.y, uKnots.z, age) + smoothstep(uKnots.z, uKnots.w, age);
  // long-lived cells (most of the still ash) settle to a dimmer light, so the eye goes to where something is happening
  float lit = mix(1.0, uElder.x, smoothstep(uElder.y, uElder.z, age));
  float glow = ease(p.r, alive ? lit : 0.0, alive ? uBirthTau : uDecayTau);
  // a dead cell keeps its colour while it fades; a fresh birth starts at the newborn end
  float col = alive ? (p.r < 0.02 ? a / 4.0 : ease(p.g, a / 4.0, 1.0)) : p.g;
  float f = p.b * 2.0 - 1.0;
  f = ease(f, alive ? (age < 1.0 ? 1.0 : 0.0) : -1.0, alive ? 1.2 : uDecayTau * 0.5);
  float mark = ease(p.a, s.a, 2.0);
  o = vec4(glow, col, f * 0.5 + 0.5, mark);
  if (uRound > 0.5) o = floor(o * 255.0 + hash(vec2(c))) / 255.0;
}
`;

/** Separable 9-tap gaussian on the wrapping cell grid. The first pass premultiplies colour by glow. */
export const FIELD_BLUR_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform float uPremul;
in vec2 vUv;
out vec4 o;
vec4 tap(vec2 uv) {
  vec4 v = texture(uSrc, uv);
  return uPremul > 0.5 ? vec4(v.r, v.r * v.g, v.r * v.b, v.r * v.a) : v;
}
void main() {
  vec4 c = tap(vUv) * 0.2270270;
  c += (tap(vUv + uDir * 1.3846154) + tap(vUv - uDir * 1.3846154)) * 0.3162162;
  c += (tap(vUv + uDir * 3.2307692) + tap(vUv - uDir * 3.2307692)) * 0.0702703;
  o = c;
}
`;

/**
 * Composite (v2 4): sea, surface light, the three layers of life light, ripples and wake, tone curve, dither.
 * Positions are worked out in cells: screen → (ripple refraction) → (current) → board.
 */
export const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;
#define MAX_RIPPLES ${MAX_RIPPLES}
#define MAX_WAKE ${MAX_WAKE}
uniform sampler2D uGlow, uField, uWater;
uniform ivec2 uGrid;
uniform vec2 uCss, uOffset;
uniform float uCell, uTime;
uniform vec3 uDeep, uMid, uSurface;
uniform vec3 uAfter, uNewborn, uYoung, uMature, uElder, uRare;
// style
uniform vec4 uCore;      // intensity, radius, jitter, vary
uniform float uCoreFade; // cores fade inside dense swarms
uniform float uFresh;    // how far a fresh birth leans to the newborn colour
uniform vec4 uSwarm;     // intensity, edge low, edge high, ink
uniform float uWaterI, uSurfaceLight, uExposure, uMaxLight, uAdapt, uPulse, uDither;
uniform vec2 uFlow;      // strength (cells), speed
uniform vec2 uMotes;     // density, speed
// effects, css px, top-left origin
uniform vec4 uRipple[MAX_RIPPLES]; // x, y, age (0..1 of the ripple's life), strength
uniform vec4 uGlowAt[MAX_RIPPLES]; // tap lights: x, y, age in seconds, strength
uniform vec4 uTapT;      // rise start, rise end, fade start, fade end (s)
uniform vec4 uTapR;      // radius start, radius end (css px), spread start, spread end (s)
uniform float uTapLight;
uniform float uWakeHead;
uniform float uMarkK;    // how much an undiscovered creature brightens at the top of its pulse
// x: core boost for an undiscovered creature's cells, y: how much its haze thins (owner 12/30: findable).
// A constant from config, not a uniform: one more uniform pushed this shader onto a slower path on D3D11 (frames of 67–117 ms
// in the first seconds and a quality step on this PC, 12/30)
const vec2 uMarkShape = vec2(${DEX.markCore.toFixed(4)}, ${DEX.markHaze.toFixed(4)});
uniform vec4 uRippleK;   // speed, width, distort, light
uniform float uRippleSeconds;
uniform vec4 uWake[MAX_WAKE];
uniform float uWakeAge[MAX_WAKE];
uniform vec4 uWakeK;     // radius, light, push, push radius
in vec2 vUv;
out vec4 o;
${FLOW_GLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

// cubic B-spline from four bilinear fetches: no diamond creases at 15 px per texel
vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
vec4 bicubic(sampler2D t, vec2 uv, vec2 size) {
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 off = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec4 s0 = texture(t, off.xz), s1 = texture(t, off.yz), s2 = texture(t, off.xw), s3 = texture(t, off.yw);
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}

// palette position 0..4: newborn, young, mature, elder, rare
vec3 palette(float a) {
  vec3 c = mix(uNewborn, uYoung, clamp(a, 0.0, 1.0));
  c = mix(c, uMature, clamp(a - 1.0, 0.0, 1.0));
  c = mix(c, uElder, clamp(a - 2.0, 0.0, 1.0));
  return mix(c, uRare, clamp(a - 3.0, 0.0, 1.0));
}
vec3 tint(float age4, float f) {
  vec3 c = palette(age4);
  c = mix(c, uNewborn, max(f, 0.0) * uFresh);
  return mix(c, uAfter, max(-f, 0.0));
}

// sparse motes, one candidate per cell of a jittered grid; they never blink
float motes(vec2 p, float density, float radius) {
  vec2 id = floor(p);
  float m = 0.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 cid = id + vec2(x, y);
    vec2 h = hash2(cid);
    if (h.x > density) continue;
    vec2 c = cid + 0.2 + 0.6 * hash2(cid + 7.1);
    float r = radius * (0.5 + h.y);
    m += smoothstep(r, 0.0, length(p - c)) * (0.4 + 0.6 * h.y);
  }
  return m;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uCss;
  float t = uTime;

  // ripples: refraction plus a faint ring
  vec2 offset = vec2(0.0);
  float ring = 0.0;
  for (int i = 0; i < MAX_RIPPLES; i++) {
    vec4 r = uRipple[i];
    if (r.z > 1.0) continue;
    float radius = r.z * uRippleSeconds * uRippleK.x;
    vec2 d = px - r.xy;
    float dist = length(d);
    float k = (dist - radius) / uRippleK.y;
    if (abs(k) > 1.0) continue;
    float fade = (1.0 - r.z) * (1.0 - r.z) * r.w;
    float wave = sin(k * 3.14159) * (1.0 - k * k);
    offset += (d / max(dist, 1.0)) * wave * uRippleK.z * fade;
    ring += (1.0 - k * k) * fade;
  }
  // overlapping rings soft-clip instead of adding up (v2 8.1: repeated taps never pile up)
  ring = ring / (1.0 + 0.5 * ring) * 1.5;
  // tap light: rises where the tap planted, spreads slowly, fades while the new cells take over (v2 8.1)
  float tap = 0.0;
  for (int i = 0; i < MAX_RIPPLES; i++) {
    vec4 g = uGlowAt[i];
    if (g.w <= 0.0) continue;
    float env = smoothstep(uTapT.x, uTapT.y, g.z) * (1.0 - smoothstep(uTapT.z, uTapT.w, g.z));
    float rad = mix(uTapR.x, uTapR.y, smoothstep(uTapR.z, uTapR.w, g.z));
    vec2 d = px - g.xy;
    tap += g.w * env * exp(-dot(d, d) / (rad * rad));
  }
  tap = 1.0 - exp(-tap);
  // wake: light along the drag and a push for the motes
  float wake = 0.0;
  vec2 push = vec2(0.0);
  for (int i = 0; i < MAX_WAKE; i++) {
    float a = uWakeAge[i];
    if (a > 1.0) continue;
    vec4 w = uWake[i];
    vec2 d = px - w.xy;
    float f = 1.0 - a;
    // the newest samples rise first, so the fingertip is never the brightest point (v2 8.2)
    wake += exp(-dot(d, d) / (uWakeK.x * uWakeK.x)) * f * f * smoothstep(0.0, uWakeHead, a);
    push += w.zw * exp(-dot(d, d) / (uWakeK.w * uWakeK.w)) * f;
  }

  vec2 cellPos = (px + offset - uOffset) / uCell;
  vec2 b = flowToBoard(cellPos, t, uFlow.x, uFlow.y);
  vec2 grid = vec2(uGrid);

  // Layer 2 and 3: the density field, sampled smoothly; ink warps where it is read
  vec2 warp = uSwarm.w * vec2(sin(b.y * 0.37 + t * 0.11 + sin(b.x * 0.23 - t * 0.05)),
                              sin(b.x * 0.31 - t * 0.09 + sin(b.y * 0.27 + t * 0.04)));
  vec4 f1 = bicubic(uField, (b + warp) / grid, grid);
  vec4 f2 = bicubic(uWater, (b + warp * 1.5) / grid, grid);
  float d1 = max(f1.r, 0.0), d2 = max(f2.r, 0.0);
  vec3 swarmCol = tint(f1.g / max(d1, 1e-4) * 4.0, f1.b / max(d1, 1e-4) * 2.0 - 1.0);
  float mark = clamp(f1.a / max(d1, 1e-4), 0.0, 1.0);
  // denser middles lean toward the birth colour: a lit core inside the body, never white
  swarmCol = mix(swarmCol, uNewborn, smoothstep(0.7, 1.8, d1 / uSwarm.z) * 0.4);
  // an outline from the threshold, and brightness that keeps rising towards the dense middle: a body of light, not a flat lump
  // Round 4 showed a pure threshold reads as opaque cells. Mix a faint outline with a continuous profile:
  // bright in the dense middle, falling off softly, so it reads as light in water.
  float d1n = d1 / uSwarm.z;
  float swarm = smoothstep(uSwarm.y, uSwarm.z, d1) * 0.3 + 0.7 * (1.0 - exp(-d1n * d1n * 0.7));
  // an undiscovered creature: its haze thins so the cores below read as its shape, and it brightens on the pulse
  swarm *= (1.0 - uMarkShape.y * mark) * (1.0 + uMarkK * mark * uPulse);
  vec3 waterCol = mix(uMature, tint(f2.g / max(d2, 1e-4) * 4.0, 0.0), 0.5);

  // Layer 1: each cell's faint core, nudged off the lattice
  vec3 core = vec3(0.0);
  if (uCore.x > 0.0) {
    vec2 base = floor(b);
    float r2 = uCore.y * uCore.y;
    for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 c = base + vec2(x, y);
      ivec2 ci = ivec2(mod(c, grid));
      vec4 g = texelFetch(uGlow, ci, 0);
      if (g.r < 0.003) continue;
      // off the lattice: a fixed nudge plus a slow wander of its own, so neighbours never line up for long
      vec2 h = hash2(c);
      vec2 centre = c + 0.5 + (h - 0.5) * uCore.z + 0.18 * vec2(sin(t * 0.21 + h.x * 6.28), cos(t * 0.17 + h.y * 6.28));
      vec2 d = b - centre;
      // per-cell spread of brightness and size: alike cores packed together read as a lattice
      float v = hash(c + 9.2);
      float k = 1.0 - uCore.w * v;
      float rr = r2 * (1.0 + uCore.w * (hash(c + 3.7) - 0.5));
      // an undiscovered creature's cells: even and brighter, so its cores draw its shape (owner 12/30).
      // Folded into the one exp: a second exp per cell cost a quality step on this PC (12/30)
      float km = mix(k, 1.0 + uMarkShape.x * (0.75 + 0.25 * uPulse), g.a);
      core += tint(g.g * 4.0, g.b * 2.0 - 1.0) * g.r * km * exp(-dot(d, d) / rr);
    }
    // inside a dense swarm the body's soft light carries it; beads stay near the edges (not on an undiscovered creature)
    core *= 1.0 - uCoreFade * smoothstep(0.55, 1.1, d1n) * (1.0 - mark);
  }

  // Layer 3 is normalised like Layer 2, so the halo reaches the water around a swarm
  float water = d2 / uSwarm.z;
  vec3 light = core * uCore.x + swarmCol * swarm * uSwarm.x + waterCol * water * uWaterI;
  light += uYoung * (ring * uRippleK.w + wake * uWakeK.y) + uNewborn * tap * uTapLight;
  light *= uAdapt;
  // tone curve on luminance: hue stays on the palette, nothing can reach white
  float L = dot(light, vec3(0.2126, 0.7152, 0.0722));
  float Lm = uMaxLight * (1.0 - exp(-L * uExposure / uMaxLight));
  light *= Lm / max(L, 1e-5);

  // the sea: lighter towards the surface, deep below; light from above barely there
  float depth = 1.0 - vUv.y;
  // most of the screen is deep water; the surface colour only shows in the top fifth
  vec3 sea = mix(uSurface, uMid, smoothstep(0.0, 0.22, depth));
  sea = mix(sea, uDeep, smoothstep(0.15, 0.75, depth));
  float shaft = 0.5 + 0.5 * sin(px.x * 0.0045 + sin(px.x * 0.0017 + t * 0.021) * 2.2 + t * 0.013 - depth * 1.3);
  sea += uSurface * uSurfaceLight * 0.22 * shaft * shaft * pow(1.0 - depth, 2.2);

  // motes: only where the swarms light the water
  vec2 aspect = vec2(uCss.x / uCss.y, 1.0);
  vec2 wp = vec2(vUv.x, 1.0 - vUv.y) * aspect;
  vec2 pushUv = push * uWakeK.z / uCss.y;
  float ms = uMotes.y;
  float m = motes((wp + pushUv) * 24.0 + vec2(t * 0.15 * ms, t * 0.06 * ms) + vec2(sin(t * 0.04 + wp.y * 3.0) * 0.3, 0.0), uMotes.x, 0.07);
  vec3 moteCol = uYoung * m * (0.004 + water * 0.05);

  vec3 col = sea + light + moteCol * uAdapt;
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) * (uDither / 255.0);
  o = vec4(col, 1.0);
}
`;
