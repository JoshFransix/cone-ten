import { onCue, type Cue } from '../cues';
import { live } from '../live';
import { clamp, smoothstep } from '../math';
import { getSession } from '../session';
import { drop, pinkNoise, smallRoom, strike } from './voices';

type Loop = { level: GainNode; filter: BiquadFilterNode };

/** Listens to the same per frame values the picture is drawn from, so what is heard always matches what is seen. */
class Sound {
  private ctx: AudioContext;
  private out: GainNode;
  private noise: AudioBuffer;
  private wheel: Loop;
  private whirr: Loop;
  private clay: Loop;
  private wire: Loop;
  private glaze: Loop;
  private fire: Loop;
  private hiss: Loop;
  private hinge: Loop;
  private frame = 0;
  private stopCues: (() => void) | null = null;
  private before = { time: 0, wire: 0, dip: 0, door: 0, glaze: 0 };
  private on = false;

  constructor() {
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // a limiter, so a dropped pot during the firing can't clip
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 8;
    const room = ctx.createConvolver();
    room.buffer = smallRoom(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    this.out.connect(limit);
    this.out.connect(room).connect(wet).connect(limit);
    limit.connect(ctx.destination);

    this.noise = pinkNoise(ctx, 4);
    this.wheel = this.loop('lowpass', 150, 0.8);
    this.whirr = this.loop('bandpass', 420, 1.6);
    this.clay = this.loop('bandpass', 1300, 0.9);
    this.wire = this.loop('bandpass', 3400, 5);
    this.glaze = this.loop('bandpass', 520, 1.4);
    this.fire = this.loop('lowpass', 160, 0.7);
    this.hiss = this.loop('bandpass', 1900, 0.5);
    this.hinge = this.loop('bandpass', 760, 14);
  }

  private loop(type: BiquadFilterType, frequency: number, q: number): Loop {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const level = this.ctx.createGain();
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(this.out);
    source.start(0, Math.random() * 3);
    return { level, filter };
  }

  start() {
    this.on = true;
    void this.ctx.resume();
    this.out.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.25);
    this.stopCues ??= onCue(this.hear);
    if (!this.frame) {
      this.before.time = performance.now();
      this.before.dip = live.dip;
      this.before.door = live.door;
      this.before.wire = live.wire;
      this.frame = requestAnimationFrame(this.follow);
    }
  }

  stop() {
    this.on = false;
    this.stopCues?.();
    this.stopCues = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    setTimeout(() => !this.on && void this.ctx.suspend(), 400);
  }

  private set({ level, filter }: Loop, gain: number, frequency?: number, ease = 0.06) {
    const now = this.ctx.currentTime;
    level.gain.setTargetAtTime(gain, now, ease);
    if (frequency) filter.frequency.setTargetAtTime(frequency, now, ease);
  }

  private follow = (time: number) => {
    this.frame = requestAnimationFrame(this.follow);
    const b = this.before;
    const dt = clamp((time - b.time) / 1000, 1 / 240, 0.25);
    b.time = time;

    // the wheel: a stone turning on a dry bearing, once round per swell
    const speed = clamp(live.wheelSpeed / 14, 0, 1.3);
    const swell = 0.8 + 0.2 * Math.sin(live.spin);
    this.set(this.wheel, speed * swell * 0.4, 70 + speed * 130);
    this.set(this.whirr, speed * speed * swell * 0.07, 240 + speed * 260);

    // wet clay under a hand, brighter the harder it is worked
    const clay = live.clay;
    const rub = (getSession().stage === 'throw' ? clay.touching : 0) * Math.min(1, speed) * (0.22 + clay.work * 0.78);
    this.set(this.clay, rub * (0.7 + 0.25 * Math.sin(live.spin + 1) + clay.wobble * 6), 700 + clay.work * 900 + (clay.touchY / Math.max(0.05, clay.height)) * 500, 0.04);

    const cutting = live.wire > 0 && live.wire < 1 ? Math.abs(live.wire - b.wire) / dt : 0;
    b.wire = live.wire;
    this.set(this.wire, clamp(cutting * 0.6, 0, 0.7), 2600 + clamp(cutting, 0, 3) * 700, 0.03);

    // glaze closing over the pot
    const sinking = (live.dip - b.dip) / dt;
    b.dip = live.dip;
    b.glaze += dt;
    const pour = live.splash < 0.02 ? 0 : clamp(Math.abs(sinking) * 3.2, 0, 0.6);
    this.set(this.glaze, pour, 360 + 260 * Math.random() + live.dip * 900, 0.05);
    if (pour > 0.08 && b.glaze > 0.09 + Math.random() * 0.1) {
      b.glaze = 0;
      drop(this.ctx, this.out, 0.3 + pour);
    }

    // the fire is louder with the door open
    const ajar = smoothstep(2, 70, live.door);
    const flutter = 0.85 + 0.15 * Math.sin(time * 0.011) * Math.sin(time * 0.0047);
    this.set(this.fire, live.heat * flutter * (0.6 + ajar * 0.5), 90 + live.heat * 240 + ajar * 260, 0.09);
    this.set(this.hiss, live.heat * live.heat * (0.05 + ajar * 0.08) * flutter, 1500 + live.heat * 900, 0.09);

    // the hinge complains, then the latch drops
    const swing = Math.abs(live.door - b.door) / dt;
    this.set(this.hinge, clamp(swing / 90, 0, 1) * 0.9, 560 + 240 * Math.sin(live.door * 0.13) + 60 * Math.sin(live.door * 0.71), 0.03);
    if (b.door > 1 && live.door <= 1) strike(this.ctx, this.out, this.noise, 'iron', 0.8);
    b.door = live.door;

    // glaze cracking as the pot cools
    if (live.crackle > 0.02 && live.crackle < 0.98 && Math.random() < dt * 3.2) this.ting();
  };

  private ting() {
    const at = this.ctx.currentTime + 0.01;
    const tone = this.ctx.createOscillator();
    tone.frequency.value = 3100 + Math.random() * 3900;
    const fade = this.ctx.createGain();
    fade.gain.setValueAtTime(0, at);
    fade.gain.linearRampToValueAtTime(0.02 + Math.random() * 0.05, at + 0.001);
    fade.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    tone.connect(fade).connect(this.out);
    tone.start(at);
    tone.stop(at + 0.52);
    tone.onended = () => fade.disconnect();
  }

  private hear = (cue: Cue, strength: number, kind: string) => {
    const { ctx, out, noise } = this;
    switch (cue) {
      case 'lift':
        strike(ctx, out, noise, kind, 0.16 * strength);
        break;
      case 'set':
        strike(ctx, out, noise, kind, 0.75 * strength + 0.12);
        break;
      case 'thud':
        strike(ctx, out, noise, kind, 0.75 * strength);
        strike(ctx, out, noise, 'stool', 0.35 * strength);
        break;
      case 'cut':
        strike(ctx, out, noise, 'sponge', 0.8);
        break;
      case 'door':
        strike(ctx, out, noise, 'iron', 0.45, 0, 1.3);
        break;
      case 'smash':
        strike(ctx, out, noise, 'pot', 1);
        for (let i = 0; i < 16; i++) strike(ctx, out, noise, 'shard', 0.5 * Math.random() + 0.12, 0.02 + Math.random() ** 2 * 0.7, 0.6 + Math.random() * 1.3);
        break;
    }
  };
}

let sound: Sound | null = null;

/** Must be called from a click, or the browser won't let it play. */
export function setSound(on: boolean) {
  if (on) (sound ??= new Sound()).start();
  else sound?.stop();
}
