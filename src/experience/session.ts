import { useSyncExternalStore } from 'react';
import { workPlace, type Place } from './camera/places';
import { MARK, track } from './camera/timeline';
import { cue } from './cues';
import { SHELF_SLOTS } from './layout';
import { clearPot, live } from './live';
import { bodies } from './things/bodies';
import { breakPot, describe, keepPot, loadPots, type KeptPot } from './shelfStore';

export type Stage = 'loading' | 'door' | 'throw' | 'cut' | 'dip' | 'fire' | 'shelf';

export type Session = {
  stage: Stage;
  /** true while the camera is on its way and the visitor has nothing to do yet */
  moving: boolean;
  pots: KeptPot[];
  /** id of the pot being looked at on the shelf */
  chosen: number | null;
  /** id of the pot that has just come out of the fire */
  fresh: number | null;
  seed: number;
  /** where the visitor has wandered to, or null while they stand at the work */
  place: Place | null;
  /** the thing in their hand */
  held: string | null;
  /** false when the browser refused to store the shelf */
  saved: boolean;
};

let session: Session = {
  stage: 'loading',
  moving: false,
  pots: [],
  chosen: null,
  fresh: null,
  seed: Math.random(),
  place: null,
  held: null,
  saved: true,
};
const listeners = new Set<() => void>();

function set(patch: Partial<Session>) {
  session = { ...session, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const getSession = () => session;

export function useSession<T>(pick: (s: Session) => T): T {
  return useSyncExternalStore(subscribe, () => pick(session), () => pick(session));
}

const play = (from: number, to: number, rate = 1) => track.sequence.play({ range: [from, to], rate });

/** The pots with a place on the boards. Older ones stay saved but wait in the back. */
export const onShelf = (pots: KeptPot[]) => pots.slice(-SHELF_SLOTS);

export async function ready() {
  await track.project.ready;
  track.sequence.position = MARK.door;
  let pots: KeptPot[] = [];
  let saved = true;
  try {
    pots = await loadPots();
  } catch {
    saved = false;
  }
  set({ stage: 'door', pots, saved, chosen: pots.at(-1)?.id ?? null });
}

export async function sitDown() {
  if (session.moving) return;
  putBack();
  const from = Math.min(track.sequence.position, MARK.wheel - 0.6);
  set({ stage: 'throw', moving: true, place: null });
  await play(from, MARK.wheel);
  set({ moving: false });
}

export function startAgain() {
  clearPot();
}

export async function reachForWire() {
  if (session.stage !== 'throw' || session.moving) return;
  live.clay.release();
  set({ stage: 'cut', moving: true, place: null });
  await play(MARK.wheel, MARK.wire);
  live.wire = 0;
  set({ moving: false });
}

/** Called once the wire has gone all the way through. */
export async function cutThrough() {
  if (session.stage !== 'cut' || session.moving) return;
  cue('cut');
  set({ stage: 'dip', moving: true, place: null });
  await play(MARK.wire, MARK.crock);
  set({ moving: false });
}

export async function liftFromGlaze() {
  if (session.stage !== 'dip' || session.moving) return;
  live.dipGoal = 0;
  set({ stage: 'fire', moving: true, place: null });
  await play(MARK.crock, MARK.glazed);
  await play(MARK.glazed, MARK.loaded);
  await play(MARK.loaded, MARK.peak);
  await play(MARK.peak, MARK.opened);
  await play(MARK.opened, MARK.swap);
  const kept = describe(live.clay.snapshot(), session.seed, live.glazeLine);
  let id = -Date.now();
  let saved = session.saved;
  try {
    id = await keepPot(kept);
  } catch {
    saved = false;
  }
  live.turnSpeed = 0;
  set({ stage: 'shelf', pots: [...session.pots, { ...kept, id }], chosen: id, fresh: id, saved });
  await play(MARK.swap, MARK.shelf);
  set({ moving: false });
}

export async function visitShelf() {
  if (session.moving || !session.pots.length) return;
  putBack();
  set({ stage: 'shelf', fresh: null, moving: true, place: null, chosen: session.pots.at(-1)!.id });
  track.sequence.position = MARK.shelf;
  await new Promise((done) => setTimeout(done, 1600));
  set({ moving: false });
}

export function choose(id: number) {
  if (session.stage !== 'shelf') return;
  live.turnSpeed = 0;
  set({ chosen: id, place: null });
}

export function chooseNext(step: number) {
  const pots = onShelf(session.pots);
  const at = pots.findIndex((p) => p.id === session.chosen);
  const next = pots[(at + step + pots.length) % pots.length];
  if (next) choose(next.id);
}

export async function smash(id: number) {
  cue('smash');
  putBack();
  const pots = session.pots.filter((p) => p.id !== id);
  set({ pots, chosen: pots.at(-1)?.id ?? null, fresh: session.fresh === id ? null : session.fresh });
  try {
    await breakPot(id);
  } catch {
    set({ saved: false });
  }
  if (!pots.length) await makeAnother();
}

export async function makeAnother() {
  if (session.moving) return;
  putBack();
  clearPot();
  set({ stage: 'throw', moving: true, place: null, fresh: null, seed: Math.random() });
  await play(MARK.shelf, MARK.back);
  track.sequence.position = MARK.wheel;
  set({ moving: false });
}

/** Walks over to part of the studio. Going back to where the work is picks the work up again. */
export function go(place: Place) {
  if (session.moving || session.stage === 'loading' || session.stage === 'door') return;
  putBack();
  const atWork = workPlace(session.stage) === place;
  // the shelf has two views, one pot close up and the whole wall
  const next = atWork && !(place === 'shelf' && session.place === null) ? null : place;
  if (next !== session.place) set({ place: next });
}

export function pickUp(id: string) {
  const body = bodies.get(id);
  if (!body || session.moving) return;
  putBack();
  body.hold();
  set({ held: id });
}

export function putBack() {
  if (!session.held) return;
  bodies.get(session.held)?.putBack();
  set({ held: null });
}

export function pushDoor() {
  if (session.stage === 'fire' || session.moving) return;
  live.doorGoal = live.doorGoal > 1 ? 0 : 112;
  cue('door');
}
