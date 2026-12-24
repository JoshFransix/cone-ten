import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type Group, type Mesh } from 'three';
import { RINGS, type PotShape } from '../clay/Clay';
import { coat, GLAZE_LIST, type GlazeId } from '../clay/glazes';
import { PotGeometry } from '../clay/potGeometry';
import { makePotMaterial } from '../clay/potMaterial';
import { SAMPLES } from '../layout';
import { live } from '../live';
import type { Probes } from '../probes';
import { sampleId } from '../session';
import { Body } from '../things/Body';
import { bodies } from '../things/bodies';
import { followBody, useContactShadow } from '../things/Things';

/** A small footed cup, the same for every glaze so that only the glaze differs. */
const CUP: PotShape = {
  rings: Float32Array.from({ length: RINGS }, (_, i) => {
    const t = i / (RINGS - 1);
    return 0.0185 + 0.0125 * Math.sqrt(Math.min(1, t * 1.7)) - 0.0022 * Math.max(0, t - 0.6) + 0.0006 * Math.sin(t * 19);
  }),
  height: 0.062,
  wall: 0.0036,
  depth: 0.86,
  mouth: 1,
};

function Sample({ glaze, probes }: { glaze: GlazeId; probes: Probes }) {
  const group = useRef<Group>(null);
  const patch = useRef<Mesh>(null);
  const shadow = useContactShadow();
  const at = GLAZE_LIST.indexOf(glaze);
  const geometry = useMemo(() => {
    const g = new PotGeometry(56);
    g.write(CUP);
    return g;
  }, []);
  const body = useMemo(() => new Body(sampleId(glaze), 'cup', 0.031, CUP.height, new Vector3(...SAMPLES[at]), at * 2.1, true), [glaze, at]);
  const material = useMemo(() => {
    const m = makePotMaterial();
    coat(m, glaze);
    m.uniforms.uWet.value = 0;
    m.uniforms.uMelt.value = 1;
    m.uniforms.uCrackle.value = 1;
    m.uniforms.uSeed.value = 0.21 + at * 0.3;
    m.uniforms.uGlazeLine.value = 0.017;
    m.uniforms.uFurTop.value = CUP.height;
    m.envMap = probes.near(body.position);
    return m;
  }, [glaze, at, probes, body]);
  useEffect(() => {
    bodies.set(body.id, body);
    return () => void bodies.delete(body.id);
  }, [body]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }, delta) => {
    if (!group.current || !patch.current) return;
    body.step(Math.min(delta, 1 / 20), camera);
    material.envMapIntensity = live.room;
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

/** One fired cup for each glaze, standing beside the bucket. Tapping one fills the bucket with it. */
export function Samples({ probes }: { probes: Probes }) {
  return GLAZE_LIST.map((g) => <Sample key={g} glaze={g} probes={probes} />);
}
