import { AGE_GLSL } from './common';

export const POINTS_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${AGE_GLSL}
uniform sampler2D uState;
uniform ivec2 uGrid;
uniform vec2 uView;     // css px
uniform vec2 uOffset;   // css px, grid origin
uniform float uCell;    // css px
uniform float uPhase;   // seconds since the last generation
uniform float uGenPeriod;
uniform float uBirth, uDeath, uJitter, uRadius, uGain, uAfterGain;
uniform vec3 uAfterglow;
uniform float uPulse;    // 0..1, slow breathing for undiscovered creatures
in vec2 aCorner;
out vec2 vUv;
out vec3 vColor;

void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0); vColor = vec3(0.0); }

void main() {
  ivec2 c = ivec2(gl_InstanceID % uGrid.x, gl_InstanceID / uGrid.x);
  vec4 s = texelFetch(uState, c, 0);
  float age = decodeAge(floor(s.g * 255.0 + 0.5));
  float dead = floor(s.b * 255.0 + 0.5);
  vec3 col;
  float intensity, size;
  if (s.r > 0.5) {
    float a = age + min(uPhase / uGenPeriod, 1.0);
    col = ageColor(a);
    float swell = age < 0.5 ? smoothstep(0.0, uBirth, uPhase) : 1.0;
    size = mix(0.35, 1.0, swell);
    intensity = uGain * mix(0.5, 1.0, swell);
    // undiscovered creatures: the outline of light breathes (4.5)
    float mark = s.a * uPulse;
    intensity *= 1.0 + mark * 1.1;
    size *= 1.0 + mark * 0.35;
    col = mix(col, vec3(0.95, 0.99, 1.0), mark * 0.25);
  } else {
    if (dead > 250.0) { hide(); return; }
    float td = (dead - 1.0) * uGenPeriod + uPhase;
    float k = td / uDeath;
    if (k >= 1.0) { hide(); return; }
    // sink: lose the age colour first, then settle into the deep blue afterglow
    col = mix(ageColor(age), uAfterglow, smoothstep(0.0, 0.4, k));
    float f = 1.0 - k;
    intensity = uAfterGain * f * f;
    size = mix(1.0, 0.8, k);
  }
  vec2 j = (hash2(vec2(c)) - 0.5) * 2.0 * uJitter;
  vec2 centre = uOffset + (vec2(c) + 0.5 + j) * uCell;
  vec2 p = centre + aCorner * uCell * uRadius * size;
  vec2 clip = p / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUv = aCorner;
  vColor = col * intensity;
}
`;

export const POINTS_FS = /* glsl */ `#version 300 es
precision highp float;
uniform float uSharp;
in vec2 vUv;
in vec3 vColor;
out vec4 o;
void main() {
  float d2 = dot(vUv, vUv);
  if (d2 > 1.0) discard;
  float edge = 1.0 - d2;
  float core = exp(-d2 * uSharp);
  float halo = exp(-d2 * 2.5) * 0.18;
  o = vec4(vColor * (core + halo) * edge, 1.0);
}
`;
