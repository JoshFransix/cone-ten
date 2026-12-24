import { Color, MeshPhysicalMaterial, Vector3 } from 'three';
import { EMBER, MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from './glsl';

export type PotUniforms = ReturnType<typeof makeUniforms>;

const makeUniforms = () => ({
  /** 1 while the clay is wet on the wheel, 0 once dry */
  uWet: { value: 1 },
  /** glazed from the rim down to this height, metres. Above the rim means bare. */
  /** the wire's line across the foot, and how much of its mark still shows */
  uCut: { value: new Vector3() },
  uSeam: { value: 0 },
  uGlazeLine: { value: 10 },
  /** 0 raw powder, 1 melted glass */
  uMelt: { value: 0 },
  uHeat: { value: 0 },
  /** how much of the crackle has opened up */
  uCrackle: { value: 0 },
  uSeed: { value: 0 },
  uWobble: { value: 0 },
  uTouchY: { value: 0 },
  uTouch: { value: 0 },
  uThin: { value: new Color(0.225, 0.078, 0.03) },
  uBody: { value: new Color(0.36, 0.355, 0.235) },
  uPool: { value: new Color(0.045, 0.115, 0.15) },
  uRaw: { value: new Color(0.6, 0.47, 0.38) },
  uCover: { value: 0 },
  uRun: { value: 1 },
  uCells: { value: 82 },
  uStain: { value: 0.72 },
  uSpeck: { value: 0.55 },
  uFur: { value: 0 },
  /** height of the rim, for the streaks to start from */
  uFurTop: { value: 0.1 },
});

const VERTEX_HEAD = /* glsl */ `
attribute vec3 pot;
uniform float uWobble;
varying vec3 vObj;
varying vec3 vPot;
varying vec3 vAlong;
varying vec3 vRound;
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform float uWet, uGlazeLine, uMelt, uHeat, uCrackle, uSeed, uTouchY, uTouch;
uniform float uSeam;
uniform vec3 uCut;
uniform float uCover, uRun, uCells, uStain, uSpeck, uFur, uFurTop;
uniform vec3 uThin, uBody, uPool, uRaw;
varying vec3 vObj;
varying vec3 vPot;
varying vec3 vAlong;
varying vec3 vRound;
${NOISE}
${EMBER}
${PANES}
${SUNBEAM}

// distance to the nearest crack between Voronoi cells
float cracks(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  float d1 = 9.0;
  float d2 = 9.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 q = g + hash33(cell + g) - f;
    float d = dot(q, q);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}

float potGlaze, potThick, potGrit, potWetness, potCrack;
vec2 potSlope;
`;

const SURFACE = /* glsl */ `
{
  float turn = atan(vObj.z, vObj.x);
  float v = vPot.x;
  float inside = vPot.z;
  vec3 seeded = vObj + uSeed * vec3(3.17, 1.71, 5.23);
  vec2 dir = normalize(vObj.xz + 1e-5);

  // fingers leave a rising spiral, uneven because hands are
  float pitch = 0.0088;
  float phase = v / pitch * 6.2832 + turn * (inside > 0.5 ? -1.0 : 1.0);
  float hand = noise3(vec3(v * 34.0, uSeed * 9.1, inside * 4.0));
  float depth = (0.03 + 0.17 * hand * hand) * smoothstep(0.0, 0.02, length(vObj.xz));
  float ridge = sin(phase + hand * 4.0);
  potSlope = vec2(cos(phase + hand * 4.0) * depth, 0.0);
  // fine lines dragged round by the turning
  float drag = noise3(vec3(v * 1500.0, dir * 1.6 + uSeed));
  float drag2 = noise3(vec3(v * 520.0, dir * 0.9 - uSeed));
  potSlope.x += (drag - 0.5) * 0.16 + (drag2 - 0.5) * 0.16;

  potGrit = noise3(seeded * 900.0);
  float cloud = fbm3(seeded * 26.0);

  // clay: dark and slick when wet, pale when dry, toasted once fired
  vec3 wet = mix(vec3(0.165, 0.098, 0.064), vec3(0.30, 0.19, 0.128), cloud * 0.75 + drag2 * 0.35);
  vec3 dry = mix(vec3(0.33, 0.22, 0.15), vec3(0.47, 0.34, 0.245), cloud);
  vec3 fired = mix(vec3(0.25, 0.115, 0.055), vec3(0.42, 0.235, 0.13), cloud);
  float speck = smoothstep(0.79, 0.86, noise3(seeded * 420.0));
  fired = mix(fired, vec3(0.05, 0.028, 0.02), speck * 0.75);
  vec3 bare = mix(mix(dry, fired, uMelt), wet, uWet);
  bare *= 1.0 - 0.10 * ridge * hand;

  // a film of slip that slides about on the wet surface
  float film = smoothstep(0.38, 0.62, fbm3(vec3(dir * 2.4, v * 26.0) + uSeed));
  float touch = uTouch * (1.0 - inside) * exp(-pow((vObj.y - uTouchY) / 0.011, 2.0));
  potWetness = uWet * clamp(0.45 + film * 0.5 + touch, 0.0, 1.0);
  bare *= 1.0 - touch * 0.25;
  potSlope.x += touch * (vObj.y - uTouchY) * 28.0;

  // behind the wire the foot has come away: a dark gap with a torn lip above it
  if (uSeam > 0.001) {
    float gone = uSeam * smoothstep(0.003, -0.003, dot(vObj.xz, uCut.xy) - uCut.z) * (1.0 - inside);
    float torn = vObj.y + (noise3(vec3(dir * 38.0, 3.0)) - 0.5) * 0.0020;
    bare = mix(bare, vec3(0.012, 0.007, 0.005), gone * smoothstep(0.0052, 0.0036, torn));
    bare *= 1.0 + 0.8 * gone * smoothstep(0.0016, 0.0, abs(torn - 0.0062));
    potWetness *= 1.0 - gone * smoothstep(0.0060, 0.0036, torn);
  }

  // glaze: raw it stops at the dip line, melted it creeps and runs below it
  vec2 round2 = dir * 2.6 + uSeed * 3.0;
  float run = noise3(vec3(round2 * 1.7, 2.0));
  run = pow(run, 3.0) * 0.062 + noise3(vec3(round2 * 4.1, 7.0)) * 0.006;
  run *= uRun;
  float lip = uGlazeLine + (noise3(vec3(round2, 1.0)) - 0.5) * 0.006;
  // however far it runs, some of the foot stays bare
  float edge = max(lip - run * uMelt, max(0.005 + 0.004 * run, lip * (0.5 + 1.6 * run)));
  float over = vObj.y - edge;
  potGlaze = max(smoothstep(0.0, 0.0012, over), inside * step(uGlazeLine, 5.0));
  float bead = exp(-pow((over - 0.0035) / 0.0032, 2.0)) * (1.0 - inside);

  float thick = 0.47 + (cloud - 0.5) * 0.42;
  thick += clamp(vPot.y, -0.9, 0.7) * 0.75;
  thick -= ridge * (0.10 + hand * 0.16);
  thick += bead * 0.42 * (0.4 + run * 14.0);
  thick += smoothstep(0.03, 0.0, over) * (1.0 - inside) * 0.16;
  thick += inside * 0.12;
  thick -= smoothstep(0.55, 0.95, noise3(vec3(dir * 7.0, vObj.y * 9.0) + uSeed)) * 0.16;
  potThick = clamp(thick + uCover, 0.0, 1.0);

  vec3 glass = mix(uThin, uBody, smoothstep(0.10, 0.42, potThick));
  glass = mix(glass, uPool, smoothstep(0.56, 0.98, potThick));
  glass *= 0.86 + 0.28 * noise3(seeded * 150.0);
  // iron comes back out of a black glaze in fine streaks that follow the run
  float comb = noise3(vec3(dir * 52.0, vObj.y * 9.0 + uSeed * 7.0)) * 0.65 + noise3(vec3(dir * 120.0, vObj.y * 16.0)) * 0.35;
  float below = smoothstep(0.0, 0.02 + 0.04 * hand, uFurTop - vObj.y);
  glass = mix(glass, uThin * 1.15, uFur * smoothstep(0.40, 0.72, comb) * (1.0 - below) * (1.0 - 0.6 * inside) * 0.85);
  glass = mix(glass, uThin * 0.6, speck * uSpeck * (1.0 - potThick));

  potCrack = 0.0;
  if (uCrackle * uCells > 0.001 && potGlaze > 0.0) {
    vec3 warped = seeded * uCells + (cloud - 0.5) * 1.6;
    float width = max(fwidth(vObj.x) + fwidth(vObj.y) + fwidth(vObj.z), 1e-5) * uCells;
    float line = 1.0 - smoothstep(0.018, 0.05 + width * 0.8, cracks(warped));
    float opened = smoothstep(0.0, 0.25, uCrackle * 1.25 - noise3(seeded * 14.0));
    potCrack = line * opened * smoothstep(0.12, 0.35, potThick) / (1.0 + width * 5.0);
    glass = mix(glass, vec3(0.06, 0.035, 0.022), potCrack * uStain);
  }
  vec3 powder = uRaw * (0.86 + 0.2 * cloud) * (1.0 - 0.06 * ridge);
  vec3 coat = mix(powder, glass, uMelt);
  diffuseColor.rgb = mix(bare, coat, potGlaze);

  // melted glaze fills the finger marks and leaves its own soft edge
  potSlope.x *= mix(1.0, mix(0.55, 0.22, uMelt), potGlaze);
  potSlope.x += bead * uMelt * (over - 0.0035) * -60.0 * potGlaze;
  potSlope += (vec2(noise3(seeded * 48.0), noise3(seeded * 48.0 + 9.0)) - 0.5) * 0.10 * uMelt * potGlaze;
}
`;

/** Wet clay, dry clay, raw glaze and fired glaze, all in one material so a pot can pass through them. */
export function makePotMaterial(): MeshPhysicalMaterial & { uniforms: PotUniforms } {
  const uniforms = makeUniforms();
  const material = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    ior: 1.5,
  }) as MeshPhysicalMaterial & { uniforms: PotUniforms };
  material.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        vec2 ring = length(position.xz) > 1e-6 ? normalize(position.xz) : vec2(1.0, 0.0);
        float lean = dot(objectNormal.xz, ring);
        vAlong = normalMatrix * vec3(-objectNormal.y * ring.x, lean, -objectNormal.y * ring.y);
        vRound = normalMatrix * vec3(-ring.y, 0.0, ring.x);`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vObj = position;
        vPot = pot;
        transformed.x += uWobble * pow(position.y / 0.15, 2.0);`);
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', SURFACE)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        float roughnessFactor = mix(0.92, 0.42, uWet);
        roughnessFactor = mix(roughnessFactor, mix(0.95, 0.30, uMelt), potGlaze);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 along = normalize(vAlong);
        vec3 round3 = normalize(vRound);
        vec3 coatNormal = normalize(normal - (along * potSlope.x + round3 * potSlope.y) * 0.55);
        normal = normalize(normal - along * (potSlope.x + (potGrit - 0.5) * 0.12 * (1.0 - potGlaze * uMelt)) - round3 * potSlope.y);`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = coatNormal;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        if (uHeat > 0.001) {
          float uneven = 0.86 + 0.22 * fbm3(vObj * 22.0) - 0.10 * potGlaze * (1.0 - potThick);
          float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
          totalEmissiveRadiance += ember(uHeat * uneven * 0.9) * mix(0.62, 1.0, facing);
          diffuseColor.rgb *= 1.0 - smoothstep(0.1, 0.6, uHeat) * 0.8;
        }`)
      .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS)
      .replace('#include <lights_physical_fragment>', /* glsl */ `#include <lights_physical_fragment>
        float shine = mix(potWetness, uMelt * smoothstep(0.02, 0.3, potThick), potGlaze);
        material.clearcoat = shine * (1.0 - potCrack * 0.5);
        material.clearcoatRoughness = mix(mix(0.34, 0.16, potWetness), 0.055 + 0.1 * potGrit * (1.0 - potThick), potGlaze);`);
  };
  material.customProgramCacheKey = () => 'pot';
  return material;
}
