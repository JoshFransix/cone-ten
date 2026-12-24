/** Raw material for the studio's sounds. Nothing is recorded: it is all noise, filters and ringing. */

/** Noise with more low end than high, looped. The two ends are blended so the join can't be heard. */
export function pinkNoise(ctx: BaseAudioContext, seconds: number) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const over = Math.floor(ctx.sampleRate * 0.1);
  const raw = new Float32Array(n + over);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    b = 0.963 * b + w * 0.2965164;
    c = 0.57 * c + w * 1.0526913;
    raw[i] = (a + b + c + w * 0.1848) * 0.16;
  }
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const k = Math.min(1, i / over);
    out[i] = i < over ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i];
  }
  return buffer;
}

/** The sound of a small plastered room: a short tail that loses its top first. */
export function smallRoom(ctx: BaseAudioContext) {
  const n = Math.floor(ctx.sampleRate * 0.9);
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const out = buffer.getChannelData(side);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      const open = 0.55 * Math.exp(-t * 7) + 0.06;
      low += (Math.random() * 2 - 1 - low) * open;
      out[i] = low * Math.exp(-t * 8.5) * Math.min(1, t * 400);
    }
  }
  return buffer;
}

type Ring = {
  /** lowest note, Hz */
  pitch: number;
  /** the other notes, as multiples of the lowest. Fired clay is never in tune with itself. */
  partials: number[];
  /** seconds the lowest note takes to die away */
  decay: number;
  /** how much of the sound is the knock and how much is the ringing */
  knock: number;
  tone: number;
  /** cut off for the knock, Hz */
  dull: number;
};

const RAW: Ring = { pitch: 340, partials: [1, 2.4, 3.9], decay: 0.05, knock: 0.9, tone: 0.35, dull: 900 };
const FIRED: Ring = { pitch: 1180, partials: [1, 1.51, 2.63, 4.1], decay: 0.34, knock: 0.35, tone: 0.5, dull: 3200 };
const WOOD: Ring = { pitch: 170, partials: [1, 2.76, 5.2], decay: 0.07, knock: 1, tone: 0.6, dull: 1200 };

const RINGS: Record<string, Ring> = {
  bowl: { ...RAW, pitch: 420 },
  vase: RAW,
  beaker: { ...RAW, pitch: 380 },
  pot: FIRED,
  bottle: { ...FIRED, pitch: 1420 },
  cup: { ...FIRED, pitch: 2050, decay: 0.22 },
  tub: { ...FIRED, pitch: 1700, decay: 0.16 },
  'water bowl': { ...FIRED, pitch: 760, decay: 0.2 },
  brushes: { ...FIRED, pitch: 980, decay: 0.18, knock: 0.6 },
  stool: WOOD,
  rib: { ...WOOD, pitch: 640, decay: 0.035, knock: 0.5 },
  needle: { ...WOOD, pitch: 900, decay: 0.03, knock: 0.4 },
  sponge: { pitch: 110, partials: [1], decay: 0.04, knock: 0.7, tone: 0.1, dull: 420 },
  iron: { pitch: 146, partials: [1, 1.83, 2.94, 4.27, 6.1], decay: 0.42, knock: 1, tone: 0.7, dull: 1700 },
  shard: { ...FIRED, pitch: 2300, decay: 0.12, knock: 0.7 },
};

/** One thing knocking against another. */
export function strike(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, kind: string, strength: number, delay = 0, bend = 1) {
  const ring = RINGS[kind] ?? RAW;
  const at = ctx.currentTime + delay + 0.005;
  // no two knocks land in the same place
  const pitch = ring.pitch * bend * (0.97 + Math.random() * 0.06);

  const knock = ctx.createBufferSource();
  knock.buffer = noise;
  const shade = ctx.createBiquadFilter();
  shade.type = 'lowpass';
  shade.frequency.value = ring.dull * (0.6 + strength * 0.7);
  const hit = ctx.createGain();
  hit.gain.setValueAtTime(0, at);
  hit.gain.linearRampToValueAtTime(ring.knock * strength * 1.3, at + 0.002);
  hit.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
  knock.connect(shade).connect(hit).connect(out);
  knock.start(at, Math.random() * 2, 0.1);
  knock.onended = () => hit.disconnect();

  ring.partials.forEach((ratio, i) => {
    const f = pitch * ratio;
    if (f > 12000) return;
    const tone = ctx.createOscillator();
    tone.frequency.value = f;
    const fade = ctx.createGain();
    const last = ring.decay / (1 + i * 0.7);
    fade.gain.setValueAtTime(0, at);
    fade.gain.linearRampToValueAtTime((ring.tone * strength * 0.3) / (1 + i * 0.8), at + 0.0015);
    fade.gain.exponentialRampToValueAtTime(0.0001, at + 0.01 + last * 3);
    tone.connect(fade).connect(out);
    tone.start(at);
    tone.stop(at + 0.02 + last * 3);
    tone.onended = () => fade.disconnect();
  });
}

/** A drop landing in something wet. */
export function drop(ctx: AudioContext, out: AudioNode, strength: number, delay = 0) {
  const at = ctx.currentTime + delay + 0.005;
  const tone = ctx.createOscillator();
  const f = 420 + Math.random() * 500;
  tone.frequency.setValueAtTime(f, at);
  tone.frequency.exponentialRampToValueAtTime(f * 2.1, at + 0.07);
  const fade = ctx.createGain();
  fade.gain.setValueAtTime(0, at);
  fade.gain.linearRampToValueAtTime(0.14 * strength, at + 0.006);
  fade.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
  tone.connect(fade).connect(out);
  tone.start(at);
  tone.stop(at + 0.12);
  tone.onended = () => fade.disconnect();
}
