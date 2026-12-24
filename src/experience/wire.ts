import { Vector3 } from 'three';
import { live } from './live';

/** The wire lies at an angle to the view, so both ends can be seen. */
export const WIRE_TURN = 0.42;
const NORMAL = { x: Math.cos(WIRE_TURN), z: -Math.sin(WIRE_TURN) };

/**
 * Where the wire has got to, as something turning with the wheel sees it: the
 * way it is moving in x and y, and how far along that way it is in z.
 */
export function cutLine(spin: number, out = new Vector3()) {
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  return out.set(NORMAL.x * c + NORMAL.z * s, -NORMAL.x * s + NORMAL.z * c, live.wire >= 1 ? 1 : wireAt(live.wire) * NORMAL.x);
}

const FROM = -0.17;
const TRAVEL = 0.36;

/** Metres right of the middle of the wheel, for a pull that runs from 0 to 1. */
export const wireAt = (pull: number) => FROM + pull * TRAVEL;
export const pullAt = (x: number) => Math.min(1, Math.max(0, (x - FROM) / TRAVEL));
