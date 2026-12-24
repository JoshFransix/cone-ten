import { MAX_HEIGHT, MIN_HEIGHT, RINGS } from './clay/Clay';
import { GLAZE_LIST } from './clay/glazes';
import { clamp } from './math';
import type { KeptPot } from './shelfStore';

/**
 * A pot small enough to fit in a link. It goes after the #, which browsers never
 * send to the server, so a shared pot is only seen by whoever has the link.
 */
const VERSION = 1;
const HEAD = 18;
const SIZE = HEAD + RINGS * 2;
/** the widest any ring can be, and the tallest glaze line, metres */
const WIDEST = 0.25;
const TALLEST = 0.5;

const pack = (value: number, most: number) => Math.round(clamp(value / most, 0, 1) * 65535);

export function toCode(pot: KeptPot) {
  const bytes = new DataView(new ArrayBuffer(SIZE));
  bytes.setUint8(0, VERSION);
  bytes.setUint8(1, GLAZE_LIST.indexOf(pot.glaze));
  bytes.setUint32(2, Math.floor(pot.made / 1000));
  [pack(pot.seed, 1), pack(pot.glazeLine, TALLEST), pack(pot.height, TALLEST), pack(pot.wall, WIDEST), pack(pot.depth, 1), pack(pot.mouth, 1)].forEach((n, i) => bytes.setUint16(6 + i * 2, n));
  pot.rings.forEach((r, i) => bytes.setUint16(HEAD + i * 2, pack(r, WIDEST)));
  return btoa(String.fromCharCode(...new Uint8Array(bytes.buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads a pot back out of a link, or returns null if the link has been cut short or tampered with. */
export function fromCode(code: string): Omit<KeptPot, 'id'> | null {
  try {
    const text = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    if (text.length !== SIZE) return null;
    const bytes = new DataView(Uint8Array.from(text, (c) => c.charCodeAt(0)).buffer);
    const glaze = GLAZE_LIST[bytes.getUint8(1)];
    if (bytes.getUint8(0) !== VERSION || !glaze) return null;
    const read = (i: number, most: number) => (bytes.getUint16(6 + i * 2) / 65535) * most;
    const rings = new Float32Array(RINGS);
    for (let i = 0; i < RINGS; i++) rings[i] = clamp((bytes.getUint16(HEAD + i * 2) / 65535) * WIDEST, 0.008, 0.16);
    return {
      made: bytes.getUint32(2) * 1000,
      glaze,
      seed: read(0, 1),
      glazeLine: read(1, TALLEST),
      height: clamp(read(2, TALLEST), MIN_HEIGHT, MAX_HEIGHT),
      wall: clamp(read(3, WIDEST), 0.002, 0.04),
      depth: read(4, 1),
      mouth: read(5, 1),
      rings,
    };
  } catch {
    return null;
  }
}

export const linkTo = (pot: KeptPot) => `${location.origin}${location.pathname}#pot=${toCode(pot)}`;

/** True when the address holds a pot that can't be read. */
export const brokenLink = () => location.hash.startsWith('#pot=') && !sentPot();

export function sentPot() {
  const code = /^#pot=([\w-]+)$/.exec(location.hash)?.[1];
  return code ? fromCode(code) : null;
}

/** Takes the pot out of the address once it has been kept or left behind. */
export const forgetLink = () => history.replaceState(null, '', location.pathname + location.search);
