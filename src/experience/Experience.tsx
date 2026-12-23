'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { detectTier, type Tier } from './tier';
import { Overlay } from './ui/Overlay';

const StudioScene = dynamic(() => import('./Scene'), { ssr: false });

export function Experience({ base = '/studio/' }: { base?: string }) {
  const [tier, setTier] = useState<Tier | null>(null);
  const [progress, setProgress] = useState(0);
  const onProgress = useCallback((f: number) => setProgress((p) => Math.max(p, f)), []);
  const onFail = useCallback(() => setTier('still'), []);

  useEffect(() => {
    // The device can only be read in the browser, after the page has arrived.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTier(detectTier());
  }, []);

  return (
    <main className="experience">
      {tier === 'still' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="canvas still" src={`${base}still.webp`} alt="A pottery studio at dusk, a finished pot on the wheel by the window." />
      ) : null}
      {tier && tier !== 'still' ? <StudioScene tier={tier} base={base} onProgress={onProgress} onFail={onFail} /> : null}
      <Overlay progress={progress} still={tier === 'still'} onOpenAnyway={() => setTier('lite')} />
    </main>
  );
}
