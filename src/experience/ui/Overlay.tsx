'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PLACE_LIST, PLACES, workPlace, type Place } from '../camera/places';
import { live } from '../live';
import { setSound } from '../sound/Sound';
import things from '../things.json';
import { NAMES } from '../things/names';
import {
  chooseNext,
  cutThrough,
  go,
  liftFromGlaze,
  makeAnother,
  onShelf,
  pickUp,
  pushDoor,
  putBack,
  reachForWire,
  sitDown,
  smash,
  startAgain,
  useSession,
  visitShelf,
  type Stage,
} from '../session';

const cm = (metres: number) => (metres * 100).toFixed(1);

/** Writes changing numbers straight to the page, without a React render for each. */
function useReadout(write: (el: HTMLElement) => void) {
  const ref = useRef<HTMLParagraphElement>(null);
  const latest = useRef(write);
  useEffect(() => {
    latest.current = write;
  });
  useEffect(() => {
    const id = setInterval(() => ref.current && latest.current(ref.current), 90);
    return () => clearInterval(id);
  }, []);
  return ref;
}

function Measure() {
  const ref = useReadout((el) => {
    const c = live.clay;
    el.textContent = `${cm(c.height)} cm tall, ${cm(c.widest * 2)} cm wide`;
  });
  return <p className="readout" ref={ref} />;
}

function Temperature() {
  const ref = useReadout((el) => {
    el.textContent = live.heat < 0.004 ? 'Into the kiln' : `${Math.round((20 + live.heat * 1270) / 5) * 5} °C`;
  });
  return <p className="temperature" ref={ref} />;
}

function ClayByKeyboard() {
  const [at, setAt] = useState(0.6);
  const press = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.006 : 0.003;
    const c = live.clay;
    if (e.key === 'ArrowUp') c.nudge(at, 0, step * 1.6);
    else if (e.key === 'ArrowDown') c.nudge(at, 0, -step * 1.6);
    else if (e.key === 'ArrowLeft') c.nudge(at, -step, 0);
    else if (e.key === 'ArrowRight') c.nudge(at, step, 0);
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      const next = Math.min(1, Math.max(0.1, at + (e.key === 'PageUp' ? 0.1 : -0.1)));
      setAt(next);
      c.nudge(next, 0, 0);
    } else return;
    e.preventDefault();
  };
  return (
    <div className="keys" role="application" tabIndex={0} aria-label="Shape the clay with the keyboard" onKeyDown={press}>
      Up and down change the height. Left and right squeeze or widen. Page Up and Page Down move your hands.
    </div>
  );
}

function Shelf() {
  const pots = useSession((s) => s.pots);
  const chosen = useSession((s) => s.chosen);
  const fresh = useSession((s) => s.fresh);
  const saved = useSession((s) => s.saved);
  const moving = useSession((s) => s.moving);
  const [asked, setAsked] = useState<number | null>(null);
  const number = pots.findIndex((p) => p.id === chosen) + 1;
  const pot = pots[number - 1];
  if (!pot) return null;
  const made = new Date(pot.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <h2>{fresh === pot.id ? 'Out of the fire' : `Pot no. ${number}`}</h2>
      <p>
        {fresh === pot.id ? `Pot no. ${number}. ` : ''}Ash glaze, {cm(pot.height)} cm tall, made {made}. Drag it to turn it, or tap it to pick it up.
        {saved ? '' : ' This browser would not save it, so it will be gone when you leave.'}
      </p>
      <div className="actions">
        <button type="button" className="main" onClick={() => void makeAnother()} disabled={moving}>
          Make another
        </button>
        {onShelf(pots).length > 1 ? (
          <>
            <button type="button" onClick={() => chooseNext(-1)}>
              Previous
            </button>
            <button type="button" onClick={() => chooseNext(1)}>
              Next
            </button>
          </>
        ) : null}
        <button type="button" disabled={moving} onClick={() => pickUp(`pot:${pot.id}`)}>
          Pick it up
        </button>
        <button
          type="button"
          disabled={moving}
          onBlur={() => setAsked(null)}
          onClick={() => {
            if (asked === pot.id) void smash(pot.id);
            setAsked(asked === pot.id ? null : pot.id);
          }}
        >
          {asked === pot.id ? 'Yes, break it' : 'Break it'}
        </button>
      </div>
    </>
  );
}

