import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { ShadowMaterial, type DirectionalLight, type PointLight } from 'three';
import { PANES, SUNBEAM } from '../clay/glsl';
import { emberColour } from '../ember';
import { KILN, SHELF, SUN, WHEEL, WINDOW } from '../layout';
import { live } from '../live';
import type { Probes } from '../probes';
import { getSession } from '../session';

/**
 * The sun, let in by the window, and the window's own brightness on the shelf
 * wall. Each keeps to its own part of the room (see MASKED_LIGHTS), so only one
 * is ever working on a given thing. The rest of the light comes from the probes.
 */
export function Light({ probes, shadow }: { probes: Probes; shadow: number }) {
  const sun = useRef<DirectionalLight>(null);
  const pane = useRef<DirectionalLight>(null);
  const fire = useRef<PointLight>(null);
  const scene = useThree((s) => s.scene);
  const drawn = useRef('');

  const sunSheet = useMemo(() => {
    const m = new ShadowMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec3 vWorldAt;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWorldAt = (modelMatrix * vec4(position, 1.0)).xyz;',
      );
      // no sun, no shadow
      shader.fragmentShader = `varying vec3 vWorldAt;\n${PANES}\n${SUNBEAM}\n${shader.fragmentShader}`.replace(
        '#include <tonemapping_fragment>',
        'gl_FragColor.a *= sunbeam(vWorldAt);\n#include <tonemapping_fragment>',
      );
    };
    return m;
  }, []);
  useEffect(() => () => sunSheet.dispose(), [sunSheet]);

  useEffect(() => {
    if (sun.current) {
      sun.current.target.position.set(0.05, WHEEL.top + 0.05, 0);
      sun.current.position.set(0.05 - SUN[0] * 2, WHEEL.top + 0.05 - SUN[1] * 2, -SUN[2] * 2);
      sun.current.target.updateMatrixWorld();
    }
    if (pane.current) {
      pane.current.target.position.set(SHELF.x, 1.4, 0.2);
      pane.current.position.set((WINDOW.x0 + WINDOW.x1) / 2, 1.85, WINDOW.z);
      pane.current.target.updateMatrixWorld();
      pane.current.shadow.autoUpdate = false;
    }
    scene.environment = probes.get('wheel');
  }, [probes, scene]);

  useFrame(() => {
    scene.environmentIntensity = live.room;
    if (sun.current) sun.current.intensity = 7 * live.room;
    if (pane.current) {
      pane.current.intensity = 1.5 * live.room;
      // the shelf only changes while someone is looking at it
      const { stage, place, pots, held } = getSession();
      const state = `${pots.length}:${held}`;
      if (stage === 'shelf' || place === 'shelf' || state !== drawn.current) pane.current.shadow.needsUpdate = true;
      drawn.current = state;
    }
    if (fire.current) {
      emberColour(live.heat, fire.current.color);
      fire.current.intensity = Math.min(1, live.door / 70) * 0.5;
    }
  });

  return (
    <>
      <directionalLight
        ref={sun}
        color={[1, 0.5, 0.2]}
        castShadow
        shadow-mapSize={[shadow, shadow]}
        shadow-camera-left={-0.75}
        shadow-camera-right={0.75}
        shadow-camera-top={0.6}
        shadow-camera-bottom={-0.6}
        shadow-camera-near={0.5}
        shadow-camera-far={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.004}
        shadow-radius={5}
      />
      <directionalLight
        ref={pane}
        color={[1, 0.8, 0.66]}
        castShadow
        shadow-mapSize={[shadow / 2, shadow / 2]}
        shadow-camera-left={-0.95}
        shadow-camera-right={0.95}
        shadow-camera-top={0.75}
        shadow-camera-bottom={-0.75}
        shadow-camera-near={0.5}
        shadow-camera-far={5}
        shadow-bias={-0.0005}
        shadow-normalBias={0.005}
        shadow-radius={5}
      />
      <pointLight ref={fire} position={[KILN.x, 0.7, KILN.front + 0.1]} distance={3} decay={2} />
      {/* clear sheets that only catch the shadows of things that move */}
      <mesh position={[0, WHEEL.pan + 0.0006, 0]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1} material={sunSheet}>
        <circleGeometry args={[0.264, 48]} />
      </mesh>
      <mesh position={[0.1, WHEEL.deck + 0.0012, 0]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1} material={sunSheet}>
        <planeGeometry args={[1.08, 0.83]} />
      </mesh>
      {SHELF.boards.map((y) => (
        <mesh key={y} position={[1.86, y + 0.0014, 0.2]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1}>
          <planeGeometry args={[0.28, 1.5]} />
          <shadowMaterial transparent opacity={0.42} depthWrite={false} />
        </mesh>
      ))}
      <mesh position={[SHELF.wall, 1.45, 0.3]} rotation-y={-Math.PI / 2} receiveShadow renderOrder={1}>
        <planeGeometry args={[2, 1.2]} />
        <shadowMaterial transparent opacity={0.32} depthWrite={false} />
      </mesh>
    </>
  );
}
