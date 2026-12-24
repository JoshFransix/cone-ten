import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import type { StudioAssets } from '../assets';
import { live } from '../live';
import { makeBakedMaterial } from './bakedMaterial';

export function Studio({ assets }: { assets: StudioAssets }) {
  const door = useRef<Group>(null);
  const materials = useMemo(
    () => ({
      room: makeBakedMaterial(assets.room),
      near: makeBakedMaterial(assets.near),
      door: makeBakedMaterial(assets.near, true),
    }),
    [assets],
  );
  const doorGeometry = useMemo(() => {
    const [x, y, z] = assets.doorOrigin;
    return assets.geometry.KilnDoor.clone().translate(-x, -y, -z);
  }, [assets]);
  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose());
      doorGeometry.dispose();
    },
    [materials, doorGeometry],
  );

  useFrame((state) => {
    const open = Math.min(1, live.door / 70);
    const flicker = 1 + 0.05 * Math.sin(state.clock.elapsedTime * 11) * Math.sin(state.clock.elapsedTime * 7.3);
    for (const m of [materials.room, materials.near, materials.door]) {
      m.uniforms.uRoom.value = live.backdrop;
      m.uniforms.uHeat.value = live.heat;
      m.uniforms.uGlow.value = open * flicker;
    }
    // the door was baked shut, so swung open it only keeps its own glow
    materials.door.uniforms.uGlow.value = 0;
    if (door.current) door.current.rotation.y = (-live.door * Math.PI) / 180;
  });

  return (
    <>
      <mesh geometry={assets.geometry.Room} material={materials.room} matrixAutoUpdate={false} />
      <mesh geometry={assets.geometry.Near} material={materials.near} matrixAutoUpdate={false} />
      <group ref={door} position={assets.doorOrigin}>
        <mesh geometry={doorGeometry} material={materials.door} />
      </group>
    </>
  );
}