function Step({ stage }: { stage: Stage }) {
  const moving = useSession((s) => s.moving);
  switch (stage) {
    case 'throw':
      return (
        <>
          <h2>Press the clay and drag</h2>
          <p>Pull up to raise the wall. Push in or draw out to shape it. Press the top and drag down to hollow it. Drag anywhere else to look around.</p>
          <Measure />
          <ClayByKeyboard />
          <div className="actions">
            <button type="button" className="main" onClick={() => void reachForWire()} disabled={moving}>
              It is done
            </button>
            <button type="button" onClick={startAgain} disabled={moving}>
              New lump
            </button>
          </div>
        </>
      );
    case 'cut':
      return (
        <>
          <h2>Draw the wire under it</h2>
          <p>Drag from left to right in one pull.</p>
          <div className="actions">
            <button
              type="button"
              disabled={moving}
              onClick={() => {
                live.wire = 1;
                live.cut = 1;
                void cutThrough();
              }}
            >
              Cut it for me
            </button>
          </div>
        </>
      );
    case 'dip':
      return (
        <>
          <h2>{moving ? 'To the glaze' : 'Drag down to dip it'}</h2>
          <p>However deep you go is where the glaze will stop. It runs a little further in the fire.</p>
          <div className="actions">
            <button
              type="button"
              disabled={moving}
              onClick={() => {
                live.dipGoal = 0.1 + live.clay.height * 0.72;
                setTimeout(() => void liftFromGlaze(), 1400);
              }}
            >
              Dip it for me
            </button>
          </div>
        </>
      );
    case 'fire':
      return (
        <>
          <Temperature />
          <p>Nothing to do now but watch the peephole.</p>
        </>
      );
    case 'shelf':
      return <Shelf />;
    default:
      return null;
  }
}

