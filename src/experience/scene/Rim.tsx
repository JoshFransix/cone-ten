import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial, TorusGeometry } from 'three';
import { MASKED_LIGHTS, MASKED_LIGHTS_SETUP, NOISE, PANES, SUNBEAM } from '../clay/glsl';

type Props = { radius: number; height: number; tube: number; colour: number; metal: number; x?: number; z?: number };

/** The rolled edge of a round pan or pot. Edges are too thin to hold baked light, so they are lit here. */
export function Rim({ radius, height, tube, colour, metal, x = 0, z = 0 }: Props) {
  const geometry = useMemo(() => new TorusGeometry(radius, tube, 12, 128).rotateX(Math.PI / 2), [radius, tube]);
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ color: colour, metalness: metal, roughness: 0.5 });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec3 vObj;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      shader.fragmentShader = `varying vec3 vObj;\n${NOISE}\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', 'float worn = noise3(vObj * 46.0) * 0.6 + noise3(vObj * 210.0) * 0.4;\ndiffuseColor.rgb *= 0.55 + 0.9 * worn;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.34 + 0.4 * worn;')
        .replace('#include <lights_fragment_begin>', MASKED_LIGHTS_SETUP + MASKED_LIGHTS);
    };
    m.customProgramCacheKey = () => 'rim';
    return m;
  }, [colour, metal]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} position={[x, height, z]} receiveShadow />;
}
