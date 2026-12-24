import { Quaternion, Vector3, type Camera } from 'three';
import { cue } from '../cues';
import { approach, clamp } from '../math';
import { bodies } from './bodies';
import { clearSpot, surfaceBelow } from './surfaces';

export type Mode = 'rest' | 'carry' | 'fall' | 'hold' | 'return';

const UP = new Vector3(0, 1, 0);
const goalTurn = new Quaternion();
const spare = new Quaternion();
const axis = new Vector3();
const point = new Vector3();
const forward = new Vector3();

/** Something that can be moved about, picked up and put down. Its position is the middle of its base. */
export class Body {
  mode: Mode = 'rest';
  position = new Vector3();
  /** where it stands, or stood before it was picked up */
  spot = new Vector3();
  goal = new Vector3();
  orientation = new Quaternion();
  /** height above whatever is underneath, for its shadow */
  lift = 0;
  private standing = new Quaternion();
  private speed = new Vector3();
  private lean = new Vector3();
  private leanSpeed = new Vector3();
  private bounced = 0;

  constructor(
    readonly id: string,
    readonly kind: string,
    readonly radius: number,
    readonly height: number,
    home: Vector3,
    turn: number,
    /** kept pots stay in their places, so they can be picked up but not carried off */
    readonly fixed = false,
  ) {
    this.position.copy(home);
    this.spot.copy(home);
    this.standing.setFromAxisAngle(UP, turn);
    this.orientation.copy(this.standing);
  }

  carry() {
    this.mode = 'carry';
    this.goal.copy(this.position);
    this.speed.set(0, 0, 0);
    cue('lift', 0.5, this.kind);
  }

  drop() {
    this.mode = 'fall';
    this.bounced = 0;
    this.speed.set(0, 0, 0);
  }

  /** A small jump on the spot, to show it has been noticed. */
  hop() {
    if (this.mode !== 'rest') return;
    this.position.y += 0.001;
    this.drop();
    this.speed.y = 0.55;
    cue('lift', 0.6, this.kind);
  }

  hold() {
    if (this.mode === 'rest') this.spot.copy(this.position);
    this.mode = 'hold';
    cue('lift', 1, this.kind);
  }

  putBack() {
    this.mode = 'return';
  }

  /** Turns it in the hand, as seen from the camera. */
  roll(dx: number, dy: number, camera: Camera) {
    this.orientation.premultiply(spare.setFromAxisAngle(UP, dx));
    axis.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this.orientation.premultiply(spare.setFromAxisAngle(axis, dy)).normalize();
  }

  /** Turns it on the spot. */
  spin(angle: number) {
    this.standing.premultiply(spare.setFromAxisAngle(UP, angle));
    if (this.mode === 'rest') this.orientation.copy(this.standing);
  }

  others() {
    const near = [];
    for (const b of bodies.values()) {
      if (b !== this && (b.mode === 'rest' || b.mode === 'hold' || b.mode === 'return') && Math.abs(b.spot.y - this.goal.y) < 0.02) {
        near.push({ x: b.spot.x, z: b.spot.z, r: b.radius });
      }
    }
    return near;
  }

