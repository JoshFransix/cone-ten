import { Box3, Ray, Vector3 } from 'three';
import { CROCK, SHELF, WHEEL } from '../layout';

type Circle = { x: number; z: number; r: number };
type Rect = { x0: number; x1: number; z0: number; z1: number };

type Surface = Rect & { y: number; circles?: Circle[]; rects?: Rect[] };

/** Every flat top something can be put down on. */
export const SURFACES: Surface[] = [
  { x0: -0.44, x1: 0.64, z0: -0.41, z1: 0.41, y: WHEEL.deck, circles: [{ x: 0, z: 0, r: 0.295 }] },
  { x0: -1.22, x1: -0.5, z0: -0.2, z1: 0.3, y: 0.4615, circles: [{ x: CROCK.x, z: CROCK.z, r: 0.192 }] },
  { x0: -1.2, x1: 0.0, z0: -2.17, z1: -1.905, y: 0.9225 },
  ...[0.62, 1.05, 1.48].map((y) => ({ x0: -1.98, x1: -1.68, z0: -1.52, z1: 0.52, y })),
  ...SHELF.boards.map((y) => ({ x0: 1.72, x1: 1.99, z0: -0.55, z1: 0.95, y })),
  {
    x0: -1.95,
    x1: 1.95,
    z0: -1.95,
    z1: 3.3,
    y: 0,
    circles: [{ x: 0, z: 0, r: 0.375 }],
    rects: [
      { x0: 0.56, x1: 1.95, z0: -2, z1: -0.85 },
      { x0: -0.42, x1: 0.56, z0: -2, z1: -1.42 },
      { x0: -2, x1: -1.66, z0: -1.5, z1: 0.5 },
      { x0: -0.24, x1: 0.36, z0: 2.9, z1: 3.4 },
      { x0: -2, x1: -1.56, z0: 3.1, z1: 3.4 },
    ],
  },
];

const inside = (s: Rect, x: number, z: number) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1;

/** The first thing under a point. There is always the floor. */
export function surfaceBelow(x: number, y: number, z: number): Surface {
  let best = SURFACES[SURFACES.length - 1];
  for (const s of SURFACES) if (s.y <= y + 0.03 && s.y > best.y && inside(s, x, z)) best = s;
  return best;
}

/** Nudges a spot until it is on the surface and clear of everything standing there. */
export function clearSpot(surface: Surface, spot: Vector3, radius: number, others: Circle[]) {
  const reach = Math.min(radius, (surface.x1 - surface.x0) / 2 - 0.01, (surface.z1 - surface.z0) / 2 - 0.01) * 0.8;
  const circles = surface.circles ? others.concat(surface.circles) : others;
  for (let pass = 0; pass < 14; pass++) {
    let clear = true;
    for (const c of circles) {
      const dx = spot.x - c.x;
      const dz = spot.z - c.z;
      const gap = c.r + radius + 0.003;
      const d = Math.hypot(dx, dz);
      if (d >= gap) continue;
      clear = false;
      // straight on top gives no way out, so pick one
      const nx = d > 1e-4 ? dx / d : 0;
      const nz = d > 1e-4 ? dz / d : 1;
      spot.x = c.x + nx * gap;
      spot.z = c.z + nz * gap;
    }
    for (const q of surface.rects ?? []) {
      const west = spot.x + radius - q.x0;
      const east = q.x1 - (spot.x - radius);
      const north = spot.z + radius - q.z0;
      const south = q.z1 - (spot.z - radius);
      const least = Math.min(west, east, north, south);
      if (least <= 0) continue;
      clear = false;
      if (least === south) spot.z += south;
      else if (least === west) spot.x -= west;
      else if (least === east) spot.x += east;
      else spot.z -= north;
    }
    spot.x = Math.min(surface.x1 - reach, Math.max(surface.x0 + reach, spot.x));
    spot.z = Math.min(surface.z1 - reach, Math.max(surface.z0 + reach, spot.z));
    if (clear) break;
  }
  spot.y = surface.y;
}

/** Solid parts of the room that hide what is behind them. */
const SOLID = [
  new Box3(new Vector3(-0.42, 0.56, -0.41), new Vector3(0.62, 0.682, 0.41)),
  new Box3(new Vector3(-1.2, 0.42, -0.2), new Vector3(-0.52, 0.458, 0.3)),
  new Box3(new Vector3(-1.03, 0.46, -0.12), new Vector3(-0.69, 0.7, 0.22)),
  new Box3(new Vector3(0.6, 0, -1.95), new Vector3(1.6, 1.36, -0.88)),
];
const scratch = new Vector3();

export function solidDistance(ray: Ray) {
  let best = Infinity;
  for (const box of SOLID) {
    if (box.containsPoint(ray.origin)) continue;
    const at = ray.intersectBox(box, scratch);
    if (at) best = Math.min(best, at.distanceTo(ray.origin));
  }
  return best;
}

/** Where a carried thing should hover: over the nearest surface the ray meets, or in the air at arm's length. */
export function reachAlong(ray: Ray, distance: number, out: Vector3) {
  let best = Infinity;
  for (const s of SURFACES) {
    if (ray.direction.y > -0.02 || ray.origin.y < s.y) continue;
    const t = (s.y - ray.origin.y) / ray.direction.y;
    if (t < best && inside(s, ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t)) best = t;
  }
  // things stay near the hand unless a surface is close to where they were
  const t = best < distance * 1.9 ? best : distance;
  out.copy(ray.direction).multiplyScalar(t).add(ray.origin);
  out.x = Math.min(1.9, Math.max(-1.9, out.x));
  out.y = Math.min(2.4, Math.max(0, out.y));
  out.z = Math.min(3.25, Math.max(-2.14, out.z));
  if (out.z < -1.93 && (out.x < -1.12 || out.x > -0.08 || out.y < 0.92)) out.z = -1.93;
  return best < distance * 1.9;
}
