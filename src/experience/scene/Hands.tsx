import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Box3, Plane, Raycaster, Vector2, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { Place } from '../camera/places';
import { PLACES } from '../camera/places';
import { GLAZE_LIST, GLAZES } from '../clay/glazes';
import { MARK, track } from '../camera/timeline';
import { KILN, WHEEL } from '../layout';
import { live } from '../live';
import { clamp, smoothstep } from '../math';
import { choose, cutThrough, getSession, go, liftFromGlaze, pickGlaze, pickUp, pushDoor, putBack, sampleId } from '../session';
import { bodies } from '../things/bodies';
import type { Body } from '../things/Body';
import { NAMES } from '../things/names';
import { reachAlong, solidDistance } from '../things/surfaces';

/** How far from the clay a press still counts, metres. Fingers are wide. */
const REACH = 0.045;
export const WIRE_FROM = -0.17;
const WIRE_TRAVEL = 0.36;
/** A press that moves less than this, in pixels, is a tap. */
const TAP = 7;

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));

/** Parts of the room that can be walked over to. */
const SPOTS: { place: Place; box: Box3 }[] = [
  { place: 'wheel', box: box(-0.42, 0.1, -0.4, 0.62, 0.95, 0.4) },
  { place: 'glaze', box: box(-1.16, 0.3, -0.18, -0.52, 0.74, 0.28) },
  { place: 'kiln', box: box(0.58, 0, -2, 1.62, 1.42, -0.86) },
  { place: 'shelf', box: box(1.7, 0.95, -0.6, 2.05, 2.1, 1) },
  { place: 'rack', box: box(-2.05, 0.4, -1.55, -1.66, 1.8, 0.55) },
  { place: 'window', box: box(-1.2, 0.88, -2.3, 0, 2.25, -1.9) },
];
const DOOR = box(KILN.x - 0.3, KILN.foot, -0.95, KILN.x + 0.3, 1.1, -0.85);

type Grip = 'clay' | 'wire' | 'dip' | 'turn' | 'look' | 'carry' | 'roll';

const sampleOf = (body: Body) => GLAZE_LIST.find((g) => body.id === sampleId(g));

