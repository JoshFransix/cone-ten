import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { slotPosition, SHELF_SLOTS } from '../layout';
import { live } from '../live';
import { approach, clamp, smoothstep } from '../math';
import { getSession, onShelf } from '../session';
import { MARK, track } from './timeline';

const CUT_BLEND = 2.4;

/** Reads the authored sequence each frame and sets the camera and the fire from it. */
export function Director() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const memory = useRef({
    last: 0,
    blend: 1,
    position: new Vector3(),
    target: new Vector3(),
    fromPosition: new Vector3(),
    fromTarget: new Vector3(),
    focus: new Vector3(),
    focused: false,
    away: new Vector3(),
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
    const now = track.sequence.position;
    const cam = track.camera.value;
    const fire = track.fire.value;

    // when the sequence jumps, glide from wherever the camera was
    if (Math.abs(now - m.last) > 0.6) {
      m.fromPosition.copy(m.position);
      m.fromTarget.copy(m.target);
      m.blend = 0;
    }
    m.last = now;
    m.blend = Math.min(1, m.blend + dt / CUT_BLEND);

    m.position.set(cam.position.x, cam.position.y, cam.position.z);
    m.target.set(cam.target.x, cam.target.y, cam.target.z);

    // at the shelf the authored shot slides along to the chosen pot
    if (session.stage === 'shelf') {
      const pots = onShelf(session.pots);
      const at = pots.findIndex((p) => p.id === session.chosen);
      if (at >= 0) {
        const first = Math.max(0, session.pots.length - SHELF_SLOTS);
        const slot = slotPosition((first + at) % SHELF_SLOTS, m.away);
        m.away.set(0, slot.y + pots[at].height * 0.5 - 1.49, slot.z - 0.2);
        if (m.focused) {
          m.focus.x = approach(m.focus.x, m.away.x, 3.2, dt);
          m.focus.y = approach(m.focus.y, m.away.y, 3.2, dt);
          m.focus.z = approach(m.focus.z, m.away.z, 3.2, dt);
        } else m.focus.copy(m.away);
        m.focused = true;
      }
    } else m.focused = false;
    const shelfward = smoothstep(MARK.swap - 0.6, MARK.shelf, now) * (1 - smoothstep(MARK.shelf, MARK.shelf + 1.8, now));
    m.position.addScaledVector(m.focus, shelfward);
    m.target.addScaledVector(m.focus, shelfward);

    if (m.blend < 1) {
      const k = MathUtils.smootherstep(m.blend, 0, 1);
      m.position.lerpVectors(m.fromPosition, m.position, k);
      m.target.lerpVectors(m.fromTarget, m.target, k);
    }

    // on a narrow screen, step back until the framed width fits
    const halfWidth = Math.tan(MathUtils.degToRad(cam.fov / 2)) * camera.aspect;
    const distance = m.position.distanceTo(m.target);
    const back = Math.max(1, cam.frame / 2 / (halfWidth * distance));
    camera.position.copy(m.target).addScaledVector(m.away.subVectors(m.position, m.target), back);
    camera.position.z = Math.min(camera.position.z, 3.3);

    // a little give when the mouse moves
    const p = pointer.current;
    const closeness = clamp(distance / 1.3, 0.05, 1.2);
    p.sx = approach(p.sx, p.x, 2.2, dt);
    p.sy = approach(p.sy, p.y, 2.2, dt);
    m.away.crossVectors(m.away.subVectors(m.target, camera.position).normalize(), camera.up);
    camera.position.addScaledVector(m.away, p.sx * 0.028 * closeness);
    camera.position.y -= p.sy * 0.016 * closeness;

    camera.fov = cam.fov;
    // leave room for the words: beside them on a wide screen, above them on a tall one
    const { width, height } = state.size;
    const wide = clamp((camera.aspect - 0.9) / 0.5, 0, 1);
    camera.setViewOffset(width, height, -0.1 * wide * width, 0.1 * (1 - wide) * height, width, height);
    camera.lookAt(m.target);
    camera.updateProjectionMatrix();

    // fire
    const { stage, fresh, moving } = session;
    const glowing = stage === 'fire' || (stage === 'shelf' && moving && fresh !== null);
    live.heat = glowing ? fire.heat : approach(live.heat, 0, stage === 'shelf' ? 0.17 : 2, dt);
    if (live.heat < 0.004) live.heat = 0;
    live.door = stage === 'fire' || (stage === 'shelf' && moving && fresh !== null) ? fire.door : Math.min(live.door, fire.door);
    live.shimmer = stage === 'fire' ? fire.shimmer : approach(live.shimmer, 0, 2, dt);
    live.room = stage === 'fire' ? fire.room : approach(live.room, 1, 2, dt);
    if (stage === 'fire') live.melt = Math.max(live.melt, smoothstep(0.5, 0.95, live.heat));
    // glaze shrinks more than clay, so the cracks open as it cools
    live.crackle = stage === 'shelf' ? 1 - smoothstep(0.02, 0.34, live.heat) : 0;

    if (Math.abs(live.turnSpeed) > 0.001) {
      live.turn += live.turnSpeed * dt;
      live.turnSpeed = approach(live.turnSpeed, 0, 2.4, dt);
    }
  });

  return null;
}
