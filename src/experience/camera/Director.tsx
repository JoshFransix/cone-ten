import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Box3, MathUtils, PerspectiveCamera, Ray, Vector3 } from 'three';
import { slotPosition, SHELF_SLOTS } from '../layout';
import { live } from '../live';
import { approach, clamp, smoothstep } from '../math';
import { getSession, onShelf, sitDown } from '../session';
import { PLACES, workPlace } from './places';
import { MARK, track } from './timeline';

const GLIDE = 2;
export const EXPOSURE = 1.5;
/** The camera stays inside this, and out of the kiln. */
const ROOM = new Box3(new Vector3(-1.62, 0.22, -1.86), new Vector3(1.8, 2.5, 3.2));
const KILN_BODY = new Box3(new Vector3(0.5, -1, -2.2), new Vector3(1.7, 1.5, -0.8));
const EYE_LOW = 0.12;
const EYE_HIGH = 1.62;

const ray = new Ray();
const reach = new Vector3();

/** How far from `target` along `offset` the camera can go before it meets a wall. */
function clearance(target: Vector3, offset: Vector3) {
  let t = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = offset[axis];
    if (d > 1e-5) t = Math.min(t, Math.max(0, (ROOM.max[axis] - target[axis]) / d));
    else if (d < -1e-5) t = Math.min(t, Math.max(0, (ROOM.min[axis] - target[axis]) / d));
  }
  if (!KILN_BODY.containsPoint(target)) {
    const length = offset.length();
    ray.origin.copy(target);
    ray.direction.copy(offset).divideScalar(length || 1);
    const hit = ray.intersectBox(KILN_BODY, reach);
    if (hit) t = Math.min(t, hit.distanceTo(target) / (length || 1));
  }
  return t;
}

