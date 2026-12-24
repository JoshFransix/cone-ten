import { ShaderChunk } from 'three';
import { SUN, WINDOW } from '../layout';

const W = WINDOW.x1 - WINDOW.x0;
const H = WINDOW.y1 - WINDOW.y0;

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

export const PANES = /* glsl */ `
// 1 where light gets through the glass, 0 behind the bars
float panes(vec2 p, float soft) {
  vec2 q = (p - vec2(${WINDOW.x0.toFixed(3)}, ${WINDOW.y0.toFixed(3)})) / vec2(${W.toFixed(3)}, ${H.toFixed(3)});
  vec2 edge = smoothstep(vec2(0.0), vec2(soft), q) * smoothstep(vec2(0.0), vec2(soft), 1.0 - q);
  vec2 bar = abs(fract(q * vec2(3.0, 4.0) + 0.5) - 0.5) / vec2(3.0, 4.0);
  vec2 open = smoothstep(vec2(0.006), vec2(0.012 + soft), bar);
  float frame = step(0.02, min(q.x, 1.0 - q.x));
  return edge.x * edge.y * mix(1.0, open.x * open.y, 1.0 - soft * 2.0) * max(frame, soft);
}
`;

/** Follows a ray of sun back to the window and says how much of it got through. */
export const SUNBEAM = /* glsl */ `
float sunbeam(vec3 p) {
  float reach = p.z - (${WINDOW.z.toFixed(3)});
  vec3 source = p - vec3(${SUN.join(', ')}) * (reach / ${SUN[2].toFixed(4)});
  return reach > 0.0 ? panes(source.xy, 0.03 + reach * 0.018) : 0.0;
}
`;

/**
 * Light 0 is the sun, which only lands where the window lets it. Light 1 is the
 * brightness of the window itself, used on the shelf wall.
 */
export const MASKED_LIGHTS = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
    directLight.color *= UNROLLED_LOOP_INDEX == 0 ? sunHere : shelfHere;`,
);

export const MASKED_LIGHTS_SETUP = /* glsl */ `
  vec3 worldHere = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  float sunHere = sunbeam(worldHere);
  float shelfHere = smoothstep(1.05, 1.4, worldHere.x);
`;
