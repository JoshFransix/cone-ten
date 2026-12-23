import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector3 } from 'three';
import { NOISE } from '../clay/glsl';
import { SUN, WINDOW } from '../layout';
import { live } from '../live';

const W = WINDOW.x1 - WINDOW.x0;
const H = WINDOW.y1 - WINDOW.y0;

const PANES = /* glsl */ `
// 1 where light gets through the glass, 0 behind the bars
float panes(vec2 p, float soft) {
  vec2 q = (p - vec2(${WINDOW.x0.toFixed(3)}, ${WINDOW.y0.toFixed(3)})) / vec2(${W.toFixed(3)}, ${H.toFixed(3)});
  vec2 edge = smoothstep(vec2(0.0), vec2(soft), q) * smoothstep(vec2(0.0), vec2(soft), 1.0 - q);
  vec2 bar = abs(fract(q * vec2(3.0, 4.0) + 0.5) - 0.5) / vec2(3.0, 4.0);
  vec2 open = smoothstep(vec2(0.006), vec2(0.012 + soft), bar);
  float frame = step(0.02, min(q.x, 1.0 - q.x));
  return edge.x * edge.y * mix(1.0, open.x * open.y, 1.0 - soft * 2.0) * max(frame, soft);
}
`;

function Glass() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uRoom: { value: 1 } },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uRoom;
          varying vec3 vWorld;
          varying vec2 vUv;
          ${NOISE}
          void main() {
            // the view outside is far away, so it is looked up by direction
            vec3 ray = normalize(vWorld - cameraPosition);
            float up = ray.y / max(-ray.z, 0.2);
            float across = ray.x / max(-ray.z, 0.2);
            vec3 sky = mix(vec3(1.0, 0.36, 0.10), vec3(0.98, 0.60, 0.33), smoothstep(-0.05, 0.10, up));
            sky = mix(sky, vec3(0.46, 0.50, 0.62), smoothstep(0.05, 0.24, up));
            sky = mix(sky, vec3(0.16, 0.25, 0.46), smoothstep(0.20, 0.55, up));
            vec3 sun = -vec3(${SUN.join(', ')});
            float near = max(dot(ray, normalize(sun)), 0.0);
            sky += vec3(1.0, 0.52, 0.20) * (pow(near, 60.0) * 1.1 + pow(near, 900.0) * 5.0);
            // a line of trees, softened by the glass
            float trees = 0.012 + 0.075 * noise3(vec3(across * 5.0, 1.0, 2.0)) + 0.03 * noise3(vec3(across * 19.0, 4.0, 2.0));
            float hill = smoothstep(trees + 0.035, trees - 0.02, up);
            sky = mix(sky, vec3(0.13, 0.075, 0.07) + sky * 0.10, hill * 0.92);
            // years of clay dust on the panes, thick in the corners
            vec2 cell = vUv * vec2(3.0, 4.0);
            vec2 f = fract(cell);
            float corner = 1.0 - smoothstep(0.0, 0.30, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
            float dust = fbm3(vec3(vWorld.xy * 7.0, 3.0));
            float wiped = noise3(vec3(vWorld.x * 3.0 + vWorld.y * 5.0, vWorld.y * 2.0 - vWorld.x, floor(cell.x) * 7.0 + floor(cell.y)));
            float haze = clamp(0.10 + corner * 0.36 + (dust - 0.5) * 0.6 - wiped * 0.16, 0.03, 0.75);
            vec3 film = vec3(0.95, 0.44, 0.19) * 0.5;
            vec3 colour = mix(sky, film, haze) * (0.94 + 0.10 * noise3(vWorld * 260.0));
            gl_FragColor = vec4(colour * 1.35 * uRoom, 1.0);
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    material.uniforms.uRoom.value = live.room;
  });
  return (
    <mesh position={[WINDOW.x0 + W / 2, WINDOW.y0 + H / 2, WINDOW.z - 0.02]} material={material}>
      <planeGeometry args={[W, H]} />
    </mesh>
  );
}

