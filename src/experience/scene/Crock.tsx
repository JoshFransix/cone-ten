import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { MeshPhysicalMaterial } from 'three';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';
import { CROCK } from '../layout';
import { live } from '../live';
import { getSession } from '../session';
import { track } from '../camera/timeline';

/** A crock of raw glaze. The surface parts around the pot and rocks after it. */
export function Crock() {
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uSplash: { value: 0 }, uPot: { value: 0 } }), []);
  const material = useMemo(() => {
    const m = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.12 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `varying vec2 vDisc;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDisc = position.xy;',
      );
      shader.fragmentShader = `varying vec2 vDisc;\nuniform float uTime, uSplash, uPot;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', /* glsl */ `
          float r = length(vDisc);
          vec2 dir = vDisc / max(r, 1e-4);
          float swirl = fbm3(vec3(vDisc * 13.0 + vec2(sin(r * 42.0), cos(r * 36.0)) * 0.35, 1.0));
          vec3 cream = mix(vec3(0.25, 0.18, 0.135), vec3(0.38, 0.29, 0.23), smoothstep(0.3, 0.7, swirl));
          float rim = smoothstep(${(CROCK.radius - 0.012).toFixed(3)}, ${CROCK.radius.toFixed(3)}, r);
          cream *= 1.0 - 0.45 * rim;
          float hug = uPot > 0.001 ? exp(-abs(r - uPot) / 0.008) : 0.0;
          cream *= 1.0 - 0.35 * hug;
          diffuseColor.rgb = cream;`)
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          float wave = cos(r * 260.0 - uTime * 15.0) * uSplash * exp(-abs(r - uPot) * 14.0) * 0.32;
          wave += (noise3(vec3(vDisc * 34.0, uTime * 0.25)) - 0.5) * 0.05;
          wave += hug * 0.30 * sign(uPot - r);
          normal = normalize(normal + normalize((viewMatrix * vec4(dir.x, 0.0, -dir.y, 0.0)).xyz) * wave);`)
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
    };
    return m;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uSplash.value = live.splash;
    const { stage } = getSession();
    let ring = 0;
    if (stage === 'dip' || stage === 'fire') {
      const { x, y } = track.pot.value.position;
      const under = CROCK.level - (y - live.dip);
      if (under > 0 && Math.abs(x - CROCK.x) < 0.02) ring = live.clay.radiusAt(1 - under / live.clay.height);
    }
    uniforms.uPot.value = ring;
  });
  return (
    <mesh position={[CROCK.x, CROCK.level, CROCK.z]} rotation-x={-Math.PI / 2} material={material} receiveShadow>
      <circleGeometry args={[CROCK.radius + 0.002, 72]} />
    </mesh>
  );
}
