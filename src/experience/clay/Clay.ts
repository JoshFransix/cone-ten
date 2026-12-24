import { clamp, smoothstep } from '../math';

export const RINGS = 64;

const START_HEIGHT = 0.078;
const START_RADIUS = 0.064;
export const MAX_HEIGHT = 0.27;
export const MIN_HEIGHT = 0.04;
const MIN_RADIUS = 0.013;
const MAX_RADIUS = 0.122;
const MIN_WALL = 0.0058;
const FLOOR = 0.0085;
const STIFFNESS = 150;
const DAMPING = 21;

type Grip = {
  kind: 'wall' | 'mouth';
  side: number;
  t: number;
  x0: number;
  y0: number;
  radius0: number;
  height0: number;
  depth0: number;
  x: number;
  y: number;
};

export type PotShape = {
  /** outer radius at each ring, foot to rim, metres */
  rings: Float32Array;
  height: number;
  wall: number;
  depth: number;
  mouth: number;
};

/**
 * A lump of clay on a turning wheel.
 *
 * The outer wall is a stack of rings, each on its own spring. The amount of clay
 * never changes, so the wall gets thinner as the pot gets taller or wider, and
 * when the wall can't get any thinner the pot has to narrow instead.
 */
export class Clay implements PotShape {
  rings = new Float32Array(RINGS);
  height = START_HEIGHT;
  wall = 0.02;
  /** how far down the hollow goes, 0 to 1 */
  depth = 0;
  /** how far the hollow has opened towards the wall, 0 to 1 */
  mouth = 0;

  /** how fast the clay is being moved right now, 0 to 1 */
  work = 0;
  /** how far off centre the pot is running, metres at the rim */
  wobble = 0;
  touchY = 0;
  touching = 0;
  /** goes up whenever the shape changes, so the mesh knows to rebuild */
  revision = 0;

  private targets = new Float32Array(RINGS);
  private speeds = new Float32Array(RINGS);
  private heightGoal = START_HEIGHT;
  private heightSpeed = 0;
  private depthGoal = 0;
  private mouthGoal = 0;
  private wobbleSpeed = 0;
  private volume = 0;
  private grip: Grip | null = null;

  constructor() {
    this.reset();
  }

  reset() {
    for (let i = 0; i < RINGS; i++) {
      const t = i / (RINGS - 1);
      const r = START_RADIUS * (1.06 - 0.16 * t - 0.26 * Math.pow(t, 5));
      this.rings[i] = this.targets[i] = r;
      this.speeds[i] = 0;
    }
    this.height = this.heightGoal = START_HEIGHT;
    this.depth = this.depthGoal = 0;
    this.mouth = this.mouthGoal = 0;
    this.heightSpeed = this.wobble = this.wobbleSpeed = this.work = this.touching = 0;
    this.wall = 0.02;
    this.grip = null;
    this.volume = this.volumeAt(0.02);
    this.revision++;
  }

  radiusAt(t: number) {
    const f = clamp(t, 0, 1) * (RINGS - 1);
    const i = Math.min(RINGS - 2, Math.floor(f));
    return this.rings[i] + (this.rings[i + 1] - this.rings[i]) * (f - i);
  }

  get widest() {
    let w = 0;
    for (let i = 0; i < RINGS; i++) w = Math.max(w, this.rings[i]);
    return w;
  }

  /** x and y are on the upright plane through the axis that faces the viewer. */
  press(x: number, y: number) {
    const t = clamp(y / this.height, 0.02, 1);
    const top = this.radiusAt(1);
    const mouth = y > this.height * 0.9 && Math.abs(x) < top * 0.72;
    this.grip = {
      kind: mouth ? 'mouth' : 'wall',
      side: x < 0 ? -1 : 1,
      t: mouth ? 1 : t,
      x0: x,
      y0: y,
      x,
      y,
      radius0: this.radiusAt(mouth ? 1 : t),
      height0: this.height,
      depth0: this.depth,
    };
  }

  drag(x: number, y: number) {
    if (!this.grip) return;
    this.grip.x = x;
    this.grip.y = y;
  }

  release() {
    this.grip = null;
  }

  /** The same moves in small steps, for the keyboard. */
  nudge(t: number, outward: number, upward: number) {
    this.shape(t, clamp(this.radiusAt(t) + outward, MIN_RADIUS, MAX_RADIUS), 1);
    this.heightGoal = clamp(this.heightGoal + upward, MIN_HEIGHT, MAX_HEIGHT);
    this.touchY = t * this.height;
    this.touching = 1;
    this.work = Math.min(1, this.work + 0.4);
  }

