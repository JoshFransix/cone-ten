import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { PMREMGenerator, type DirectionalLight, type PointLight } from 'three';
import type { StudioAssets } from '../assets';
import { track, MARK } from '../camera/timeline';
import { emberColour } from '../ember';
import { KILN, SHELF, SUN, WHEEL, WINDOW } from '../layout';
import { live } from '../live';
import { getSession } from '../session';

/**
 * One light with a shadow. At the wheel it is the sun, at the shelf it is the
 * window. Everything else comes from two small panoramas rendered in the baked room.
 */
export function Light({ assets, shadow }: { assets: StudioAssets; shadow: number }) {
  const key = useRef<DirectionalLight>(null);
  const fire = useRef<PointLight>(null);
  const { gl, scene } = useThree();
  const env = useMemo(() => {
    const generator = new PMREMGenerator(gl);
    const wheel = generator.fromEquirectangular(assets.envWheel);
    const shelf = generator.fromEquirectangular(assets.envShelf);
    generator.dispose();
    return { wheel, shelf };
  }, [assets, gl]);
  useEffect(
    () => () => {
      env.wheel.dispose();
      env.shelf.dispose();
    },
    [env],
  );

  useFrame(() => {
    const light = key.current;
    if (!light) return;
    const { stage } = getSession();
    const atShelf = stage === 'shelf' || (stage === 'throw' && track.sequence.position > MARK.shelf + 1.2 && track.sequence.position < MARK.shelf + 1.6);
    scene.environment = atShelf ? env.shelf.texture : env.wheel.texture;
    scene.environmentIntensity = live.room;
    if (atShelf) {
      const z = SHELF.z0 + 2 * SHELF.step;
      light.target.position.set(SHELF.x, 1.4, z);
      light.position.set((WINDOW.x0 + WINDOW.x1) / 2, 1.85, WINDOW.z);
      light.color.setRGB(1, 0.8, 0.66);
      light.intensity = 1.5 * live.room;
    } else {
      const p = track.pot.value.position;
      const x = stage === 'door' || stage === 'loading' ? 0 : p.x;
      const z = stage === 'door' || stage === 'loading' ? 0 : p.z;
      light.target.position.set(x, WHEEL.top + 0.05, z);
      light.position.set(x - SUN[0] * 2, WHEEL.top + 0.05 - SUN[1] * 2, z - SUN[2] * 2);
      light.color.setRGB(1, 0.5, 0.2);
      // the sun only reaches the wheel, the glaze stands in the shade beside it
      const inSun = Math.max(0, 1 - Math.max(0, Math.abs(x) - 0.22) / 0.3) * Math.max(0, 1 - Math.max(0, -z - 0.3) / 0.4);
      light.intensity = 7 * live.room * (0.05 + 0.95 * inSun);
    }
    light.target.updateMatrixWorld();
    if (fire.current) {
      const open = Math.min(1, live.door / 70);
      emberColour(live.heat, fire.current.color);
      fire.current.intensity = open * (stage === 'shelf' ? 0 : 0.5);
    }
  });

  return (
    <>
      <directionalLight
        ref={key}
        castShadow
        shadow-mapSize={[shadow, shadow]}
        shadow-camera-left={-0.75}
        shadow-camera-right={0.75}
        shadow-camera-top={0.6}
        shadow-camera-bottom={-0.6}
        shadow-camera-near={0.5}
        shadow-camera-far={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.004}
        shadow-radius={5}
      />
      <pointLight ref={fire} position={[KILN.x, 0.7, KILN.front + 0.1]} distance={3} decay={2} />
      {/* clear sheets that only catch the shadows of things that move */}
      <mesh position={[0, WHEEL.pan + 0.0006, 0]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1}>
        <circleGeometry args={[0.264, 48]} />
        <shadowMaterial transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh position={[0.1, WHEEL.deck + 0.0012, 0]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1}>
        <planeGeometry args={[1.08, 0.83]} />
        <shadowMaterial transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {SHELF.boards.map((y) => (
        <mesh key={y} position={[1.86, y + 0.0014, 0.2]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1}>
          <planeGeometry args={[0.28, 1.5]} />
          <shadowMaterial transparent opacity={0.42} depthWrite={false} />
        </mesh>
      ))}
      <mesh position={[SHELF.wall, 1.45, 0.3]} rotation-y={-Math.PI / 2} receiveShadow renderOrder={1}>
        <planeGeometry args={[2, 1.2]} />
        <shadowMaterial transparent opacity={0.32} depthWrite={false} />
      </mesh>
    </>
  );
}