function Welcome({ progress, still, onOpenAnyway }: { progress: number; still: boolean; onOpenAnyway: () => void }) {
  const stage = useSession((s) => s.stage);
  const count = useSession((s) => s.pots.length);
  return (
    <>
      <h1>Cone Ten</h1>
      <p className="lead">One lump of clay, one wheel and the last hour of light. Throw a pot, glaze it, fire it and put it on the shelf.</p>
      {still ? null : (
        <p className="aside">
          <span className="mouse">Drag to look around, scroll to walk in. Most things can be picked up.</span>
          <span className="finger">Drag to look around, swipe up to walk in. Most things can be picked up.</span>
        </p>
      )}
      <div className="actions">
        {still ? (
          <button type="button" className="main" onClick={onOpenAnyway}>
            Open the studio with movement
          </button>
        ) : stage === 'loading' ? (
          <p className="loading" role="status">
            Opening the studio, {Math.round(progress * 100)}%
          </p>
        ) : (
          <>
            <button type="button" className="main" onClick={() => void sitDown()}>
              Sit down at the wheel
            </button>
            {count > 0 ? (
              <button type="button" onClick={() => void visitShelf()}>
                See your shelf ({count})
              </button>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

const VISITS: Record<Place, { title: string; note: string }> = {
  wheel: { title: 'The wheel', note: 'A kick wheel with a stone flywheel. The tools beside it are all loose, so move them where you like them.' },
  glaze: { title: 'The glaze', note: 'Ash glaze, mixed to the thickness of cream. Pots go in upside down.' },
  kiln: { title: 'The kiln', note: 'Firebrick, an iron door and a peephole. Tap the door to see inside.' },
  shelf: { title: 'The shelf', note: 'Room for fifteen. Tap a pot to pick it up.' },
  rack: { title: 'The drying rack', note: 'Last week’s work, too damp to fire. Pick anything up, or drag it somewhere else.' },
  window: { title: 'The window', note: 'West facing, and never once washed.' },
};

const BACK: Partial<Record<Stage, string>> = {
  throw: 'Back to the clay',
  cut: 'Back to the wire',
  dip: 'Back to the dip',
  shelf: 'Back to your pot',
};

function Visit({ place }: { place: Place }) {
  const empty = useSession((s) => s.pots.length === 0);
  const stage = useSession((s) => s.stage);
  const work = workPlace(stage);
  const [open, setOpen] = useState(false);
  return (
    <>
      <h2>{VISITS[place].title}</h2>
      <p>{place === 'shelf' && empty ? 'Nothing on it yet. Every pot you fire ends up here.' : VISITS[place].note}</p>
      <div className="actions">
        {work ? (
          <button type="button" className="main" onClick={() => go(work)}>
            {BACK[stage]}
          </button>
        ) : null}
        {place === 'kiln' ? (
          <button
            type="button"
            onClick={() => {
              pushDoor();
              setOpen(live.doorGoal > 1);
            }}
          >
            {open ? 'Close the door' : 'Open the door'}
          </button>
        ) : null}
      </div>
    </>
  );
}

function InHand({ id }: { id: string }) {
  const pots = useSession((s) => s.pots);
  const at = pots.findIndex((p) => `pot:${p.id}` === id);
  const kind = things.find((t) => t.name === id)?.kind;
  const about = at >= 0 ? { name: `Pot no. ${at + 1}`, note: `One of yours. ${cm(pots[at].height)} cm tall, ash glaze.` } : kind ? NAMES[kind] : null;
  return (
    <>
      <h2>{about?.name}</h2>
      <p>{about?.note} Drag it to turn it over.</p>
      <div className="actions">
        <button type="button" className="main" onClick={putBack}>
          Put it back
        </button>
      </div>
    </>
  );
}

function Places() {
  const stage = useSession((s) => s.stage);
  const place = useSession((s) => s.place);
  const moving = useSession((s) => s.moving);
  const work = workPlace(stage);
  const here = place ?? work;
  return (
    <nav className="places" aria-label="Places in the studio">
      {PLACE_LIST.map((p) => (
        <button key={p} type="button" disabled={moving} aria-current={p === here ? 'location' : undefined} data-work={p === work || undefined} onClick={() => go(p)}>
          {PLACES[p].name}
          {p === work ? <span className="sr"> (your pot is here)</span> : null}
        </button>
      ))}
    </nav>
  );
}

function SoundSwitch() {
  const [on, setOn] = useState(false);
  // it stops with the page, and always starts silent
  useEffect(() => () => setSound(false), []);
  return (
    <button
      type="button"
      className="sound"
      aria-pressed={on}
      onClick={() => {
        setSound(!on);
        setOn(!on);
      }}
    >
      Sound {on ? 'on' : 'off'}
    </button>
  );
}

export function Overlay(props: { progress: number; still: boolean; onOpenAnyway: () => void }) {
  const stage = useSession((s) => s.stage);
  const place = useSession((s) => s.place);
  const held = useSession((s) => s.held);
  const early = stage === 'loading' || stage === 'door';
  const card = held ? `held ${held}` : early ? 'welcome' : place ? `at ${place}` : stage;
  return (
    <div className="overlay" data-stage={stage}>
      <section key={card} className="card" aria-live="polite">
        {held ? <InHand id={held} /> : early ? <Welcome {...props} /> : place ? <Visit place={place} /> : <Step stage={stage} />}
      </section>
      {early ? null : <Places />}
      {props.still ? null : <SoundSwitch />}
      <div id="hint" aria-hidden />
    </div>
  );
}
