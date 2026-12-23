import { getProject, types } from '@theatre/core';
import state from '@/theatre/cone-ten.json';

/**
 * One sequence runs through the whole visit. The visitor's own work happens at
 * the held moments, and each step plays the stretch between two of them.
 */
export const MARK = {
  door: 0,
  wheel: 5.5,
  wire: 7,
  crock: 11,
  glazed: 13.5,
  loaded: 17.5,
  peak: 25.5,
  opened: 29,
  /** the pot changes places while the camera is between the kiln and the shelf */
  swap: 30.2,
  shelf: 31.5,
  back: 35,
} as const;

const n = (value: number, lo: number, hi: number, nudge = 0.01) =>
  types.number(value, { range: [lo, hi], nudgeMultiplier: nudge });
const point = (x: number, y: number, z: number) => ({ x: n(x, -4, 4), y: n(y, -1, 4), z: n(z, -4, 5) });

const project = getProject('Cone Ten', { state });
const sheet = project.sheet('Making');

export const track = {
  project,
  sequence: sheet.sequence,
  camera: sheet.object('Camera', {
    position: point(0, 1, 1.3),
    target: point(0, 0.86, 0),
    fov: n(28, 10, 70, 0.1),
    /** how much of the scene, in metres across, has to stay in view on a narrow screen */
    frame: n(0.4, 0.05, 3),
  }),
  pot: sheet.object('Pot', {
    position: point(0, 0.742, 0),
    flip: n(0, 0, 360, 1),
    spin: n(1, 0, 1),
  }),
  fire: sheet.object('Fire', {
    heat: n(0, 0, 1),
    door: n(0, 0, 130, 1),
    shimmer: n(0, 0, 1),
    room: n(1, 0, 2),
  }),
};

/** Loads the editor. Only ever called in development with ?studio in the address. */
export async function openStudio() {
  if (process.env.NODE_ENV !== 'development') return;
  const { default: studio } = await import('@theatre/studio');
  studio.initialize();
}
