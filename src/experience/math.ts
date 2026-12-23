export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function smoothstep(lo: number, hi: number, v: number) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Eases towards a goal at the same pace whatever the frame rate. */
export const approach = (from: number, to: number, pace: number, dt: number) => to + (from - to) * Math.exp(-pace * dt);
