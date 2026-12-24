import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, MeshPhysicalMaterial, type Mesh } from 'three';
import { GLAZES, type GlazeId } from '../clay/glazes';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';
import { CROCK } from '../layout';
import { live } from '../live';
import { smoothstep } from '../math';
import { getSession } from '../session';
import { track } from '../camera/timeline';
import { Rim } from './Rim';

/** A crock of raw glaze. The surface parts around the pot and rocks after it. */
export function Crock() {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSplash: { value: 0 },
      uPot: { value: 0 },
      uShade: { value: new Color(...GLAZES.ash.wet[0]) },
      uLight: { value: new Color(...GLAZES.ash.wet[1]) },
      uNextShade: { value: new Color() },
      uNextLight: { value: new Color() },
      uTurn: { value: 0 },
    }),
    [],
  );
  const shown = useRef<GlazeId>('ash');
  const surface = useRef<Mesh>(null);
  const stirred = useRef(0);
  const coming = useRef<GlazeId | null>(null);
  const material = useMemo(() => {
    const m = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.12 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `varying vec2 vDisc;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDisc = position.xy;',
      );
      shader.fragmentShader = `varying vec2 vDisc;\nuniform float uTime, uSplash, uPot, uTurn;\nuniform vec3 uShade, uLight, uNextShade, uNextLight;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', /* glsl */ `
          float r = length(vDisc);
          vec2 dir = vDisc / max(r, 1e-4);
          float swirl = fbm3(vec3(vDisc * 13.0 + vec2(sin(r * 42.0), cos(r * 36.0)) * 0.35, 1.0));
          float pale = smoothstep(0.3, 0.7, swirl);
          // a change of glaze wells up in the middle and is stirred outwards
          float stir = fbm3(vec3(vDisc * 9.0 + vec2(-dir.y, dir.x) * (1.0 - uTurn) * 0.7, 4.0 + uTurn));
          float turned = smoothstep(0.0, 0.10, uTurn * 1.45 - r / ${CROCK.radius.toFixed(3)} - (stir - 0.5) * 0.7 * (1.0 - uTurn));
          vec3 cream = mix(mix(uShade, uLight, pale), mix(uNextShade, uNextLight, pale), uTurn > 0.0 ? turned : 0.0);
          float rim = smoothstep(${(CROCK.radius - 0.012).toFixed(3)}, ${CROCK.radius.toFixed(3)}, r);
          cream *= 1.0 - 0.45 * rim;
          float hug = uPot > 0.001 ? exp(-abs(r - uPot) / 0.008) : 0.0;
          cream *= 1.0 - 0.35 * hug;
          diffuseColor.rgb = cream * 1.3;`)
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          float wave = cos(r * 260.0 - uTime * 15.0) * uSplash * exp(-abs(r - uPot) * 14.0) * 0.32;
          wave += (noise3(vec3(vDisc * 34.0, uTime * 0.25)) - 0.5) * 0.05;
          wave += hug * 0.30 * sign(uPot - r);
          normal = normalize(normal + normalize((viewMatrix * vec4(dir.x, 0.0, -dir.y, 0.0)).xyz) * wave);`)
        .replace('#include <aomap_fragment>', /* glsl */ `
          // the wall of the bucket hides most of the window from the glaze
          reflectedLight.indirectSpecular *= 0.035;
          clearcoatSpecularIndirect *= 0.05;`)
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
    };
    return m;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame((state, delta) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uSplash.value = live.splash;
    const { stage, glaze } = getSession();
    if (coming.current === null && glaze !== shown.current) {
      coming.current = glaze;
      uniforms.uNextShade.value.setRGB(...GLAZES[glaze].wet[0]);
      uniforms.uNextLight.value.setRGB(...GLAZES[glaze].wet[1]);
      live.splash = Math.max(live.splash, 0.7);
      stirred.current = 0;
    }
    if (coming.current) {
      stirred.current = Math.min(1, stirred.current + Math.min(delta, 1 / 20) / 1.5);
      uniforms.uTurn.value = smoothstep(0, 1, stirred.current);
      if (stirred.current === 1) {
        shown.current = coming.current;
        coming.current = null;
        uniforms.uShade.value.copy(uniforms.uNextShade.value);
        uniforms.uLight.value.copy(uniforms.uNextLight.value);
        uniforms.uTurn.value = 0;
      }
    }
    let ring = 0;
    if (stage === 'dip' || stage === 'fire') {
      const { x, y } = track.pot.value.position;
      const under = CROCK.level + live.rise - (y - live.dip);
      if (under > 0 && Math.abs(x - CROCK.x) < 0.02) ring = live.clay.radiusAt(1 - under / live.clay.height);
    }
    uniforms.uPot.value = ring;
    if (surface.current) surface.current.position.y = CROCK.level + live.rise;
  });
  return (
    <>
      <Rim radius={0.1785} height={CROCK.rim} tube={0.0112} colour={0x3a2a22} metal={0} x={CROCK.x} z={CROCK.z} />
      <mesh ref={surface} position={[CROCK.x, CROCK.level, CROCK.z]} rotation-x={-Math.PI / 2} material={material} receiveShadow>
        <circleGeometry args={[CROCK.radius + 0.002, 72]} />
      </mesh>
    </>
  );
}
