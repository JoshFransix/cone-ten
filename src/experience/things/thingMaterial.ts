import { Color, MeshPhysicalMaterial, type Texture } from 'three';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';

type Look = { dark: number[]; light: number[]; fleck: number[]; flecks: number; grain: number; rough: number; rings: number };

/** The same colours the Blender materials use, so loose things match the baked ones. */
const LOOKS: Record<string, Look> = {
  clay: { dark: [0.26, 0.155, 0.1], light: [0.38, 0.245, 0.165], fleck: [0.3, 0.19, 0.13], flecks: 0, grain: 18, rough: 0.92, rings: 0.12 },
  cream: { dark: [0.42, 0.36, 0.28], light: [0.6, 0.53, 0.43], fleck: [0.3, 0.2, 0.12], flecks: 0.35, grain: 10, rough: 0.5, rings: 0.05 },
  stoneware: { dark: [0.2, 0.13, 0.085], light: [0.33, 0.225, 0.15], fleck: [0.075, 0.045, 0.03], flecks: 0.8, grain: 30, rough: 0.55, rings: 0.09 },
  oak: { dark: [0.115, 0.058, 0.028], light: [0.33, 0.19, 0.1], fleck: [0.5, 0.41, 0.33], flecks: 0.15, grain: 26, rough: 0.72, rings: 0 },
  sponge: { dark: [0.42, 0.25, 0.1], light: [0.66, 0.44, 0.2], fleck: [0.16, 0.08, 0.03], flecks: 1, grain: 70, rough: 1, rings: 0 },
};

export function makeThingMaterial(look: string, kind: string, seed: number, env: Texture) {
  const l = LOOKS[look] ?? LOOKS.clay;
  const material = new MeshPhysicalMaterial({
    envMap: env,
    roughness: l.rough,
    clearcoat: look === 'stoneware' || kind === 'cup' ? 0.35 : 0,
    clearcoatRoughness: 0.3,
  });
  const uniforms = {
    uDark: { value: new Color(...(l.dark as [number, number, number])) },
    uLight: { value: new Color(...(l.light as [number, number, number])) },
    uFleck: { value: new Color(...(l.fleck as [number, number, number])) },
    uFlecks: { value: l.flecks },
    uGrain: { value: l.grain },
    uRings: { value: l.rings },
    uSeed: { value: seed },
    uWood: { value: look === 'oak' ? 1 : 0 },
    uWater: { value: kind === 'water bowl' ? 0.055 : -1 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vObj;\nvarying vec3 vUpward;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvObj = position;\nvUpward = normalMatrix * vec3(0.0, 1.0, 0.0);',
    );
    shader.fragmentShader = `varying vec3 vObj;\nvarying vec3 vUpward;
uniform vec3 uDark, uLight, uFleck;
uniform float uFlecks, uGrain, uRings, uSeed, uWood, uWater;
float thingWater;
${NOISE}
${PANES}
${SUNBEAM}
${shader.fragmentShader}`
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 q = vObj + uSeed * vec3(3.1, 1.7, 5.3);
        vec3 stretched = uWood > 0.5 ? q * vec3(0.12, 1.0, 1.0) * 3.0 : q;
        float cloud = fbm3(stretched * uGrain);
        vec3 tone = mix(uDark, uLight, smoothstep(0.25, 0.75, cloud));
        tone = mix(tone, uFleck, uFlecks * smoothstep(0.70, 0.80, noise3(q * (uWood > 0.5 ? 40.0 : 330.0))) * 0.8);
        // dust and handling: paler where it is dry and high, darker near the foot
        tone *= 0.88 + 0.2 * smoothstep(0.0, 0.08, vObj.y);
        thingWater = uWater > 0.0 ? 1.0 - smoothstep(0.0007, 0.0012, abs(vObj.y - uWater)) : 0.0;
        thingWater *= step(length(vObj.xz), 0.0715);
        diffuseColor.rgb = mix(tone, vec3(0.05, 0.04, 0.032), thingWater);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * (0.86 + 0.28 * cloud), 0.04, thingWater);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        float ring = sin(vObj.y * 760.0 + 5.0 * noise3(vec3(vObj.y * 30.0, uSeed, 0.0))) * uRings;
        ring += (noise3(vec3(vObj.y * 1300.0, normalize(vObj.xz + 1e-5))) - 0.5) * uRings * 1.3;
        normal = normalize(normal + normalize(vUpward) * ring * (1.0 - thingWater) * (1.0 - abs(dot(normal, normalize(vUpward)))));`)
      .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS);
  };
  material.customProgramCacheKey = () => 'thing';
  return material;
}
