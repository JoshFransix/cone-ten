import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three';
import { EMBER, NOISE } from '../clay/glsl';
import { KILN } from '../layout';
import { live } from '../live';

const HALF = KILN.half - 0.001;
// proud of the baked floor, or the two flicker
const FLOOR = KILN.foot + 0.006;
const POT_Z = KILN.potZ - 0.02;

/** The inside of the kiln: an arched tunnel with a back wall and a floor. */
function chamberGeometry() {
  const outline: [number, number][] = [[HALF, FLOOR]];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI;
    outline.push([HALF * Math.cos(a), KILN.spring + HALF * Math.sin(a)]);
  }
  outline.push([-HALF, FLOOR], [HALF, FLOOR]);
  const front = KILN.front + 0.004;
  const position: number[] = [];
  const run: number[] = [];
  let u = 0;
  for (let i = 0; i < outline.length - 1; i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[i + 1];
    const next = u + Math.hypot(bx - ax, by - ay);
    for (const [x, y, z, s] of [
      [ax, ay, front, u],
      [bx, by, front, next],
      [bx, by, KILN.back, next],
      [ax, ay, front, u],
      [bx, by, KILN.back, next],
      [ax, ay, KILN.back, u],
    ]) {
      position.push(KILN.x + x, y, z);
      run.push(s, z);
    }
    // one slice of the back wall
    position.push(KILN.x, KILN.spring, KILN.back, KILN.x + ax, ay, KILN.back, KILN.x + bx, by, KILN.back);
    run.push(5, KILN.spring, 5 + ax, ay, 5 + bx, by);
    u = next;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(run, 2));
  return g;
}

const brickShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = uv;
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uHeat, uTime, uRoom, uShelf;
    varying vec2 vUv;
    varying vec3 vWorld;
    ${NOISE}
    ${EMBER}
    void main() {
      vec2 size = vec2(0.075, 0.19);
      vec2 q = (vUv.x > 4.0 ? vUv.yx : vUv) / size;
      q.y += 0.5 * mod(floor(q.x), 2.0);
      vec2 cell = floor(q);
      vec2 f = fract(q);
      vec2 edge = min(f, 1.0 - f) * size;
      float joint = smoothstep(0.0015, 0.005, min(edge.x, edge.y) + (noise3(vWorld * 140.0) - 0.5) * 0.002);
      float tone = hash13(vec3(cell, 3.0));
      float grain = fbm3(vWorld * 60.0);
      if (uShelf > 0.5) { joint = 1.0; tone = 0.6; }
      // deeper in is hotter, corners and joints lag behind
      float inward = smoothstep(${KILN.front.toFixed(2)}, ${KILN.back.toFixed(2)}, vWorld.z);
      float lick = noise3(vec3(vWorld.xz * 9.0, vWorld.y * 5.0 - uTime * 1.7)) * 0.10;
      float heat = uHeat * (0.44 + 0.20 * inward + 0.10 * tone + 0.20 * (grain - 0.5) + lick) * mix(0.84, 1.0, joint);
      vec3 cold = mix(vec3(0.05, 0.032, 0.024), vec3(0.15, 0.095, 0.065), grain * 0.6 + tone * 0.4) * mix(0.35, 1.0, joint);
      cold *= (0.05 + 0.35 * (1.0 - inward) * (1.0 - inward)) * uRoom;
      // dim in the corners and under the kiln shelf
      vec2 off = abs(vWorld.xz - vec2(${KILN.x.toFixed(3)}, ${POT_Z.toFixed(3)})) - vec2(0.2, 0.21);
      float under = smoothstep(0.05, -0.05, max(off.x, off.y)) * smoothstep(${KILN.shelfY.toFixed(3)}, ${(KILN.shelfY - 0.03).toFixed(3)}, vWorld.y);
      float low = smoothstep(0.0, 0.10, vWorld.y - ${FLOOR.toFixed(3)});
      float side = smoothstep(0.0, 0.09, ${HALF.toFixed(3)} - abs(vWorld.x - ${KILN.x.toFixed(3)}));
      float deep = smoothstep(0.0, 0.12, vWorld.z - ${KILN.back.toFixed(3)});
      cold *= (1.0 - 0.8 * under) * mix(0.5, 1.0, max(low * side, max(low * deep, side * deep)));
      gl_FragColor = vec4(cold + ember(heat), 1.0);
    }`,
};

export function Chamber() {
  const geometry = useMemo(() => chamberGeometry(), []);
  const materials = useMemo(() => {
    const make = (shelf: number) =>
      new ShaderMaterial({
        ...brickShader,
        side: DoubleSide,
        uniforms: { uHeat: { value: 0 }, uTime: { value: 0 }, uRoom: { value: 1 }, uShelf: { value: shelf } },
      });
    return [make(0), make(1)];
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
    [geometry, materials],
  );
  useFrame((state) => {
    for (const m of materials) {
      m.uniforms.uHeat.value = live.heat;
      m.uniforms.uTime.value = state.clock.elapsedTime;
      m.uniforms.uRoom.value = live.backdrop;
    }
  });
  return (
    <>
      <mesh geometry={geometry} material={materials[0]} />
      <mesh position={[KILN.x, KILN.shelfY - 0.012, POT_Z]} material={materials[1]}>
        <boxGeometry args={[0.4, 0.024, 0.42]} />
      </mesh>
      {[-0.15, 0.15].map((x) => (
        <mesh key={x} position={[KILN.x + x, 0.454, POT_Z]} material={materials[1]}>
          <boxGeometry args={[0.045, 0.068, 0.3]} />
        </mesh>
      ))}
    </>
  );
}
