// Start the scene afresh whenever its code changes, since the loaded room may no longer fit it.
// @refresh reset
'use client';

import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { AgXToneMapping, PCFShadowMap } from 'three';
import { loadStudio, type StudioAssets } from './assets';
import { Director, EXPOSURE } from './camera/Director';
import { openStudio } from './camera/timeline';
import { Finish } from './render/Finish';
import { Chamber } from './scene/Chamber';
import { Crock } from './scene/Crock';
import { Drops } from './scene/Drops';
import { Hands } from './scene/Hands';
import { HeroPot } from './scene/HeroPot';
import { Light } from './scene/Light';
import { Samples } from './scene/Samples';
import { Shelf } from './scene/Shelf';
import { Studio } from './scene/Studio';
import { Wheel } from './scene/Wheel';
import { Window } from './scene/Window';
import { Wire } from './scene/Wire';
import { Probes } from './probes';
import { ready } from './session';
import { Things } from './things/Things';
import { EASED, QUALITY, type Tier } from './tier';

type Props = {
  tier: Exclude<Tier, 'still'>;
  base: string;
  onProgress: (fraction: number) => void;
  onFail: () => void;
};

export default function StudioScene({ tier, base, onProgress, onFail }: Props) {
  const [assets, setAssets] = useState<StudioAssets | null>(null);
  const [eased, setEased] = useState(false);
  // geometry detail stays as it started, only the per pixel cost drops
  const start = QUALITY[tier];
  const now = eased ? EASED[tier] : start;

  useEffect(() => {
    let gone = false;
    loadStudio(tier, base, (f) => !gone && onProgress(f)).then(
      (a) => !gone && setAssets(a),
      () => !gone && onFail(),
    );
    if (process.env.NODE_ENV === 'development' && new URLSearchParams(location.search).has('studio')) void openStudio();
    return () => {
      gone = true;
    };
  }, [tier, base, onProgress, onFail]);

  const camera = useMemo(() => ({ near: 0.02, far: 12, fov: 38, position: [0, 1.4, 3] as [number, number, number] }), []);
  if (!assets) return null;

  return (
    <Canvas
      aria-hidden
      className="canvas"
      shadows={{ type: PCFShadowMap }}
      dpr={[1, now.maxDpr]}
      camera={camera}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: AgXToneMapping, toneMappingExposure: EXPOSURE }}
      onCreated={() => void ready()}
    >
      <PerformanceMonitor ms={250} iterations={8} bounds={() => [50, 70]} onDecline={() => setEased(true)}>
        <Director />
        <Hands />
        <Studio assets={assets} />
        <Window dust={start.dust} />
        <Chamber />
        <Wheel />
        <HeroPot segments={start.segments} />
        <Wire />
        <Drops />
        <Crock />
        <Lit assets={assets} shadow={start.shadow} segments={start.segments} />
        <Finish samples={now.samples} steps={now.shaftSteps} />
      </PerformanceMonitor>
    </Canvas>
  );
}

/** Everything that needs the light probes, which need the renderer. */
function Lit({ assets, shadow, segments }: { assets: StudioAssets; shadow: number; segments: number }) {
  const gl = useThree((s) => s.gl);
  const probes = useMemo(() => new Probes(gl, assets.env), [gl, assets]);
  useEffect(() => () => probes.dispose(), [probes]);
  return (
    <>
      <Light probes={probes} shadow={shadow} />
      <Things geometry={assets.things} probes={probes} />
      <Samples probes={probes} />
      <Shelf segments={segments} probes={probes} />
    </>
  );
}
