import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group, Mesh } from 'three';
import { track } from '../camera/timeline';
import { coat, type GlazeId } from '../clay/glazes';
import { makePotMaterial } from '../clay/potMaterial';
import { PotGeometry } from '../clay/potGeometry';
import { CROCK, WHEEL } from '../layout';
import { live } from '../live';
import { approach, clamp, smoothstep } from '../math';
import { getSession } from '../session';

const MAX_DIP = CROCK.depth;

/** The pot being made, from lump to fired. */
export function HeroPot({ segments }: { segments: number }) {
  const carrier = useRef<Group>(null);
  const flipper = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => new PotGeometry(segments), [segments]);
  const material = useMemo(() => makePotMaterial(), []);
  const written = useRef(-1);
  const coated = useRef<GlazeId | null>(null);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 20);
    const { stage, moving, seed, glaze } = getSession();
    const { pot } = { pot: track.pot.value };
    const clay = live.clay;
    const throwing = stage === 'throw';

    // the wheel leans into the work, and slows as the clay is pushed
    const wanted = (stage === 'throw' || stage === 'door' || stage === 'loading' ? 13 : 11 * pot.spin) * (1 - 0.22 * clay.work);
    live.wheelSpeed = approach(live.wheelSpeed, wanted, 1.6, dt);
    live.spin += live.wheelSpeed * dt;

    if (throwing) {
      // two short steps keep the springs steady on a slow frame
      clay.step(dt / 2);
      clay.step(dt / 2);
    }
    if (written.current !== clay.revision) {
      geometry.write(clay);
      written.current = clay.revision;
    }

    const onWheel = throwing || stage === 'cut' || stage === 'door' || stage === 'loading';
    if (stage === 'dip' || (stage === 'fire' && live.dip > 0.0005)) {
      const reach = Math.min(MAX_DIP, clay.height * 0.92) + 0.1;
      live.dipGoal = clamp(live.dipGoal, 0, reach);
      const before = live.dip;
      live.dip = approach(live.dip, live.dipGoal, 5, dt);
      const rim = pot.position.y - live.dip;
      const under = CROCK.level - rim;
      if (under > 0) {
        live.splash = Math.min(1, live.splash + Math.abs(live.dip - before) * 9);
        if (under > live.deepest) live.deepest = under;
      }
    } else if (stage !== 'fire') {
      live.dip = 0;
    }
    live.splash = approach(live.splash, 0, 1.4, dt);
    if (live.deepest > 0) live.glazeLine = clay.height - live.deepest;

    const lifted = onWheel ? 0 : smoothstep(0, 0.02, pot.position.y - 0.742);
    if (carrier.current && flipper.current && mesh.current) {
      const jolt = stage === 'cut' ? live.cut * 0.0015 : 0;
      if (onWheel) carrier.current.position.set(0, WHEEL.top + jolt, 0);
      else carrier.current.position.set(pot.position.x, pot.position.y - live.dip, pot.position.z);
      flipper.current.position.y = clay.height / 2;
      flipper.current.rotation.z = (pot.flip * Math.PI) / 180;
      mesh.current.position.y = -clay.height / 2;
      mesh.current.rotation.y = -live.spin;
      carrier.current.visible = stage !== 'shelf' || (moving && track.sequence.position < 0);
    }

    if (coated.current !== glaze && stage !== 'fire') {
      coat(material, glaze);
      coated.current = glaze;
    }
    const u = material.uniforms;
    u.uFurTop.value = clay.height;
    // clay goes from wet to leather hard on the way to the glaze
    const wet = onWheel ? 1 : 1 - smoothstep(7, 9.6, track.sequence.position);
    u.uWet.value = wet;
    u.uSeed.value = seed;
    u.uWobble.value = clay.wobble * (1 - lifted);
    u.uTouchY.value = clay.touchY;
    u.uTouch.value = clay.touching;
    u.uGlazeLine.value = live.glazeLine;
    u.uHeat.value = live.heat;
    u.uMelt.value = live.melt;
    u.uCrackle.value = 0;
  });

  return (
    <group ref={carrier}>
      <group ref={flipper}>
        <mesh ref={mesh} geometry={geometry} material={material} castShadow receiveShadow frustumCulled={false} />
      </group>
    </group>
  );
}
