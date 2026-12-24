/**
 * Where things stand in the studio. Metres, x right, y up, z towards the viewer.
 * These mirror the numbers in assets/blender/studio.py.
 */
export const WHEEL = { top: 0.74, radius: 0.15, pan: 0.6905, deck: 0.6845 } as const;

export const WINDOW = { x0: -1.15, x1: -0.05, y0: 0.92, y1: 2.22, z: -2.21 } as const;

/** The way the last sun travels through the window. */
export const SUN = [0.2755, -0.2847, 0.9182] as const;

export const CROCK = { x: -0.86, z: 0.05, level: 0.665, rim: 0.724, radius: 0.169, depth: 0.185 } as const;

/** The fired cups that show what each glaze does, on the glaze bench beside the bucket. */
export const SAMPLES: [number, number, number][] = [
  [-0.588, 0.4615, -0.15],
  [-0.572, 0.4615, -0.062],
  [-0.562, 0.4615, 0.028],
];

export const KILN = {
  x: 1.1,
  front: -0.95,
  back: -1.8,
  half: 0.25,
  foot: 0.42,
  spring: 0.8,
  peepY: 0.64,
  peepR: 0.03,
  doorFront: -0.876,
  shelfY: 0.5,
  potZ: -1.4,
} as const;

export const SHELF = { x: 1.85, wall: 1.997, boards: [1.38, 1.02, 1.74], perBoard: 5, z0: -0.38, step: 0.29 } as const;

export const SHELF_SLOTS = SHELF.boards.length * SHELF.perBoard;

/** The middle of the middle board fills first, then outwards, then the other boards. */
export function slotPosition(slot: number, out: { x: number; y: number; z: number }) {
  const board = Math.floor(slot / SHELF.perBoard) % SHELF.boards.length;
  const n = slot % SHELF.perBoard;
  const column = 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2);
  out.x = SHELF.x;
  out.y = SHELF.boards[board];
  out.z = SHELF.z0 + column * SHELF.step;
  return out;
}