/** Reads the authored sequence each frame, adds the visitor's own looking about, and runs the fire. */
export function Director() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const memory = useRef({
    last: 0,
    shot: '',
    blend: 1,
    position: new Vector3(),
    target: new Vector3(),
    offset: new Vector3(),
    /** the last view actually shown, to glide away from */
    shownPosition: new Vector3(0, 1.4, 3),
    shownTarget: new Vector3(0, 1, 0),
    shownFov: 38,
    fromPosition: new Vector3(),
    fromTarget: new Vector3(),
    fromFov: 38,
    focus: new Vector3(),
    focused: false,
    eye: 1,
    scratch: new Vector3(),
  });

  useEffect(() => {
    if (!matchMedia('(pointer: fine)').matches) return;
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / innerHeight) * 2 - 1;
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 20);
    const m = memory.current;
    const session = getSession();
    const { stage, place, moving, fresh } = session;
    const look = live.look;

    // walking in from the door is the opening shot, moved by hand
    if (stage === 'door') {
      const here = track.sequence.position;
      const next = approach(here, live.walk, 3, dt);
      if (Math.abs(next - here) > 0.0004) track.sequence.position = next;
      if (next > MARK.wheel - 0.5) void sitDown();
    }

    const now = track.sequence.position;
    const cam = track.camera.value;
    const fire = track.fire.value;

    // a new shot: glide from whatever is on screen, looking straight at it again
    const shot = place ?? (moving ? 'moving' : `work ${stage === 'shelf' ? 'shelf' : workPlace(stage)}`);
    const jumped = Math.abs(now - m.last) > 0.6;
    const wandered = shot !== m.shot && (place !== null || m.shot in PLACES || Math.abs(look.yaw) + Math.abs(look.pitch) + Math.abs(look.zoom) > 0.02);
    if (jumped || wandered) {
      m.fromPosition.copy(m.shownPosition);
      m.fromTarget.copy(m.shownTarget);
      m.fromFov = m.shownFov;
      m.blend = 0;
      look.yaw = look.pitch = look.zoom = look.yawGoal = look.pitchGoal = look.zoomGoal = look.yawSpeed = look.pitchSpeed = 0;
    }
    m.shot = shot;
    m.last = now;
    m.blend = Math.min(1, m.blend + dt / GLIDE);

    let fov: number = cam.fov;
    let frame: number = cam.frame;
    let swing = 9;
    m.position.set(cam.position.x, cam.position.y, cam.position.z);
    m.target.set(cam.target.x, cam.target.y, cam.target.z);

    // at the shelf the authored shot slides along to the chosen pot
    if (stage === 'shelf') {
      const pots = onShelf(session.pots);
      const at = pots.findIndex((p) => p.id === session.chosen);
      if (at >= 0) {
        const first = Math.max(0, session.pots.length - SHELF_SLOTS);
        const slot = slotPosition((first + at) % SHELF_SLOTS, m.scratch);
        m.scratch.set(0, slot.y + pots[at].height * 0.5 - 1.49, slot.z - 0.2);
        if (m.focused) {
          m.focus.x = approach(m.focus.x, m.scratch.x, 3.2, dt);
          m.focus.y = approach(m.focus.y, m.scratch.y, 3.2, dt);
          m.focus.z = approach(m.focus.z, m.scratch.z, 3.2, dt);
        } else m.focus.copy(m.scratch);
        m.focused = true;
      }
      swing = 1.15;
    } else m.focused = false;
    const shelfward = smoothstep(MARK.swap - 0.6, MARK.shelf, now) * (1 - smoothstep(MARK.shelf, MARK.shelf + 1.8, now));
    m.position.addScaledVector(m.focus, shelfward);
    m.target.addScaledVector(m.focus, shelfward);

    if (place) {
      const p = PLACES[place];
      m.position.set(...p.position);
      m.target.set(...p.target);
      fov = p.fov;
      frame = p.frame;
      swing = p.swing;
    }
    // hands are busy, so only a glance either way
    if (stage === 'cut' && !place) swing = 0.7;
    if (stage === 'fire' && !place) swing = 0.3;

    // on a narrow screen, step back until the framed width fits
    m.offset.subVectors(m.position, m.target);
    const halfWidth = Math.tan(MathUtils.degToRad(fov / 2)) * camera.aspect;
    m.offset.multiplyScalar(Math.max(1, frame / 2 / (halfWidth * m.offset.length())));

    // the visitor's own looking about: turn, tilt and lean in
    look.yawGoal = clamp(look.yawGoal + look.yawSpeed * dt, -swing, swing);
    look.pitchGoal += look.pitchSpeed * dt;
    look.yawSpeed = approach(look.yawSpeed, 0, 3.2, dt);
    look.pitchSpeed = approach(look.pitchSpeed, 0, 3.2, dt);
    const length = m.offset.length();
    const flat = Math.atan2(m.offset.x, m.offset.z);
    const rise = Math.asin(clamp(m.offset.y / length, -1, 1));
    const tight = stage === 'fire' && !place;
    look.pitchGoal = clamp(look.pitchGoal, tight ? -0.12 : EYE_LOW - Math.max(rise, EYE_LOW) - 0.1, tight ? 0.2 : EYE_HIGH - 0.35 - rise);
    look.zoomGoal = clamp(look.zoomGoal, tight ? -0.12 : -0.95, tight ? 0.3 : 0.75);
    look.yaw = approach(look.yaw, look.yawGoal, 9, dt);
    look.pitch = approach(look.pitch, look.pitchGoal, 9, dt);
    look.zoom = approach(look.zoom, look.zoomGoal, 7, dt);
    const r = length * Math.exp(look.zoom);
    const pitch = rise + look.pitch;
    const yaw = flat + look.yaw;
    m.offset.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(r);
    if (Math.abs(look.yaw) + Math.abs(look.pitch) + Math.abs(look.zoom) > 0.001 || place) m.offset.multiplyScalar(clearance(m.target, m.offset));
    m.position.addVectors(m.target, m.offset);
    m.position.z = Math.min(m.position.z, 3.3);

    if (m.blend < 1) {
      const k = MathUtils.smootherstep(m.blend, 0, 1);
      m.position.lerpVectors(m.fromPosition, m.position, k);
      m.target.lerpVectors(m.fromTarget, m.target, k);
      fov = MathUtils.lerp(m.fromFov, fov, k);
    }
    m.shownPosition.copy(m.position);
    m.shownTarget.copy(m.target);
    m.shownFov = fov;

    // a little give when the mouse moves
    camera.position.copy(m.position);
    const p = pointer.current;
    const closeness = clamp(m.position.distanceTo(m.target) / 1.3, 0.05, 1.2);
    p.sx = approach(p.sx, p.x, 2.2, dt);
    p.sy = approach(p.sy, p.y, 2.2, dt);
    m.scratch.subVectors(m.target, m.position).normalize().cross(camera.up);
    camera.position.addScaledVector(m.scratch, p.sx * 0.028 * closeness);
    camera.position.y -= p.sy * 0.016 * closeness;

    camera.fov = fov;
    // leave room for the words: beside them on a wide screen, above them on a tall one
    const { width, height } = state.size;
    const wide = clamp((camera.aspect - 0.9) / 0.5, 0, 1);
    camera.setViewOffset(width, height, -0.1 * wide * width, 0.1 * (1 - wide) * height, width, height);
    camera.lookAt(m.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // the eye opens up slowly in a dark corner, and shuts down again for the fire
    const eye = place ? MathUtils.lerp(PLACES[place].eye, 1, clamp(live.heat * 2, 0, 1)) : 1;
    m.eye = approach(m.eye, eye, 1.8, dt);
    state.gl.toneMappingExposure = EXPOSURE * m.eye;

    // fire
    const arriving = stage === 'shelf' && moving && fresh !== null;
    live.heat = stage === 'fire' || arriving ? fire.heat : approach(live.heat, 0, stage === 'shelf' ? 0.17 : 2, dt);
    if (live.heat < 0.004) live.heat = 0;
    if (stage === 'fire' || arriving) {
      live.door = fire.door;
      live.doorGoal = 0;
    } else {
      live.door = approach(live.door, live.doorGoal, 2.6, dt);
    }
    live.shimmer = stage === 'fire' ? fire.shimmer : approach(live.shimmer, 0, 2, dt);
    live.room = stage === 'fire' ? fire.room : approach(live.room, 1, 2, dt);
    const hush = session.held ? 0.5 : 1;
    live.backdrop = approach(live.backdrop, live.room * hush, 4, dt);
    if (stage === 'fire') live.melt = Math.max(live.melt, smoothstep(0.5, 0.95, live.heat));
    // glaze shrinks more than clay, so the cracks open as it cools
    live.crackle = stage === 'shelf' ? 1 - smoothstep(0.02, 0.34, live.heat) : 0;
  });

  return null;
}
