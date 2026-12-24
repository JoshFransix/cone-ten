import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { LatheGeometry, MeshStandardMaterial, TorusGeometry, Vector2, type Group } from 'three';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';
import { WHEEL } from '../layout';
import { live } from '../live';

/** The rolled edge of the splash pan. It is too thin to hold baked light, so it is lit here. */
function PanEdge() {
  const geometry = useMemo(() => new TorusGeometry(0.2835, 0.0082, 10, 128).rotateX(Math.PI / 2), []);
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ color: 0x4d3729, metalness: 0.35, roughness: 0.5 });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec3 vObj;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      shader.fragmentShader = `varying vec3 vObj;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', 'float worn = noise3(vObj * 46.0) * 0.6 + noise3(vObj * 210.0) * 0.4;\ndiffuseColor.rgb *= 0.55 + 0.9 * worn;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.34 + 0.4 * worn;')
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS);
    };
    m.customProgramCacheKey = () => 'pan edge';
    return m;
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} position={[0, 0.7308, 0]} receiveShadow />;
}

/** The turning head, with the slip that has been spread over it. */
export function Wheel() {
  const group = useRef<Group>(null);
  const geometry = useMemo(() => {
    const r = WHEEL.radius;
    const outline = [[0.02, -0.05], [0.05, -0.022], [r - 0.004, -0.018], [r, -0.015], [r, -0.003], [r - 0.003, 0], [0.0001, 0]];
    return new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 96);
  }, []);
  const uniforms = useMemo(() => ({ uFoot: { value: 0.06 }, uBare: { value: 0 } }), []);
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.4 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `varying vec3 vObj;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvObj = position;',
      );
      shader.fragmentShader = `varying vec3 vObj;\nuniform float uFoot, uBare;\nfloat wheelSlip;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', /* glsl */ `
          float r = length(vObj.xz);
          float turn = atan(vObj.z, vObj.x);
          vec2 dir = vObj.xz / max(r, 1e-4);
          float streak = noise3(vec3(r * 210.0, dir * 1.3)) * 0.6 + noise3(vec3(r * 700.0, dir * 2.6 + 4.0)) * 0.4;
          float smear = noise3(vec3(dir * 1.8, r * 24.0 + turn * 0.9));
          wheelSlip = smoothstep(0.50, 0.62, streak * 0.55 + smear * 0.55 + smoothstep(0.05, 0.0, r - uFoot) * 0.35);
          vec3 steel = vec3(0.20, 0.19, 0.185) * (0.8 + 0.3 * noise3(vec3(r * 900.0, 0.0, 0.0)));
          vec3 slip = vec3(0.10, 0.056, 0.035) * (0.6 + 0.8 * streak);
          diffuseColor.rgb = mix(steel, slip, wheelSlip);
          diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(r - uFoot)) * (1.0 - uBare);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.42, 0.52 + 0.25 * noise3(vObj * 300.0), wheelSlip);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(0.85, 0.0, wheelSlip);')
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          vec3 outward = normalize((viewMatrix * vec4(normalize(vObj.xz + 1e-5), 0.0, 0.0).xzyw).xyz);
          normal = normalize(normal + outward * (noise3(vec3(r * 1100.0, dir)) - 0.5) * 0.10);`);
    };
    return m;
  }, [uniforms]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    if (group.current) group.current.rotation.y = -live.spin;
    uniforms.uFoot.value = live.clay.rings[0];
    uniforms.uBare.value = live.cut;
  });
  return (
    <>
      <group ref={group} position={[0, WHEEL.top, 0]}>
        <mesh geometry={geometry} material={material} receiveShadow castShadow />
      </group>
      <PanEdge />
    </>
  );
}
