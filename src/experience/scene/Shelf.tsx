import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Mesh } from 'three';
import { PotGeometry } from '../clay/potGeometry';
import { makePotMaterial } from '../clay/potMaterial';
import { SHELF_SLOTS, slotPosition } from '../layout';
import { live } from '../live';
import { choose, getSession, onShelf, useSession } from '../session';
import type { KeptPot } from '../shelfStore';

function ShelfPot({ pot, slot, segments }: { pot: KeptPot; slot: number; segments: number }) {
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => {
    const g = new PotGeometry(segments);
    g.write(pot);
    return g;
  }, [pot, segments]);
  const material = useMemo(() => {
    const m = makePotMaterial();
    m.uniforms.uWet.value = 0;
    m.uniforms.uMelt.value = 1;
    m.uniforms.uCrackle.value = 1;
    m.uniforms.uSeed.value = pot.seed;
    m.uniforms.uGlazeLine.value = pot.glazeLine;
    return m;
  }, [pot]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  const place = useMemo(() => slotPosition(slot, { x: 0, y: 0, z: 0 }), [slot]);
  const rest = pot.seed * Math.PI * 2;

  useFrame(() => {
    const { chosen, fresh } = getSession();
    const isFresh = fresh === pot.id;
    material.uniforms.uHeat.value = isFresh ? live.heat : 0;
    material.uniforms.uCrackle.value = isFresh ? live.crackle : 1;
    if (mesh.current && chosen === pot.id) mesh.current.rotation.y = rest + live.turn;
  });

  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    choose(pot.id);
  };

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      position={[place.x, place.y + 0.0005, place.z]}
      rotation-y={rest}
      castShadow
      receiveShadow
      onClick={pick}
    />
  );
}

export function Shelf({ segments }: { segments: number }) {
  const pots = useSession((s) => s.pots);
  const first = Math.max(0, pots.length - SHELF_SLOTS);
  return (
    <>
      {onShelf(pots).map((pot, i) => (
        <ShelfPot key={pot.id} pot={pot} slot={(first + i) % SHELF_SLOTS} segments={segments} />
      ))}
    </>
  );
}
