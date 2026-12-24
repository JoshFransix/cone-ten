import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { LatheGeometry, MeshPhysicalMaterial, Vector2, type Mesh } from 'three';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';
import { live } from '../live';
import { cutLine } from '../wire';

const FOOT = 0.06;

/** The thin skin of clay the wire leaves on the wheel, combed into shells by the pull. It turns with the wheel. */
export function Skin() {
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => {
    const outline = [[FOOT + 0.0035, 0], [FOOT + 0.0028, 0.0016], [FOOT, 0.0026], [FOOT * 0.8, 0.0024], [0.0001, 0.0024]];
    return new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 72);
  }, []);
  const uniforms = useMemo(() => ({ uCut: { value: cutLine(0) }, uWide: { value: 1 } }), []);
  const material = useMemo(() => {
    const m = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.46, clearcoat: 0.55, clearcoatRoughness: 0.25 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `uniform float uWide;\nvarying vec3 vObj;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvObj = vec3(position.x * uWide, position.y, position.z * uWide);',
      );
      shader.fragmentShader = `uniform vec3 uCut;\nvarying vec3 vObj;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', /* glsl */ `
          float across = dot(vObj.xz, uCut.xy);
          float along = dot(vObj.xz, vec2(-uCut.y, uCut.x));
          if (across > uCut.z) discard;
          // the wire bows as it is pulled, so its marks are shells and not lines
          float shell = across - 3.4 * along * along + (noise3(vObj * 60.0) - 0.5) * 0.004;
          float ridge = sin(shell * 1250.0);
          float cloud = fbm3(vObj * 40.0);
          diffuseColor.rgb = mix(vec3(0.20, 0.118, 0.076), vec3(0.36, 0.235, 0.16), cloud * 0.6 + ridge * 0.17 + 0.2);`)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          vec3 pull = normalize((viewMatrix * vec4(uCut.x, 0.0, uCut.y, 0.0)).xyz);
          normal = normalize(normal - pull * cos(shell * 1250.0) * 0.17);`)
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS);
    };
    m.customProgramCacheKey = () => 'skin';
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
    if (!mesh.current) return;
    mesh.current.visible = live.wire > 0;
    const wide = live.clay.rings[0] / FOOT;
    mesh.current.scale.set(wide, 1, wide);
    uniforms.uWide.value = wide;
    cutLine(live.spin, uniforms.uCut.value);
  });
  return <mesh ref={mesh} geometry={geometry} material={material} position={[0, 0.0002, 0]} receiveShadow visible={false} />;
}
