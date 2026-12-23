import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { WHEEL } from '../layout';
import { live } from '../live';
import { approach } from '../math';
import { getSession } from '../session';

const SPAN = 0.36;

/** A cutting wire between two wooden toggles, drawn under the pot from left to right. */
export function Wire() {
  const group = useRef<Group>(null);
  const shown = useRef(0);
  const place = useRef(0);
  useFrame((_, delta) => {
    const { stage, moving } = getSession();
    const out = stage === 'cut' && !moving && live.cut < 1;
    shown.current = approach(shown.current, out ? 1 : 0, 5, delta);
    place.current = approach(place.current, Math.max(0, live.wire), 14, delta);
    const g = group.current;
    if (!g) return;
    g.visible = shown.current > 0.01;
    g.position.set(-0.17 + place.current * 0.36 - (1 - shown.current) * 0.3, WHEEL.top + 0.002 + (1 - shown.current) * 0.1, 0.01);
    if (!out && live.wire < 0) place.current = 0;
  });
  return (
    <group ref={group} rotation-y={0.42} visible={false}>
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.0009, 0.0009, SPAN, 6]} />
        <meshStandardMaterial color={0xd9cbb8} metalness={0.9} roughness={0.3} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, 0.006, (end * SPAN) / 2]} rotation-z={Math.PI / 2} castShadow>
          <capsuleGeometry args={[0.0075, 0.05, 6, 16]} />
          <meshStandardMaterial color={0x8a5a34} roughness={0.55} />
        </mesh>
      ))}
    </group>
  );
}
