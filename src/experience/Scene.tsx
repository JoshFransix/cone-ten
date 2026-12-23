'use client';

import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor';
import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { AgXToneMapping, PCFShadowMap } from 'three';
import { loadStudio, type StudioAssets } from './assets';
import { Director } from './camera/Director';
import { openStudio } from './camera/timeline';
import { Finish } from './render/Finish';
import { Chamber } from './scene/Chamber';
import { Crock } from './scene/Crock';
import { Drops } from './scene/Drops';
import { Hands } from './scene/Hands';
import { HeroPot } from './scene/HeroPot';
import { Light } from './scene/Light';
import { Shelf } from './scene/Shelf';
import { Studio } from './scene/Studio';
import { Wheel } from './scene/Wheel';
import { Window } from './scene/Window';
import { Wire } from './scene/Wire';
import { ready } from './session';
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
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: AgXToneMapping, toneMappingExposure: 1.5 }}
      onCreated={() => void ready()}
    >
      <PerformanceMonitor ms={250} iterations={8} bounds={() => [50, 70]} onDecline={() => setEased(true)}>
        <Director />
        <Hands />
        <Light assets={assets} shadow={start.shadow} />
        <Studio assets={assets} />
        <Window dust={start.dust} steps={now.shaftSteps} />
        <Chamber />
        <Wheel />
        <HeroPot segments={start.segments} />
        <Wire />
        <Drops />
        <Crock />
        <Shelf segments={start.segments} />
        <Finish samples={now.samples} />
      </PerformanceMonitor>
    </Canvas>
  );
}
