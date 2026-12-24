import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CircleGeometry, ShaderMaterial, Vector3, type BufferGeometry, type Group, type Mesh } from 'three';
import type { Probes } from '../probes';
import { live } from '../live';
import things from '../things.json';
import { bodies } from './bodies';
import { Body } from './Body';
import { surfaceBelow } from './surfaces';
import { makeThingMaterial } from './thingMaterial';

/** The soft dark patch where something meets the surface it stands on. */
export function useContactShadow() {
  const shared = useMemo(() => {
    const geometry = new CircleGeometry(1, 28);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        uniforms: { uDark: { value: 1 }, uFoot: { value: 0.6 } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vAt;
          uniform float uDark, uFoot;
          void main() {
            float d = length(vAt);
            float a = (1.0 - smoothstep(uFoot * 0.55, 1.0, d));
            gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * 0.62 * uDark);
          }`,
      }),
    [],
  );
  useEffect(
    () => () => {
      shared.dispose();
      material.dispose();
    },
    [shared, material],
  );
  return { geometry: shared, material };
}

/** Follows a body with its mesh and its shadow. */
export function followBody(body: Body, group: Group, patch: Mesh, material: ShaderMaterial) {
  group.position.copy(body.position);
  group.quaternion.copy(body.orientation);
  const held = body.mode === 'hold';
  const under = held ? 0 : surfaceBelow(body.position.x, body.position.y, body.position.z).y;
  patch.visible = !held && body.lift < 0.3;
  patch.position.set(body.position.x, under + 0.0016, body.position.z);
  const spread = body.radius * (1.45 + body.lift * 4);
  patch.scale.set(spread, 1, spread);
  material.uniforms.uDark.value = Math.max(0, 1 - body.lift * 4) * 0.9;
}

function Thing({ data, geometry, probes }: { data: (typeof things)[number]; geometry: BufferGeometry; probes: Probes }) {
  const group = useRef<Group>(null);
  const patch = useRef<Mesh>(null);
  const shadow = useContactShadow();
  const seed = data.turn * 0.37 + data.home[2];
  const body = useMemo(
    () => new Body(data.name, data.kind, data.radius * 0.96, data.height, new Vector3(...(data.home as [number, number, number])), data.turn),
    [data],
  );
  const material = useMemo(() => makeThingMaterial(data.look, data.kind, seed, probes.near(body.position)), [data, seed, probes, body]);
  useEffect(() => {
    bodies.set(body.id, body);
    return () => void bodies.delete(body.id);
  }, [body]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera }, delta) => {
    if (!group.current || !patch.current) return;
    body.step(Math.min(delta, 1 / 20), camera);
    followBody(body, group.current, patch.current, shadow.material);
    if (body.mode !== 'hold') material.envMap = probes.near(body.position);
    material.envMapIntensity = live.room;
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

export function Things({ geometry, probes }: { geometry: Map<string, BufferGeometry>; probes: Probes }) {
  return things.map((data) => {
    const g = geometry.get(data.name);
    return g ? <Thing key={data.name} data={data} geometry={g} probes={probes} /> : null;
  });
}
