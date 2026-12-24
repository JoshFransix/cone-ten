import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { WHEEL } from '../layout';
import { live } from '../live';
import { approach } from '../math';
import { WIRE_TURN, wireAt } from '../wire';
import { getSession } from '../session';

const SPAN = 0.36;

/** A cutting wire between two wooden toggles, drawn under the pot from left to right. */
export function Wire() {
  const group = useRef<Group>(null);
  const shown = useRef(0);
  const place = useRef(0);
  useFrame((_, delta) => {
    const { stage, moving } = getSession();
    const through = live.wire >= 1;
    // it is drawn right out past the wheel before it is put down
    const out = stage === 'cut' && (through ? live.loose < 0.75 : !moving || live.wire > 0);
    shown.current = approach(shown.current, out ? 1 : 0, 5, delta);
    place.current = approach(place.current, through ? 1.32 : Math.max(0, live.wire), through ? 6 : 20, delta);
    const g = group.current;
    if (!g) return;
    g.visible = shown.current > 0.01;
    const away = 1 - shown.current;
    // it arrives from the left and leaves to the right
    g.position.set(wireAt(place.current) + away * (through ? 0.2 : -0.3), WHEEL.top + 0.003 + away * 0.1, 0);
    if (!out && live.wire < 0) place.current = 0;
  });
  return (
    <group ref={group} rotation-y={WIRE_TURN} visible={false}>
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.0011, 0.0011, SPAN, 8]} />
        <meshStandardMaterial color={0xe8dccb} metalness={0.75} roughness={0.3} />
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
