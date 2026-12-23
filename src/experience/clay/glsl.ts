/** Noise used by every procedural surface in the studio. */
export const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  return noise3(p) * 0.5 + noise3(p * 2.03 + 7.1) * 0.27 + noise3(p * 4.1 + 3.7) * 0.15 + noise3(p * 8.3 + 1.3) * 0.08;
}
`;

/** Colour of something glowing at `heat`, 0 cold to 1 white hot. The pot and the kiln share it. */
export const EMBER = /* glsl */ `
vec3 ember(float heat) {
  float h = clamp(heat, 0.0, 1.0);
  vec3 red = vec3(1.0, 0.045, 0.006);
  vec3 orange = vec3(1.0, 0.20, 0.022);
  vec3 straw = vec3(1.0, 0.50, 0.13);
  vec3 c = mix(red, orange, smoothstep(0.25, 0.6, h));
  c = mix(c, straw, smoothstep(0.6, 1.0, h));
  return c * (pow(h, 3.0) * 2.6 + smoothstep(0.04, 0.3, h) * 0.12);
}
`;