/** Light standing in the dusty air, summed along each line of sight up to a sheet behind the wheel. */
function Shaft({ steps }: { steps: number }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        defines: { STEPS: steps },
        uniforms: { uRoom: { value: 1 }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uRoom, uTime;
          varying vec3 vWorld;
          ${NOISE}
          ${PANES}
          void main() {
            vec3 ray = normalize(vWorld - cameraPosition);
            if (ray.z > -0.05) discard;
            float far = (-1.99 - vWorld.z) / ray.z;
            float dither = hash13(vec3(gl_FragCoord.xy, 1.0));
            float sum = 0.0;
            for (int i = 0; i < STEPS; i++) {
              vec3 p = vWorld + ray * far * (float(i) + dither) / float(STEPS);
              vec3 source = p - vec3(${SUN.join(', ')}) * ((p.z + 2.21) / ${SUN[2].toFixed(4)});
              float reach = (p.z + 2.21);
              float light = panes(source.xy, 0.03 + reach * 0.018);
              float air = 0.55 + 0.9 * noise3(p * vec3(3.0, 4.0, 3.0) + vec3(uTime * 0.03, -uTime * 0.02, uTime * 0.05));
              sum += light * air * exp(-reach * 0.55);
            }
            sum *= far / float(STEPS);
            float toward = pow(max(dot(ray, -vec3(${SUN.join(', ')})), 0.0), 3.0);
            gl_FragColor = vec4(vec3(1.0, 0.50, 0.22) * sum * (0.055 + 0.13 * toward) * uRoom, 1.0);
          }`,
      }),
    [steps],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((state) => {
    material.uniforms.uRoom.value = live.room;
    material.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return (
    <mesh position={[-0.3, 1.2, -0.3]} material={material} renderOrder={5}>
      <planeGeometry args={[3.4, 3]} />
    </mesh>
  );
}

/** Dust that only shows while it drifts through the sunlight. */
function Dust({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    const seed = new Float32Array(count * 3);
    // a fixed sequence, so the dust is the same on every visit
    let s = 7;
    for (let i = 0; i < seed.length; i++) {
      s = (s * 16807) % 2147483647;
      seed[i] = s / 2147483647;
    }
    g.setAttribute('position', new BufferAttribute(seed, 3));
    return g;
  }, [count]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uRoom: { value: 1 }, uScale: { value: 1 } },
        vertexShader: /* glsl */ `
          uniform float uTime, uScale;
          varying float vLight;
          ${NOISE}
          ${PANES}
          void main() {
            vec3 s = position;
            vec3 p = vec3(-1.3 + s.x * 2.3, 0.3 + s.y * 1.9, -1.95 + s.z * 2.6);
            float t = uTime * (0.4 + s.x * 0.6);
            p += vec3(sin(t * 0.21 + s.y * 40.0), sin(t * 0.17 + s.z * 40.0), cos(t * 0.19 + s.x * 40.0)) * 0.12;
            vec3 source = p - vec3(${SUN.join(', ')}) * ((p.z + 2.21) / ${SUN[2].toFixed(4)});
            float twinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 1.3 + s.z * 90.0), 2.0);
            vLight = panes(source.xy, 0.05) * twinkle;
            vec4 view = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * view;
            gl_PointSize = clamp(uScale * (0.0016 + 0.0022 * s.y) / -view.z, 1.0, 7.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uRoom;
          varying float vLight;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            gl_FragColor = vec4(vec3(1.0, 0.62, 0.34) * smoothstep(0.5, 0.0, d) * vLight * 0.75 * uRoom, 1.0);
          }`,
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ clock, gl, camera }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uRoom.value = live.room;
    material.uniforms.uScale.value = gl.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />;
}

export function Window({ dust, steps }: { dust: number; steps: number }) {
  return (
    <>
      <Glass />
      <Shaft steps={steps} />
      <Dust count={dust} />
    </>
  );
}

export const sunDirection = new Vector3(...SUN);