  step(dt: number, camera: Camera) {
    if (this.mode === 'rest') return;
    const { position, speed } = this;
    if (this.mode === 'carry') {
      const k = 1 - Math.exp(-dt * 13);
      point.copy(this.goal).sub(position).multiplyScalar(k);
      position.add(point);
      // it swings back a little from the way it is being pulled
      const pull = 1 / Math.max(dt, 1e-3);
      this.lean.x = approach(this.lean.x, clamp(point.z * pull * -0.12, -0.35, 0.35), 8, dt);
      this.lean.z = approach(this.lean.z, clamp(point.x * pull * 0.12, -0.35, 0.35), 8, dt);
      this.tilt();
      this.lift = position.y - surfaceBelow(position.x, position.y, position.z).y;
      return;
    }
    if (this.mode === 'fall') {
      const surface = surfaceBelow(position.x, position.y, position.z);
      if (!this.bounced) {
        this.goal.set(position.x, surface.y, position.z);
        clearSpot(surface, this.goal, this.radius, this.others());
      }
      position.x = approach(position.x, this.goal.x, 12, dt);
      position.z = approach(position.z, this.goal.z, 12, dt);
      speed.y -= 9.8 * dt;
      position.y += speed.y * dt;
      if (position.y <= this.goal.y) {
        const hit = -speed.y;
        position.y = this.goal.y;
        if (this.bounced < 2 && hit > 0.25) {
          cue(hit > 2 ? 'thud' : 'set', clamp(hit / 3, 0.15, 1), this.kind);
          speed.y = hit * 0.16;
          this.leanSpeed.set((Math.random() - 0.5) * hit * 1.6, 0, (Math.random() - 0.5) * hit * 1.6);
        } else speed.y = 0;
        this.bounced++;
      }
      // rocks on its foot until it settles
      this.leanSpeed.x += (-this.lean.x * 420 - this.leanSpeed.x * 15) * Math.min(dt, 0.02);
      this.leanSpeed.z += (-this.lean.z * 420 - this.leanSpeed.z * 15) * Math.min(dt, 0.02);
      this.lean.x += this.leanSpeed.x * Math.min(dt, 0.02);
      this.lean.z += this.leanSpeed.z * Math.min(dt, 0.02);
      this.tilt();
      this.lift = position.y - this.goal.y;
      const still = Math.abs(this.lean.x) + Math.abs(this.lean.z) + (Math.abs(this.leanSpeed.x) + Math.abs(this.leanSpeed.z)) * 0.05 < 0.004;
      const there = Math.hypot(position.x - this.goal.x, position.z - this.goal.z) < 0.001;
      if (this.bounced && speed.y === 0 && still && there) this.settle(this.goal);
      return;
    }
    if (this.mode === 'hold') {
      const size = Math.max(this.height, this.radius * 2);
      camera.getWorldDirection(forward);
      const tall = Math.tan(((camera as Camera & { fov: number }).fov * Math.PI) / 360);
      const narrow = Math.min(1, (camera as Camera & { aspect: number }).aspect * 1.15);
      point.copy(camera.position).addScaledVector(forward, clamp((size * 0.92) / (tall * narrow), 0.22, 1.5));
      axis.set(0, this.height / 2, 0).applyQuaternion(this.orientation);
      point.sub(axis);
      position.lerp(point, 1 - Math.exp(-dt * 7));
      this.lift = 1;
      return;
    }
    // on its way back, over the top of whatever is in between
    const far = Math.hypot(position.x - this.spot.x, position.z - this.spot.z);
    point.copy(this.spot);
    point.y += Math.min(0.12, far * 0.6);
    position.lerp(point, 1 - Math.exp(-dt * 7));
    this.orientation.slerp(goalTurn.copy(this.standing), 1 - Math.exp(-dt * 8));
    this.lift = position.y - this.spot.y;
    if (far < 0.004 && this.lift < 0.004) {
      cue('set', 0.3, this.kind);
      this.settle(this.spot);
    }
  }

  settle(at: Vector3) {
    this.position.copy(at);
    this.spot.copy(at);
    this.orientation.copy(this.standing);
    this.lean.set(0, 0, 0);
    this.leanSpeed.set(0, 0, 0);
    this.lift = 0;
    this.mode = 'rest';
  }

  /** Makes room when something else has been put in its place. */
  shuffle() {
    if (this.mode !== 'rest' || this.fixed) return;
    this.goal.copy(this.spot);
    clearSpot(surfaceBelow(this.spot.x, this.spot.y, this.spot.z), this.goal, this.radius, this.others());
    if (this.goal.distanceTo(this.spot) > 0.002) this.settle(this.goal);
  }

  private tilt() {
    const l = Math.hypot(this.lean.x, this.lean.z);
    this.orientation.copy(this.standing);
    if (l > 1e-4) this.orientation.premultiply(spare.setFromAxisAngle(axis.set(this.lean.x / l, 0, this.lean.z / l), l));
  }
}
