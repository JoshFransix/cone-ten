import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type Group, type Mesh } from 'three';
import { coat } from '../clay/glazes';
import { PotGeometry } from '../clay/potGeometry';
import { makePotMaterial } from '../clay/potMaterial';
import { SHELF_SLOTS, slotPosition } from '../layout';
import { live } from '../live';
import type { Probes } from '../probes';
import { getSession, onShelf, useSession } from '../session';
import type { KeptPot } from '../shelfStore';
import { bodies } from '../things/bodies';
import { Body } from '../things/Body';
import { followBody, useContactShadow } from '../things/Things';

export const potId = (id: number) => `pot:${id}`;

function ShelfPot({ pot, slot, segments, probes }: { pot: KeptPot; slot: number; segments: number; probes: Probes }) {
  const group = useRef<Group>(null);
  const patch = useRef<Mesh>(null);
  const shadow = useContactShadow();
  const geometry = useMemo(() => {
    const g = new PotGeometry(segments);
    g.write(pot);
    return g;
  }, [pot, segments]);
  const material = useMemo(() => {
    const m = makePotMaterial();
    coat(m, pot.glaze);
    m.uniforms.uFurTop.value = pot.height;
    m.uniforms.uWet.value = 0;
    m.uniforms.uMelt.value = 1;
    m.uniforms.uCrackle.value = 1;
    m.uniforms.uSeed.value = pot.seed;
    m.uniforms.uGlazeLine.value = pot.glazeLine;
    m.envMap = probes.get('shelf');
    return m;
  }, [pot, probes]);
  const body = useMemo(() => {
    const place = slotPosition(slot, { x: 0, y: 0, z: 0 });
    const home = new Vector3(place.x, place.y + 0.0005, place.z);
    return new Body(potId(pot.id), 'pot', Math.max(...pot.rings), pot.height, home, pot.seed * Math.PI * 2, true);
  }, [pot, slot]);
  useEffect(() => {
    bodies.set(body.id, body);
    // whatever was left standing here moves over
    bodies.forEach((b) => b.shuffle());
    return () => void bodies.delete(body.id);
  }, [body]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera }, delta) => {
    if (!group.current || !patch.current) return;
    const dt = Math.min(delta, 1 / 20);
    const { chosen, fresh } = getSession();
    const isFresh = fresh === pot.id;
    material.uniforms.uHeat.value = isFresh ? live.heat : 0;
    material.uniforms.uCrackle.value = isFresh ? live.crackle : 1;
    material.envMapIntensity = live.room;
    if (chosen === pot.id && Math.abs(live.turnSpeed) > 0.001) {
      body.spin(live.turnSpeed * dt);
      live.turnSpeed *= Math.exp(-2.4 * dt);
    }
    body.step(dt, camera);
    followBody(body, group.current, patch.current, shadow.material);
  }, -1);

  return (
    <>
      <group ref={group} userData={{ body: body.id }}>
        <mesh geometry={geometry} material={material} castShadow receiveShadow />
      </group>
      <mesh ref={patch} geometry={shadow.geometry} material={shadow.material} renderOrder={1} />
    </>
  );
}

export function Shelf({ segments, probes }: { segments: number; probes: Probes }) {
  const pots = useSession((s) => s.pots);
  const first = Math.max(0, pots.length - SHELF_SLOTS);
  return (
    <>
      {onShelf(pots).map((pot, i) => (
        <ShelfPot key={pot.id} pot={pot} slot={(first + i) % SHELF_SLOTS} segments={segments} probes={probes} />
      ))}
    </>
  );
}