  step(dt: number) {
    const g = this.grip;
    let effort = 0;
    if (g) {
      const dx = g.x - g.x0;
      const dy = g.y - g.y0;
      if (g.kind === 'wall') {
        const goal = clamp(g.radius0 + dx * g.side, MIN_RADIUS, MAX_RADIUS);
        const before = this.targets[Math.round(g.t * (RINGS - 1))];
        this.shape(g.t, goal, 1 - Math.exp(-dt * 7));
        const lift = clamp(g.height0 + dy / Math.max(g.t, 0.5), MIN_HEIGHT, MAX_HEIGHT);
        const rate = 1 - Math.exp(-dt * 5);
        effort = Math.abs(goal - before) * 14 + Math.abs(lift - this.heightGoal) * 9;
        this.heightGoal += (lift - this.heightGoal) * rate;
        this.touchY = g.t * this.height;
      } else {
        const deeper = clamp(g.depth0 - dy / Math.max(this.height, 0.06), 0, 1);
        const wider = clamp(g.radius0 + Math.abs(dx) * Math.sign(Math.abs(g.x) - Math.abs(g.x0) || 1), MIN_RADIUS, MAX_RADIUS);
        const rate = 1 - Math.exp(-dt * 5);
        effort = Math.abs(deeper - this.depthGoal) * 1.2 + Math.abs(wider - this.targets[RINGS - 1]) * 10;
        this.depthGoal = Math.max(this.depthGoal, this.depthGoal + (deeper - this.depthGoal) * rate);
        this.mouthGoal = Math.max(this.mouthGoal, Math.min(1, this.depthGoal * 1.5));
        this.shape(1, wider, rate);
        this.touchY = this.height;
      }
    }
    this.work += (Math.min(1, effort) - this.work) * (1 - Math.exp(-dt * 8));
    this.touching += ((g ? 1 : 0) - this.touching) * (1 - Math.exp(-dt * 9));

    // pulling the wall up opens the pot as it goes
    const pulled = smoothstep(START_HEIGHT * 1.04, START_HEIGHT * 1.9, this.heightGoal);
    this.depthGoal = Math.max(this.depthGoal, pulled);
    this.mouthGoal = Math.max(this.mouthGoal, pulled);

    let moving = this.work > 0.002 || this.touching > 0.002;
    const ease = 1 - Math.exp(-dt * 6);
    this.depth += (this.depthGoal - this.depth) * ease;
    this.mouth += (this.mouthGoal - this.mouth) * ease;
    moving ||= Math.abs(this.depthGoal - this.depth) + Math.abs(this.mouthGoal - this.mouth) > 1e-4;

    this.heightSpeed += ((this.heightGoal - this.height) * STIFFNESS - this.heightSpeed * DAMPING) * dt;
    this.height += this.heightSpeed * dt;
    moving ||= Math.abs(this.heightSpeed) > 1e-5;
    for (let i = 0; i < RINGS; i++) {
      this.speeds[i] += ((this.targets[i] - this.rings[i]) * STIFFNESS - this.speeds[i] * DAMPING) * dt;
      this.rings[i] += this.speeds[i] * dt;
      moving ||= Math.abs(this.speeds[i]) > 1e-5;
    }
    this.balance(dt);

    // rough handling knocks it off centre, the wheel slowly brings it back
    const knock = Math.max(0, this.work - 0.45) * 0.006 * (this.height / 0.15);
    this.wobbleSpeed += ((knock - this.wobble) * 60 - this.wobbleSpeed * 7) * dt;
    this.wobble += this.wobbleSpeed * dt;

    if (moving) this.revision++;
  }

  snapshot(): PotShape {
    return {
      rings: this.rings.slice(),
      height: this.height,
      wall: this.wall,
      depth: this.depth,
      mouth: this.mouth,
    };
  }

  /** Moves the wall towards `goal` at height t, carrying its neighbours along. */
  private shape(t: number, goal: number, rate: number) {
    const targets = this.targets;
    const delta = (goal - targets[Math.round(t * (RINGS - 1))]) * rate;
    const reach = t > 0.85 ? 0.17 : 0.135;
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1);
      const d = (u - t) / reach;
      // the foot is stuck to the wheel and gives less
      const give = 0.35 + 0.65 * smoothstep(0, 0.16, u);
      targets[i] = clamp(targets[i] + delta * Math.exp(-0.5 * d * d) * (t < 0.12 ? 1 : give), MIN_RADIUS, MAX_RADIUS);
    }
    // clay won't hold a shelf, so the wall can only lean so far
    const lean = (this.height / (RINGS - 1)) * 1.9;
    const at = Math.round(t * (RINGS - 1));
    for (let i = at + 1; i < RINGS; i++) targets[i] = clamp(targets[i], targets[i - 1] - lean, targets[i - 1] + lean);
    for (let i = at - 1; i >= 0; i--) targets[i] = clamp(targets[i], targets[i + 1] - lean, targets[i + 1] + lean);
    let last = targets[0];
    for (let i = 1; i < RINGS - 1; i++) {
      const here = targets[i];
      targets[i] = here + (last + targets[i + 1] - 2 * here) * 0.2 * rate;
      last = here;
    }
  }

  private volumeAt(wall: number) {
    const floor = Math.max(FLOOR, this.height * (1 - this.depth));
    const dy = this.height / (RINGS - 1);
    let sum = 0;
    for (let i = 0; i < RINGS; i++) {
      const r = this.rings[i];
      let area = r * r;
      const y = i * dy;
      if (y > floor) {
        const inner = Math.max(0, r - wallAt(wall, i / (RINGS - 1))) * this.mouth;
        area -= inner * inner;
      }
      sum += area;
    }
    return sum * dy * Math.PI;
  }

  /** Finds the wall that uses exactly the clay there is, then corrects the width if none does. */
  private balance(dt: number) {
    let lo = MIN_WALL;
    let hi = 0.06;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (this.volumeAt(mid) > this.volume) hi = mid;
      else lo = mid;
    }
    this.wall = (lo + hi) / 2;
    const ratio = this.volume / this.volumeAt(this.wall);
    if (Math.abs(ratio - 1) > 0.01) {
      const k = 1 + (clamp(Math.sqrt(ratio), 0.8, 1.25) - 1) * (1 - Math.exp(-dt * 10));
      for (let i = 0; i < RINGS; i++) {
        this.targets[i] = clamp(this.targets[i] * k, MIN_RADIUS, MAX_RADIUS);
        this.rings[i] *= k;
      }
      this.revision++;
    }
  }
}

/** Walls are left heavier at the foot than at the rim. */
export function wallAt(wall: number, t: number) {
  return wall * (1.3 - 0.42 * t);
}

export const FLOOR_THICKNESS = FLOOR;
