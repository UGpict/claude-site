export const DOWNSAMPLE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uTexel; // 1 / source size
in vec2 vUv;
out vec4 o;
void main() {
  vec2 d = uTexel;
  o = 0.25 * (texture(uSrc, vUv + vec2(-d.x, -d.y)) + texture(uSrc, vUv + vec2(d.x, -d.y))
            + texture(uSrc, vUv + vec2(-d.x, d.y)) + texture(uSrc, vUv + vec2(d.x, d.y)));
}
`;

export const BLUR_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uDir; // texel step along one axis
in vec2 vUv;
out vec4 o;
void main() {
  // 9-tap gaussian folded into 5 bilinear fetches
  vec4 c = texture(uSrc, vUv) * 0.2270270;
  c += (texture(uSrc, vUv + uDir * 1.3846154) + texture(uSrc, vUv - uDir * 1.3846154)) * 0.3162162;
  c += (texture(uSrc, vUv + uDir * 3.2307692) + texture(uSrc, vUv - uDir * 3.2307692)) * 0.0702703;
  o = c;
}
`;

export const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPoints, uBloom;
uniform vec2 uRes;      // device px
uniform float uTime;
uniform float uAspect;
uniform vec3 uDeep, uSurface;
uniform float uBloomGain, uWaterLight, uCaustics, uDither, uExposure;
uniform vec2 uParticles;
in vec2 vUv;
out vec4 o;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float caustic(vec2 p, float t) {
  vec2 q = p;
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    q += vec2(sin(q.y * 1.7 + t * 0.31), cos(q.x * 1.3 - t * 0.23)) * 0.55;
    v += pow(abs(sin(q.x + q.y)), 10.0);
  }
  return v / 3.0;
}

// drifting motes: one candidate per cell of a jittered grid
float motes(vec2 p, float density, float radius) {
  vec2 id = floor(p);
  float m = 0.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 cid = id + vec2(x, y);
    vec2 h = hash2(cid);
    if (h.x > density) continue;
    vec2 c = cid + 0.2 + 0.6 * hash2(cid + 7.1);
    float d = length(p - c);
    m += smoothstep(radius, 0.0, d) * (0.5 + 0.5 * h.y);
  }
  return m;
}

void main() {
  vec2 uv = vUv;
  float depth = 1.0 - uv.y; // 0 at the surface (top), 1 deep (bottom)
  vec3 sea = mix(uSurface, uDeep, smoothstep(0.0, 1.0, depth));

  vec3 pts = texture(uPoints, uv).rgb;
  vec3 bloom = texture(uBloom, uv).rgb;
  float lum = dot(bloom, vec3(0.3, 0.5, 0.2));

  vec2 wp = vec2(uv.x * uAspect, uv.y);
  float c = caustic(wp * 6.0, uTime) * uCaustics * (0.35 + 0.65 * uv.y);

  float t = uTime;
  float far = motes(wp * 38.0 + vec2(t * 0.15, t * 0.05), uParticles.x, 0.09);
  float near = motes(wp * 17.0 + vec2(t * 0.35, -t * 0.12) + vec2(sin(t * 0.2 + uv.y * 3.0) * 0.4, 0.0), uParticles.y, 0.12);
  vec3 moteTint = mix(vec3(0.35, 0.55, 0.75), bloom / max(lum, 1e-3), clamp(lum * 4.0, 0.0, 0.8));
  vec3 motesCol = moteTint * (far * 0.6 + near) * (0.025 + lum * 1.6);

  vec3 water = sea * (1.0 + c * 6.0) + bloom * uWaterLight + motesCol;
  vec3 light = pts + bloom * uBloomGain;
  // tone-map on the brightest channel so dense light keeps its hue instead of turning white
  float peak = max(max(light.r, light.g), light.b);
  vec3 mapped = light * ((1.0 - exp(-peak * uExposure)) / max(peak, 1e-4));
  vec3 col = water + mapped;

  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (uDither / 255.0);
  o = vec4(col, 1.0);
}
`;
