import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group, Mesh } from 'three';
import { MARK, track } from '../camera/timeline';
import { coat, type GlazeId } from '../clay/glazes';
import { makePotMaterial } from '../clay/potMaterial';
import { PotGeometry } from '../clay/potGeometry';
import { cutLine } from '../wire';
import { CROCK, WHEEL } from '../layout';
import { live } from '../live';
import { approach, clamp, smoothstep } from '../math';
import { getSession } from '../session';

/** Part of the foot always stays bare, or the pot would melt onto the kiln shelf. */
const dippable = (height: number) => height - Math.max(0.012, height * 0.08);
/** how far the pot is lifted off the wheel once it is cut, metres */
const CLEAR = 0.055;

const smootherstep = (t: number) => smoothstep(0, 1, smoothstep(0, 1, t));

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
      const reach = dippable(clay.height) + pot.position.y - CROCK.level - live.rise;
      live.dipGoal = clamp(live.dipGoal, 0, reach);
      const before = live.dip;
      live.dip = approach(live.dip, live.dipGoal, 5, dt);
      const rim = pot.position.y - live.dip;
      const under = Math.min(CROCK.level + live.rise - rim, dippable(clay.height));
      if (under > 0) {
        live.splash = Math.min(1, live.splash + Math.abs(live.dip - before) * 9);
        if (under > live.deepest) live.deepest = under;
      }
    } else if (stage !== 'fire') {
      live.dip = 0;
    }
    // a pot pushed in makes the glaze climb the bucket
    const sunk = stage === 'dip' || stage === 'fire' ? Math.max(0, CROCK.level - (pot.position.y - live.dip)) : 0;
    live.rise = approach(live.rise, pot.position.x < -0.8 ? Math.min(0.018, sunk * 0.08) : 0, 9, dt);
    live.splash = approach(live.splash, 0, 1.4, dt);
    if (live.deepest > 0) live.glazeLine = clay.height - live.deepest;

    const lifted = onWheel ? 0 : smoothstep(0, 0.02, pot.position.y - 0.742);
    if (carrier.current && flipper.current && mesh.current) {
      if (live.wire >= 1) live.loose += Math.min(delta, 0.25);
      // cut loose, it is lifted clear and held a moment over the mark it left
      const held = smootherstep((live.loose - 0.45) / 0.9) * CLEAR * (1 - smoothstep(MARK.wire, MARK.wire + 1, track.sequence.position));
      const tug = stage === 'cut' ? Math.sin(live.cut * Math.PI) : 0;
      if (onWheel) carrier.current.position.set(tug * 0.0025, WHEEL.top + live.cut * 0.003 + held, 0);
      else carrier.current.position.set(pot.position.x, pot.position.y - live.dip + held, pot.position.z);
      // it leans after the wire, then rocks once as it comes away
      const rock = Math.sin(live.loose * 9) * Math.exp(-live.loose * 3.2) * 0.02;
      carrier.current.rotation.z = stage === 'cut' ? -tug * 0.026 + (live.loose > 0 ? rock : 0) : 0;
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
    cutLine(live.spin, u.uCut.value);
    u.uSeam.value = live.wire > 0 ? 1 - smoothstep(MARK.wire, MARK.wire + 1, track.sequence.position) : 0;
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
