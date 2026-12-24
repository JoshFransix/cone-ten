import type { Stage } from '../session';

/** Spots to stand in, for when the visitor wanders off from the work. */
export type Place = 'wheel' | 'glaze' | 'kiln' | 'shelf' | 'rack' | 'window';

type Shot = {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  frame: number;
  /** how far round you can turn before a wall gets in the way, radians */
  swing: number;
  /** how far the eye opens up for a dark corner, as a multiple of the usual exposure */
  eye: number;
};

export const PLACES: Record<Place, Shot & { name: string }> = {
  wheel: { name: 'Wheel', position: [0, 1.13, 1.26], target: [0, 0.855, 0], fov: 28, frame: 0.4, swing: 9, eye: 1 },
  glaze: { name: 'Glaze', position: [-0.52, 1.18, 1.22], target: [-0.86, 0.68, 0.05], fov: 30, frame: 0.52, swing: 9, eye: 1.35 },
  kiln: { name: 'Kiln', position: [0.92, 1.02, 0.72], target: [1.08, 0.76, -0.95], fov: 32, frame: 0.95, swing: 1.05, eye: 2.7 },
  shelf: { name: 'Shelf', position: [0.35, 1.5, 0.2], target: [1.9, 1.4, 0.2], fov: 36, frame: 1.05, swing: 1.1, eye: 1.6 },
  rack: { name: 'Rack', position: [-0.42, 1.36, -0.3], target: [-1.83, 1.08, -0.48], fov: 38, frame: 0.95, swing: 1.1, eye: 1.15 },
  window: { name: 'Window', position: [-0.5, 1.38, -0.55], target: [-0.6, 1.24, -2.12], fov: 36, frame: 0.95, swing: 1.05, eye: 0.95 },
};

export const PLACE_LIST = Object.keys(PLACES) as Place[];

/** Where the work is waiting at each stage. */
export function workPlace(stage: Stage): Place | null {
  if (stage === 'throw' || stage === 'cut') return 'wheel';
  if (stage === 'dip') return 'glaze';
  if (stage === 'fire') return 'kiln';
  if (stage === 'shelf') return 'shelf';
  return null;
}
