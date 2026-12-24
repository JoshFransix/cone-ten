import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { InstancedMesh, MeshPhysicalMaterial, Object3D, SphereGeometry, Vector3 } from 'three';
import { GLAZES } from '../clay/glazes';
import { track } from '../camera/timeline';
import { CROCK, WHEEL } from '../layout';
import { live } from '../live';
import { getSession } from '../session';

const COUNT = 72;
const pose = new Object3D();
const heading = new Vector3();
const up = new Vector3(0, 1, 0);

/** Slip thrown off by the wheel, and glaze falling from the rim after a dip. */
export function Drops() {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new SphereGeometry(1, 8, 6), []);
  const slip = useMemo(() => new MeshPhysicalMaterial({ color: 0x3b2117, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 }), []);
  const pool = useMemo(
    () => ({
      position: new Float32Array(COUNT * 3),
      speed: new Float32Array(COUNT * 3),
      life: new Float32Array(COUNT),
      size: new Float32Array(COUNT),
      floor: new Float32Array(COUNT),
      next: 0,
      owed: 0,
    }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      slip.dispose();
    },
    [geometry, slip],
  );

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(delta, 1 / 20);
    const { stage, glaze } = getSession();
    const clay = live.clay;
    const throwing = stage === 'throw' && clay.work > 0.12 && clay.touching > 0.4;
    const { x, y, z } = track.pot.value.position;
    const rimY = y - live.dip;
    const dripping = stage === 'fire' && live.deepest > 0 && track.pot.value.flip > 170 && rimY > CROCK.level + 0.004;
    if (dripping || stage === 'fire') slip.color.setRGB(...GLAZES[glaze].wet[1]);
    else slip.color.set(0x3b2117);

    pool.owed += (throwing ? clay.work * 46 : dripping ? 13 : 0) * dt;
    while (pool.owed >= 1) {
      pool.owed -= 1;
      const i = pool.next;
      pool.next = (i + 1) % COUNT;
      const a = Math.random() * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (throwing) {
        const r = clay.radiusAt(clay.touchY / clay.height) + 0.001;
        const v = live.wheelSpeed * r * (0.5 + Math.random() * 0.8);
        pool.position.set([r * c, WHEEL.top + clay.touchY + (Math.random() - 0.5) * 0.012, r * s], i * 3);
        pool.speed.set([-s * v * -1 + c * 0.12, 0.05 + Math.random() * 0.3, c * v * -1 + s * 0.12], i * 3);
        pool.size[i] = 0.0007 + Math.random() * Math.random() * 0.0019;
        pool.floor[i] = WHEEL.pan;
      } else {
        const r = clay.radiusAt(1) - 0.003;
        pool.position.set([x + r * c, rimY, z + r * s], i * 3);
        pool.speed.set([0, -0.05, 0], i * 3);
        pool.size[i] = 0.0014 + Math.random() * 0.0014;
        pool.floor[i] = CROCK.level;
      }
      pool.life[i] = 1.6;
    }

    for (let i = 0; i < COUNT; i++) {
      const o = i * 3;
      const p = pool.position;
      const v = pool.speed;
      let size = 0;
      if (pool.life[i] > 0) {
        pool.life[i] -= dt;
        v[o + 1] -= 9.8 * dt;
        p[o] += v[o] * dt;
        p[o + 1] += v[o + 1] * dt;
        p[o + 2] += v[o + 2] * dt;
        const landed = p[o + 1] < pool.floor[i];
        if (landed) {
          pool.life[i] = 0;
          if (stage === 'fire') live.splash = Math.min(1, live.splash + 0.05);
        } else size = pool.size[i];
      }
      pose.position.set(p[o], p[o + 1], p[o + 2]);
      heading.set(v[o], v[o + 1], v[o + 2]);
      const fast = heading.length();
      if (fast > 0.01) pose.quaternion.setFromUnitVectors(up, heading.divideScalar(fast));
      pose.scale.set(size, size * (1 + Math.min(2.5, fast * 1.4)), size);
      pose.updateMatrix();
      m.setMatrixAt(i, pose.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, slip, COUNT]} frustumCulled={false} />;
}
