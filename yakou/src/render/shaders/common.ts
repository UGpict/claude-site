/** GLSL shared by passes. Age is in generations. */
export const AGE_GLSL = /* glsl */ `
uniform vec3 uNewborn, uYoung, uMature, uElder;
uniform vec4 uAgeKnots0; // newborn end, young start, young end, mature start
uniform vec2 uAgeKnots1; // mature end, elder start

vec3 ageColor(float a) {
  vec3 c = mix(uNewborn, uYoung, smoothstep(uAgeKnots0.x, uAgeKnots0.y, a));
  c = mix(c, uMature, smoothstep(uAgeKnots0.z, uAgeKnots0.w, a));
  c = mix(c, uElder, smoothstep(uAgeKnots1.x, uAgeKnots1.y, a));
  return c;
}

// age is packed into 8 bits: 0..127 exact, 128..300 squeezed into 128..254, 255 = beyond
float decodeAge(float g) {
  return g < 127.5 ? g : (g > 254.5 ? 400.0 : 128.0 + (g - 128.0) * 172.0 / 126.0);
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
`;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
