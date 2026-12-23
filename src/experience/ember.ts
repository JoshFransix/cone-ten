import type { Color } from 'three';
import { smoothstep } from './math';

/** The same colours as EMBER in clay/glsl.ts, for lights. */
export function emberColour(heat: number, out: Color) {
  const a = smoothstep(0.25, 0.6, heat);
  const b = smoothstep(0.6, 1, heat);
  const level = Math.pow(heat, 3) * 2.6 + smoothstep(0.04, 0.3, heat) * 0.12;
  return out.setRGB(1 * level, (0.045 + 0.155 * a + 0.3 * b) * level, (0.006 + 0.016 * a + 0.108 * b) * level);
}
