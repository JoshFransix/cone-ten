import { useSyncExternalStore } from 'react';
import { MARK, track } from './camera/timeline';
import { SHELF_SLOTS } from './layout';
import { clearPot, live } from './live';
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
  set({ stage: 'throw', moving: true });
  await play(MARK.door, MARK.wheel);
  set({ moving: false });
}

export function startAgain() {
  clearPot();
}

export async function reachForWire() {
  if (session.stage !== 'throw' || session.moving) return;
  live.clay.release();
  set({ stage: 'cut', moving: true });
  await play(MARK.wheel, MARK.wire);
  live.wire = 0;
  set({ moving: false });
}

/** Called once the wire has gone all the way through. */
export async function cutThrough() {
  if (session.stage !== 'cut' || session.moving) return;
  set({ stage: 'dip', moving: true });
  await play(MARK.wire, MARK.crock);
  set({ moving: false });
}

export async function liftFromGlaze() {
  if (session.stage !== 'dip' || session.moving) return;
  live.dipGoal = 0;
  set({ stage: 'fire', moving: true });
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
  set({ stage: 'shelf', fresh: null, moving: true, chosen: session.pots.at(-1)!.id });
  await play(MARK.swap, MARK.shelf);
  set({ moving: false });
}

export function choose(id: number) {
  if (session.stage !== 'shelf' || session.chosen === id) return;
  live.turnSpeed = 0;
  set({ chosen: id });
}

export function chooseNext(step: number) {
  const pots = onShelf(session.pots);
  const at = pots.findIndex((p) => p.id === session.chosen);
  const next = pots[(at + step + pots.length) % pots.length];
  if (next) choose(next.id);
}

export async function smash(id: number) {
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
  clearPot();
  set({ stage: 'throw', moving: true, fresh: null, seed: Math.random() });
  await play(MARK.shelf, MARK.back);
  track.sequence.position = MARK.wheel;
  set({ moving: false });
}
