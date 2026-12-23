'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { live } from '../live';
import {
  chooseNext,
  cutThrough,
  liftFromGlaze,
  makeAnother,
  onShelf,
  reachForWire,
  sitDown,
  smash,
  startAgain,
  useSession,
  visitShelf,
  type Stage,
} from '../session';

const STEPS: { stage: Stage; name: string }[] = [
  { stage: 'throw', name: 'Throw' },
  { stage: 'cut', name: 'Cut' },
  { stage: 'dip', name: 'Glaze' },
  { stage: 'fire', name: 'Fire' },
  { stage: 'shelf', name: 'Keep' },
];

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
        {fresh === pot.id ? `Pot no. ${number}. ` : ''}Ash glaze, {cm(pot.height)} cm tall, made {made}. Drag to turn it.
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
          <p>Pull up to raise the wall. Push in or draw out to shape it. Press the top and drag down to hollow it.</p>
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

export function Overlay(props: { progress: number; still: boolean; onOpenAnyway: () => void }) {
  const stage = useSession((s) => s.stage);
  const early = stage === 'loading' || stage === 'door';
  const at = STEPS.findIndex((s) => s.stage === stage);
  return (
    <div className="overlay" data-stage={stage}>
      <section key={early ? 'welcome' : stage} className="card" aria-live="polite">
        {early ? <Welcome {...props} /> : <Step stage={stage} />}
      </section>
      {early ? null : (
        <ol className="steps" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s.stage} aria-current={i === at ? 'step' : undefined} data-past={i < at || undefined}>
              {s.name}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
