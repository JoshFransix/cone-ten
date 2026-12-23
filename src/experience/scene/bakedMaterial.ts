import { ShaderMaterial } from 'three';
import { RANGE, type Baked } from '../assets';
import { EMBER, NOISE } from '../clay/glsl';
import { KILN } from '../layout';

/**
 * Everything that stands still is painted with light baked in Blender. One map
 * holds the room at dusk, the other holds the same room lit only by the open
 * kiln, in white, so the fire can fade in at whatever colour it has reached.
 */
export function makeBakedMaterial(maps: Baked, door = false) {
  return new ShaderMaterial({
    uniforms: {
      uDusk: { value: maps.dusk },
      uFire: { value: maps.fire },
      uRoom: { value: 1 },
      uGlow: { value: 0 },
      uHeat: { value: 0 },
    },
    defines: door ? { DOOR: '' } : {},
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        #ifdef DOOR
          vWorld = position;
        #else
          vWorld = world.xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDusk, uFire;
      uniform float uRoom, uGlow, uHeat;
      varying vec2 vUv;
      varying vec3 vWorld;
      ${NOISE}
      ${EMBER}
      void main() {
        vec3 colour = texture2D(uDusk, vUv).rgb * ${RANGE.dusk.toFixed(3)} * uRoom;
        vec3 glow = ember(uHeat);
        colour += texture2D(uFire, vUv).rgb * ${RANGE.fire.toFixed(3)} * glow * uGlow;
        #ifdef DOOR
          // light catching the inside of the peephole and the ring around it
          float d = length(vWorld.xy - vec2(${(KILN.x - 0.8).toFixed(3)}, ${KILN.peepY.toFixed(3)}));
          float deep = 1.0 - smoothstep(0.0, 0.066, vWorld.z);
          float inHole = 1.0 - smoothstep(0.0300, 0.0308, d);
          colour += glow * (inHole * (0.10 + 0.5 * deep) + exp(-max(d - 0.03, 0.0) * 55.0) * 0.035);
          // the inner face looks straight at the fire
          float back = 1.0 - smoothstep(0.0, 0.004, vWorld.z);
          float worn = fbm3(vWorld * vec3(26.0, 26.0, 1.0));
          vec2 slab = abs(fract(vWorld.xy * vec2(3.4, 5.2) + vec2(0.5 * mod(floor(vWorld.y * 5.2), 2.0), 0.0)) - 0.5);
          float seam = smoothstep(0.5, 0.478, max(slab.x, slab.y));
          colour = mix(colour, vec3(0.03, 0.02, 0.015) * uRoom + ember(uHeat * (0.36 + 0.34 * worn) * mix(0.75, 1.0, seam)), back);
        #endif
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
}
