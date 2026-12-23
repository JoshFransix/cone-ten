export type Tier = 'full' | 'lite' | 'still';

export type Quality = {
  maxDpr: number;
  samples: number;
  shadow: number;
  segments: number;
  dust: number;
  shaftSteps: number;
};

export const QUALITY: Record<Exclude<Tier, 'still'>, Quality> = {
  full: { maxDpr: 1.5, samples: 4, shadow: 2048, segments: 128, dust: 420, shaftSteps: 18 },
  lite: { maxDpr: 1.25, samples: 2, shadow: 1024, segments: 80, dust: 160, shaftSteps: 9 },
};

/** Where each tier goes when a device can't hold 50 frames a second. */
export const EASED: Record<Exclude<Tier, 'still'>, Quality> = {
  full: QUALITY.lite,
  lite: { ...QUALITY.lite, maxDpr: 1, samples: 0, shaftSteps: 6 },
};

export function detectTier(): Tier {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return 'still';
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'still';
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  const handheld = matchMedia('(pointer: coarse)').matches;
  return handheld || memory <= 4 || cores <= 4 ? 'lite' : 'full';
}