/** Turns the pointer, the wheel and the arrow keys into work on the pot or a look around the room. */
export function Hands() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const canvas = gl.domElement;
    const hint = document.getElementById('hint');
    const caster = new Raycaster();
    const at = new Vector2();
    const plane = new Plane();
    const facing = new Vector3();
    const right = new Vector3();
    const hit = new Vector3();
    const centre = new Vector3();
    const fingers = new Map<number, { x: number; y: number }>();
    let grip: Grip | null = null;
    let owner = -1;
    let carried: Body | null = null;
    let under: { body: Body } | { place: Place } | { door: true } | null = null;
    let carryDistance = 1;
    let travelled = 0;
    let dipStart = 0;
    let dipFrom = 0;
    let lastX = 0;
    let lastY = 0;
    let lastTime = 0;
    let pinch = 0;
    let lastRoll = 0;
    let walkedIn = false;
    let arrived = 0;

    const aim = (x: number, y: number) => {
      const b = canvas.getBoundingClientRect();
      at.set(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2);
      caster.setFromCamera(at, camera);
    };
    /** Where the pointer lands on the upright plane through (x, z) that faces the camera. */
    const project = (event: PointerEvent, x: number, z: number) => {
      aim(event.clientX, event.clientY);
      camera.getWorldDirection(facing).setY(0).normalize();
      right.set(-facing.z, 0, facing.x);
      plane.setFromNormalAndCoplanarPoint(facing, centre.set(x, 0, z));
      return caster.ray.intersectPlane(plane, hit) !== null;
    };
    const overClay = (event: PointerEvent) => {
      if (!project(event, 0, 0)) return false;
      const x = hit.dot(right);
      const y = hit.y - WHEEL.top;
      const clay = live.clay;
      return y > -0.03 && y < clay.height + REACH && Math.abs(x) < clay.radiusAt(y / clay.height) + REACH;
    };
    const near = (event: PointerEvent, x: number, y: number, z: number, wide: number, tall: number) =>
      project(event, x, z) && Math.abs(hit.dot(right) - (x * right.x + z * right.z)) < wide && Math.abs(hit.y - y) < tall;

    /** What the pointer is over, nearest first: a loose thing, the kiln door, or somewhere to go. */
    const find = (event: PointerEvent): typeof under => {
      aim(event.clientX, event.clientY);
      const { place, stage } = getSession();
      const wall = solidDistance(caster.ray);
      let best: Body | null = null;
      let least = Infinity;
      const handles: Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData.body) handles.push(o);
      });
      for (const o of handles) {
        const body = bodies.get(o.userData.body as string);
        if (!body) continue;
        centre.copy(body.position).setY(body.position.y + body.height / 2);
        const size = Math.max(body.height / 2, body.radius);
        const gap = caster.ray.distanceToPoint(centre);
        const away = centre.distanceTo(caster.ray.origin);
        // small things get a little extra room for a fingertip
        const slack = event.pointerType === 'mouse' ? 0.004 : 0.012 * away;
        if (gap > size * 1.5 + slack || away - size > least) continue;
        const direct = caster.intersectObject(o, true)[0]?.distance;
        const d = direct ?? (gap < Math.min(size, body.radius) * 0.8 + slack ? away : Infinity);
        if (d < least && d < wall + 0.03) {
          least = d;
          best = body;
        }
      }
      if (best) return { body: best };
      const doorAt = caster.ray.intersectBox(DOOR, hit);
      if (doorAt && place === 'kiln' && stage !== 'fire') return { door: true };
      let spot: Place | null = null;
      least = Infinity;
      for (const s of SPOTS) {
        if (s.box.containsPoint(caster.ray.origin)) continue;
        const point = caster.ray.intersectBox(s.box, hit);
        const d = point ? point.distanceTo(caster.ray.origin) : Infinity;
        if (d < least) {
          least = d;
          spot = s.place;
        }
      }
      if (!spot || spot === place) return null;
      const work = stage === 'throw' || stage === 'cut' ? 'wheel' : stage === 'dip' ? 'glaze' : stage === 'shelf' ? 'shelf' : null;
      return place === null && spot === work ? null : { place: spot };
    };

    const say = (event: PointerEvent, text: string) => {
      if (!hint) return;
      hint.textContent = text;
      hint.dataset.on = text ? 'yes' : '';
      hint.style.transform = `translate(${event.clientX + 16}px, ${event.clientY + 18}px)`;
    };
    const describe = (what: typeof under) => {
      if (!what) return '';
      if ('door' in what) return live.doorGoal > 1 ? 'Close the kiln' : 'Open the kiln';
      if ('place' in what) return PLACES[what.place].name;
      const sample = sampleOf(what.body);
      if (sample) return GLAZES[sample].name;
      return what.body.fixed ? 'Your pot' : (NAMES[what.body.kind]?.name ?? '');
    };

    const drawWire = (event: PointerEvent) => {
      if (!project(event, 0, 0)) return;
      const along = clamp((hit.dot(right) - WIRE_FROM) / WIRE_TRAVEL, 0, 1);
      // the wire only moves when the hand is on it
      if (along > live.wire && along - live.wire < 0.35) live.wire = along;
      const r = live.clay.rings[0];
      live.cut = smoothstep(-r, r, WIRE_FROM + live.wire * WIRE_TRAVEL);
      if (live.wire > 0.93) {
        live.wire = 1;
        live.cut = 1;
        grip = null;
        void cutThrough();
      }
    };

    /** Lets go of whatever is being done, without finishing it. */
    const release = () => {
      if (grip === 'clay') live.clay.release();
      if (grip === 'carry') carried?.drop();
      if (grip === 'dip') live.dipGoal = 0;
      grip = null;
      carried = null;
    };

    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      // focus stays with the page, so the arrow keys keep working
      (document.activeElement as HTMLElement | null)?.blur?.();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      if (fingers.size === 2) {
        release();
        const [a, b] = [...fingers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        under = null;
        return;
      }
      if (fingers.size > 2 || grip) return;
      const { stage, moving, place, held, chosen } = getSession();
      if (stage === 'loading') return;
      say(event, '');
      owner = event.pointerId;
      travelled = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = event.timeStamp;
      live.look.yawSpeed = live.look.pitchSpeed = 0;
      under = null;
      if (held) {
        const what = find(event);
        const body = bodies.get(held);
        grip = what && 'body' in what && what.body === body ? 'roll' : 'look';
        under = null;
        // a press beside it puts it back, unless it turns out to be a drag
        if (grip === 'look' && body && near(event, body.position.x, body.position.y + body.height / 2, body.position.z, body.radius * 2, body.height)) grip = 'roll';
        return;
      }
      if (!moving && place === null) {
        if (stage === 'throw' && overClay(event)) {
          live.clay.press(hit.dot(right), clamp(hit.y - WHEEL.top, 0, live.clay.height));
          grip = 'clay';
        } else if (stage === 'cut' && near(event, 0, WHEEL.top + 0.03, 0, 0.3, 0.13)) {
          grip = 'wire';
          drawWire(event);
        } else if (stage === 'dip') {
          const p = track.pot.value.position;
          under = find(event);
          const cup = under && 'body' in under && sampleOf(under.body);
          if (!cup && near(event, p.x, p.y, p.z, 0.24, 0.32)) {
            dipFrom = hit.y;
            dipStart = live.dipGoal;
            grip = 'dip';
          }
        }
      }
      if (!grip) {
        under = moving ? null : find(event);
        grip = 'look';
        if (under && 'body' in under) {
          const body = under.body;
          if (body.fixed) {
            const at = getSession().stage === 'shelf' && place === null && body.id === `pot:${chosen}`;
            if (at) {
              grip = 'turn';
              live.turnSpeed = 0;
            }
          } else {
            carried = body;
            carryDistance = body.position.distanceTo(camera.position);
          }
        }
      }
      canvas.style.cursor = 'grabbing';
    };

    const move = (event: PointerEvent) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) {
        if (event.pointerType !== 'mouse') return;
        const { stage, moving, place, held } = getSession();
        if (stage === 'loading') return;
        const working = !moving && place === null && !held;
        if (working && ((stage === 'throw' && overClay(event)) || (stage === 'cut' && near(event, 0, WHEEL.top + 0.03, 0, 0.3, 0.13)))) {
          canvas.style.cursor = 'grab';
          say(event, '');
          return;
        }
        const what = moving || held ? null : find(event);
        const label = describe(what);
        canvas.style.cursor = what ? ('body' in what ? 'grab' : 'pointer') : 'default';
        say(event, stage === 'door' && what && 'place' in what ? '' : label);
        return;
      }
      if (fingers.size === 2) {
        finger.x = event.clientX;
        finger.y = event.clientY;
        const [a, b] = [...fingers.values()];
        const spread = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && spread > 0) zoom(-Math.log(spread / pinch) * 1.2);
        pinch = spread;
        return;
      }
      if (event.pointerId !== owner || !grip) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      const dt = Math.max(1, event.timeStamp - lastTime) / 1000;
      travelled += Math.abs(dx) + Math.abs(dy);
      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = event.timeStamp;
      finger.x = event.clientX;
      finger.y = event.clientY;
      if (grip === 'clay') {
        if (project(event, 0, 0)) live.clay.drag(hit.dot(right), hit.y - WHEEL.top);
      } else if (grip === 'wire') {
        drawWire(event);
      } else if (grip === 'dip') {
        const p = track.pot.value.position;
        if (project(event, p.x, p.z)) live.dipGoal = Math.max(0, dipStart + (dipFrom - hit.y) * 1.3);
      } else if (grip === 'turn') {
        const body = bodies.get(`pot:${getSession().chosen}`);
        body?.spin(dx * 0.009);
        live.turnSpeed = clamp((dx * 0.009) / dt, -9, 9);
      } else if (grip === 'roll') {
        const held = getSession().held;
        if (held) bodies.get(held)?.roll(dx * 0.011, dy * 0.011, camera);
      } else if (grip === 'carry' && carried) {
        carryTo(event);
      } else if (grip === 'look') {
        if (carried && travelled > TAP) {
          grip = 'carry';
          carried.carry();
          carryTo(event);
          return;
        }
        if (getSession().held) return;
        turnHead(-dx, dy, dt, event.pointerType !== 'mouse');
      }
    };

    const carryTo = (event: PointerEvent) => {
      if (!carried) return;
      aim(event.clientX, event.clientY);
      const resting = reachAlong(caster.ray, carryDistance, carried.goal);
      carried.goal.y += resting ? 0.035 : -carried.height * 0.4;
      if (carried.goal.y < 0) carried.goal.y = 0;
    };

    const turnHead = (dx: number, dy: number, dt: number, touch: boolean) => {
      const { stage } = getSession();
      const look = live.look;
      const scale = 0.0042 * (touch ? 1.25 : 1);
      look.yawGoal += dx * scale;
      look.yawSpeed = clamp((dx * scale) / dt, -4, 4) * 0.5;
      if (stage === 'door' && touch) {
        // on a phone, swiping up walks in
        live.walk = clamp(live.walk - dy * 0.012, 0, MARK.wheel);
        return;
      }
      look.pitchGoal += dy * scale * 0.8;
      look.pitchSpeed = clamp((dy * scale) / dt, -3, 3) * 0.4;
    };

    const zoom = (amount: number) => {
      const { stage, moving } = getSession();
      if (stage === 'loading' || moving) return;
      if (stage === 'door') live.walk = clamp(live.walk - amount * 3.4, 0, MARK.wheel);
      else live.look.zoomGoal += amount;
    };

    const up = (event: PointerEvent) => {
      const had = fingers.delete(event.pointerId);
      if (!had) return;
      if (fingers.size) {
        pinch = 0;
        owner = -1;
        return;
      }
      if (event.pointerId !== owner) {
        owner = -1;
        return;
      }
      owner = -1;
      canvas.style.cursor = 'default';
      const { stage, held } = getSession();
      const tapped = travelled < TAP && event.type === 'pointerup';
      const was = grip;
      grip = null;
      if (was === 'clay') live.clay.release();
      if (was === 'dip') {
        if (live.deepest > 0.018) void liftFromGlaze();
        else live.dipGoal = 0;
      }
      if (was === 'turn' && event.timeStamp - lastTime > 80) live.turnSpeed = 0;
      if (was === 'look' && event.timeStamp - lastTime > 80) live.look.yawSpeed = live.look.pitchSpeed = 0;
      if (was === 'carry') carried?.drop();
      carried = null;
      if (!tapped) return;
      if (held) {
        if (was === 'look') putBack();
        return;
      }
      if (!under) return;
      if ('body' in under) {
        const id = under.body.id;
        const sample = sampleOf(under.body);
        const kept = under.body.fixed && !sample ? Number(id.slice(4)) : null;
        // the first tap on a kept pot walks up to it, the next picks it up
        if (kept !== null && stage === 'shelf' && (getSession().chosen !== kept || getSession().place !== null)) choose(kept);
        else if (sample) pickGlaze(sample);
        else pickUp(id);
      } else if ('door' in under) pushDoor();
      else if (stage !== 'door') go(under.place);
    };

    const roll = (event: WheelEvent) => {
      event.preventDefault();
      // the scroll that walked in should not go on to push the camera into the clay
      const running = event.timeStamp - lastRoll < 400;
      lastRoll = event.timeStamp;
      const { stage, moving } = getSession();
      if (stage === 'door' || (walkedIn && moving)) {
        walkedIn = true;
        arrived = 0;
      } else if (walkedIn) {
        arrived ||= event.timeStamp;
        if (running || event.timeStamp - arrived < 1200) return;
        walkedIn = false;
      }
      const lines = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 400 : 1;
      zoom(clamp(event.deltaY * lines, -160, 160) * (event.ctrlKey ? 0.006 : 0.0014));
    };

    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        putBack();
        return;
      }
      const target = event.target as HTMLElement;
      if (target !== document.body && target.getAttribute('role') === 'application') return;
      const step = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] }[event.key];
      if (step) {
        event.preventDefault();
        turnHead(step[0], step[1], 1, false);
      } else if (event.key === '+' || event.key === '=') zoom(-0.15);
      else if (event.key === '-') zoom(0.15);
    };
    const leave = () => {
      if (hint) hint.dataset.on = '';
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('wheel', roll, { passive: false });
    addEventListener('keydown', key);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', roll);
      removeEventListener('keydown', key);
    };
  }, [gl, camera, scene]);

  return null;
}
