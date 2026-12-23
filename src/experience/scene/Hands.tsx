import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { track } from '../camera/timeline';
import { WHEEL } from '../layout';
import { live } from '../live';
import { clamp, smoothstep } from '../math';
import { cutThrough, getSession, liftFromGlaze } from '../session';

/** How far from the clay a press still counts, metres. Fingers are wide. */
const REACH = 0.045;
export const WIRE_FROM = -0.17;
const WIRE_TRAVEL = 0.36;

/** Turns pointer movement on the canvas into work on the pot. */
export function Hands() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const canvas = gl.domElement;
    const ray = new Raycaster();
    const at = new Vector2();
    const plane = new Plane();
    const facing = new Vector3();
    const right = new Vector3();
    const hit = new Vector3();
    const centre = new Vector3();
    let held: number | null = null;
    let dipStart = 0;
    let dipFrom = 0;
    let lastX = 0;
    let lastTime = 0;

    /** Where the pointer lands on the upright plane through (x, z) that faces the camera. */
    const project = (event: PointerEvent, x: number, z: number) => {
      const box = canvas.getBoundingClientRect();
      at.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
      ray.setFromCamera(at, camera);
      camera.getWorldDirection(facing).setY(0).normalize();
      right.set(-facing.z, 0, facing.x);
      plane.setFromNormalAndCoplanarPoint(facing, centre.set(x, 0, z));
      if (!ray.ray.intersectPlane(plane, hit)) return false;
      return true;
    };
    const overClay = (event: PointerEvent) => {
      if (!project(event, 0, 0)) return false;
      const x = hit.dot(right);
      const y = hit.y - WHEEL.top;
      const clay = live.clay;
      return y > -0.03 && y < clay.height + REACH && Math.abs(x) < clay.radiusAt(y / clay.height) + REACH;
    };
    const drawWire = (event: PointerEvent) => {
      if (!project(event, 0, 0)) return;
      const along = clamp((hit.x - WIRE_FROM) / WIRE_TRAVEL, 0, 1);
      // the wire only moves when the hand is on it
      if (along > live.wire && along - live.wire < 0.35) live.wire = along;
      const r = live.clay.rings[0];
      live.cut = smoothstep(-r, r, WIRE_FROM + live.wire * WIRE_TRAVEL);
      if (live.wire > 0.93) {
        live.wire = 1;
        live.cut = 1;
        held = null;
        void cutThrough();
      }
    };

    const down = (event: PointerEvent) => {
      if (held !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
      const { stage, moving } = getSession();
      if (moving && stage !== 'shelf') return;
      if (stage === 'throw') {
        if (!overClay(event)) return;
        live.clay.press(hit.dot(right), clamp(hit.y - WHEEL.top, 0, live.clay.height));
      } else if (stage === 'cut') {
        drawWire(event);
      } else if (stage === 'dip') {
        const p = track.pot.value.position;
        if (!project(event, p.x, p.z)) return;
        dipFrom = hit.y;
        dipStart = live.dipGoal;
      } else if (stage === 'shelf') {
        lastX = event.clientX;
        lastTime = event.timeStamp;
        live.turnSpeed = 0;
      } else return;
      held = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
    };

    const move = (event: PointerEvent) => {
      const { stage, moving } = getSession();
      if (held === null) {
        if (event.pointerType !== 'mouse') return;
        const usable = !moving && ((stage === 'throw' && overClay(event)) || stage === 'cut' || stage === 'dip' || stage === 'shelf');
        canvas.style.cursor = usable ? 'grab' : '';
        return;
      }
      if (event.pointerId !== held) return;
      if (stage === 'throw') {
        if (project(event, 0, 0)) live.clay.drag(hit.dot(right), hit.y - WHEEL.top);
      } else if (stage === 'cut') {
        drawWire(event);
      } else if (stage === 'dip') {
        const p = track.pot.value.position;
        if (project(event, p.x, p.z)) live.dipGoal = Math.max(0, dipStart + (dipFrom - hit.y) * 1.3);
      } else if (stage === 'shelf') {
        const turn = (event.clientX - lastX) * 0.009;
        const dt = Math.max(1, event.timeStamp - lastTime) / 1000;
        live.turn += turn;
        live.turnSpeed = clamp(turn / dt, -9, 9);
        lastX = event.clientX;
        lastTime = event.timeStamp;
      }
    };

    const up = (event: PointerEvent) => {
      if (event.pointerId !== held) return;
      held = null;
      canvas.style.cursor = '';
      const { stage } = getSession();
      if (stage === 'throw') live.clay.release();
      if (stage === 'dip') {
        if (live.deepest > 0.018) void liftFromGlaze();
        else live.dipGoal = 0;
      }
      if (stage === 'shelf' && event.timeStamp - lastTime > 80) live.turnSpeed = 0;
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
  }, [gl, camera]);

  return null;
}
