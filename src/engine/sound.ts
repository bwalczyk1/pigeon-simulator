import type { Vector3 } from "three";
import { type Note, Trumpet } from "./trumpet.ts";

/** Distance at which a sound is half as loud as next to the ear. */
const HALF_DISTANCE = 9;
/** Anything quieter is not worth playing. */
const INAUDIBLE = 0.02;
const MOST_VOICES = 28;

/** How loud something is over a distance in metres. */
export function loudness(distance: number): number {
  return 1 / (1 + (distance / HALF_DISTANCE) ** 1.6);
}

interface Tone {
  type: OscillatorType;
  /** Pitch in hertz from start to end. */
  from: number;
  to: number;
  time: number;
  gain: number;
  delay?: number;
  /** Share of the time in which the tone stays as loud as it is, instead of fading at once. */
  hold?: number;
  /** Trembling of the pitch: hertz up and down, and times per second. */
  vibrato?: [depth: number, speed: number];
  filter?: { type: BiquadFilterType; frequency: number; q?: number };
}

interface Noise {
  from: number;
  to: number;
  time: number;
  gain: number;
  delay?: number;
  type?: BiquadFilterType;
  q?: number;
}

/** All sounds are computed, so there is nothing to download and nobody to credit. */
export class Sound {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private wheels!: { gain: GainNode; filter: BiquadFilterNode };
  private crowd!: GainNode;
  private surf!: { gain: GainNode; filter: BiquadFilterNode };
  private trumpet!: Trumpet;
  /** Where the trumpet is played. */
  private trumpeter: Pick<Vector3, "x" | "y" | "z"> = { x: 0, y: 0, z: 0 };
  private volume = 0.7;
  private isPaused = false;
  private voices = 0;
  private readonly ear = { x: 0, y: 0, z: 0, yaw: 0 };

  /** Browsers allow sound only after a click, key or tap. Safe to call many times. */
  start(): void {
    this.isPaused = false;

    if (!this.context) {
      try {
        this.context = new AudioContext({ latencyHint: "interactive" });
      } catch (error) {
        console.info("no sound", error);

        return;
      }

      this.setUp(this.context);
    }

    void this.context.resume().catch(() => {});
  }

  /** Silence while the game is paused or the page hidden. */
  pause(): void {
    this.isPaused = true;
    void this.context?.suspend().catch(() => {});
  }

  setVolume(volume: number): void {
    this.volume = volume;

    if (this.context) {
      this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.03);
    }
  }

  /** Call once per frame: where the listener is, how fast it flies and how high above the crowd. */
  update({ x, y, z }: Vector3, yaw: number, speed: number, height: number): void {
    Object.assign(this.ear, { x, y, z, yaw });

    if (!this.context) {
      return;
    }

    const now = this.context.currentTime;
    const rush = Math.min(1, Math.max(0, speed - 3) / 25);
    this.wind.gain.gain.setTargetAtTime(rush ** 1.5 * 0.34, now, 0.12);
    this.wind.filter.frequency.setTargetAtTime(260 + rush * 1100, now, 0.12);
    this.crowd.gain.setTargetAtTime(0.08 / (1 + Math.max(0, height) / 14), now, 0.4);
    const { distance, pan } = this.place(this.trumpeter);
    this.trumpet.hear(distance, pan);
  }

  /** Plays a melody that carries over the whole city. */
  startCall(notes: readonly Note[], { x, y, z }: Vector3): void {
    this.trumpeter = { x, y, z };

    if (this.context) {
      this.trumpet.play(notes);
    }
  }

  /** `cracked` when the trumpeter was interrupted. */
  stopCall(cracked = false): void {
    if (this.context) {
      this.trumpet.stop(cracked);
    }
  }

  flap(strength = 1): void {
    this.hiss({ from: 900, to: 260, time: 0.12, gain: 0.55 * strength, q: 0.9 });
  }

  takeOff(): void {
    for (let i = 0; i < 5; i++) {
      this.hiss({ from: 1300, to: 420, time: 0.075, gain: 0.6 - i * 0.07, delay: i * 0.085 });
    }
  }

  land(): void {
    this.tone({ type: "sine", from: 150, to: 60, time: 0.09, gain: 0.25 });
    this.hiss({ from: 700, to: 300, time: 0.08, gain: 0.16 });
  }

  bump(): void {
    this.tone({ type: "sine", from: 210, to: 55, time: 0.16, gain: 0.5 });
    this.hiss({ from: 500, to: 160, time: 0.12, gain: 0.35, type: "lowpass" });
  }

  peck(): void {
    this.tone({ type: "triangle", from: 1500, to: 700, time: 0.035, gain: 0.22 });
    this.hiss({ from: 3200, to: 1800, time: 0.05, gain: 0.12, delay: 0.02 });
  }

  coo(): void {
    const pitch = 330 + Math.random() * 50;
    const filter = { type: "lowpass", frequency: 900 } as const;
    this.tone({ type: "triangle", from: pitch, to: pitch * 1.12, time: 0.24, gain: 0.16, vibrato: [16, 24], filter });
    this.tone({ type: "triangle", from: pitch * 1.25, to: pitch * 0.92, time: 0.5, gain: 0.2, delay: 0.27, vibrato: [22, 27], filter });
    this.tone({ type: "triangle", from: pitch, to: pitch * 0.85, time: 0.2, gain: 0.12, delay: 0.8, vibrato: [12, 24], filter });
  }

  /** The same for a gull: two short calls, not too loud. */
  mew(): void {
    const pitch = 880 + Math.random() * 120;
    const filter = { type: "bandpass", frequency: 1700, q: 0.8 } as const;

    for (const [i, delay] of [0, 0.34].entries()) {
      this.tone({ type: "sawtooth", from: pitch * 0.8, to: pitch * 1.25, time: 0.08, gain: 0.1, delay, filter });
      this.tone({ type: "sawtooth", from: pitch * 1.25, to: pitch * (0.78 - i * 0.06), time: 0.2, gain: 0.12, delay: delay + 0.07, vibrato: [18, 14], filter });
    }
  }

  drop(): void {
    this.tone({ type: "sine", from: 760, to: 210, time: 0.16, gain: 0.26 });
  }

  empty(): void {
    this.tone({ type: "square", from: 170, to: 120, time: 0.08, gain: 0.05 });
  }

  splat(at: Vector3): void {
    this.hiss({ from: 1500, to: 240, time: 0.17, gain: 0.6, type: "lowpass", q: 3 }, at);
    this.tone({ type: "sine", from: 260, to: 70, time: 0.13, gain: 0.35 }, at);
  }

  /** Wood and wheels on stone. */
  clack(): void {
    this.tone({ type: "triangle", from: 420, to: 190, time: 0.05, gain: 0.24 });
    this.hiss({ from: 2100, to: 900, time: 0.05, gain: 0.2 });
  }

  splash(): void {
    this.hiss({ from: 700, to: 2600, time: 0.3, gain: 0.4, q: 0.8 });
    this.tone({ type: "sine", from: 300, to: 120, time: 0.16, gain: 0.2 });
  }

  /** Call once per frame: wheels on paving, silent at 0. */
  roll(speed: number): void {
    if (this.context) {
      this.wheels.gain.gain.setTargetAtTime(Math.min(1, Math.abs(speed) / 7) * 0.2, this.context.currentTime, 0.05);
      this.wheels.filter.frequency.setTargetAtTime(180 + Math.abs(speed) * 60, this.context.currentTime, 0.05);
    }
  }

  /** Call once per frame: waves on the beach, from 0 for none to 1 right beside them, and a board on the water. */
  sea(closeness: number, boardSpeed: number): void {
    if (this.context) {
      const now = this.context.currentTime;
      // Waves come and go.
      const breath = 0.6 + 0.4 * Math.sin(now * 0.9) * Math.sin(now * 0.37 + 1);
      this.surf.gain.gain.setTargetAtTime(closeness * 0.11 * breath + Math.min(1, boardSpeed / 8) * 0.2, now, 0.2);
      this.surf.filter.frequency.setTargetAtTime(420 + breath * 260 + boardSpeed * 90, now, 0.2);
    }
  }

  /** A dull thud of snow. */
  snowball(at: Vector3): void {
    this.hiss({ from: 1100, to: 300, time: 0.14, gain: 0.5, type: "lowpass" }, at);
    this.tone({ type: "sine", from: 170, to: 70, time: 0.1, gain: 0.3 }, at);
  }

  /** Thin glass breaks, and its pieces tinkle. */
  shatter(at: Vector3): void {
    this.hiss({ from: 6800, to: 3400, time: 0.08, gain: 0.5, type: "highpass" }, at);

    for (let i = 0; i < 4; i++) {
      const pitch = 2400 + Math.random() * 3600;
      this.tone({ type: "sine", from: pitch, to: pitch * 0.98, time: 0.1 + Math.random() * 0.16, gain: 0.17, delay: 0.01 + i * 0.03 + Math.random() * 0.03 }, at);
    }
  }

  /** Somebody complains; `size` is 1 for an adult. */
  yell(at: Vector3, size: number): void {
    const pitch = (170 + Math.random() * 130) / size;
    const vowel = { type: "bandpass", frequency: 780 + Math.random() * 500, q: 2.2 } as const;
    this.tone({ type: "sawtooth", from: pitch * 1.1, to: pitch * 1.7, time: 0.13, gain: 0.7, filter: vowel }, at);
    this.tone({ type: "sawtooth", from: pitch * 1.7, to: pitch * 0.9, time: 0.38, gain: 0.8, delay: 0.12, vibrato: [9, 9], filter: vowel }, at);
  }

  whoosh(): void {
    this.hiss({ from: 500, to: 2200, time: 0.24, gain: 0.7, q: 1.4 });
  }

  /** Horseshoes on paving, not very loud. */
  hoof(at: Vector3): void {
    for (let i = 0; i < 2; i++) {
      const pitch = 620 + Math.random() * 260;
      this.tone({ type: "triangle", from: pitch, to: pitch * 0.45, time: 0.045, gain: 0.13, delay: i * 0.11 + Math.random() * 0.02 }, at);
    }
  }

  /** One note of the band that follows Lajkonik: a fiddle and an accordion together. */
  fiddle(pitch: number, length: number, at: Vector3): void {
    const filter = { type: "lowpass", frequency: 2300, q: 0.7 } as const;
    this.tone({ type: "sawtooth", from: pitch, to: pitch, time: length, gain: 0.42, vibrato: [pitch * 0.006, 6], filter }, at);
    this.tone({ type: "square", from: pitch / 2, to: pitch / 2, time: length, gain: 0.12, filter }, at);
  }

  /** One note of an artist in the town, soft enough to talk beside it. */
  play(instrument: "voice" | "guitar" | "accordion", pitch: number, length: number, at: Vector3): void {
    if (instrument === "voice") {
      // Rather hummed than sung.
      this.tone({ type: "triangle", from: pitch, to: pitch, time: length, hold: 0.6, gain: 0.13, vibrato: [pitch * 0.008, 5.5] }, at);
      this.tone({ type: "sine", from: pitch * 2, to: pitch * 2, time: length, hold: 0.4, gain: 0.03 }, at);
    } else if (instrument === "guitar") {
      this.tone({ type: "sawtooth", from: pitch, to: pitch, time: length, gain: 0.17, filter: { type: "lowpass", frequency: pitch * 4, q: 0.6 } }, at);
    } else {
      this.tone({ type: "square", from: pitch, to: pitch, time: length, hold: 0.7, gain: 0.06, vibrato: [pitch * 0.004, 5], filter: { type: "lowpass", frequency: 1900, q: 0.5 } }, at);
    }
  }

  drum(at: Vector3): void {
    this.tone({ type: "sine", from: 130, to: 62, time: 0.12, gain: 0.55 }, at);
    this.hiss({ from: 900, to: 400, time: 0.05, gain: 0.16 }, at);
  }

  /** Wings of another pigeon. */
  flutter(at: Vector3): void {
    for (let i = 0; i < 4; i++) {
      this.hiss({ from: 1500, to: 600, time: 0.06, gain: 0.7, delay: i * 0.075 + Math.random() * 0.02 }, at);
    }
  }

  /** Higher with every hit in a row. */
  points(multiplier: number): void {
    const base = 523 * 2 ** ([0, 2, 4, 7, 9, 12][multiplier - 1] / 12);
    this.tone({ type: "triangle", from: base, to: base, time: 0.12, gain: 0.17 });
    this.tone({ type: "triangle", from: base * 1.5, to: base * 1.5, time: 0.22, gain: 0.17, delay: 0.09 });
  }

  /** A ring of an obstacle course was passed; the melody climbs from ring to ring. */
  chime(index: number): void {
    const pitch = 587 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][(index - 1) % 10] / 12);
    this.tone({ type: "triangle", from: pitch, to: pitch, time: 0.3, gain: 0.2 });
    this.tone({ type: "sine", from: pitch * 2, to: pitch * 2, time: 0.45, gain: 0.09, delay: 0.03 });
  }

  /** Four falling notes of a muted trombone: too late. */
  fail(): void {
    const filter = { type: "lowpass", frequency: 950, q: 2 } as const;

    for (const [i, pitch] of [311, 294, 277].entries()) {
      this.tone({ type: "sawtooth", from: pitch, to: pitch * 0.97, time: 0.32, gain: 0.2, delay: i * 0.36, vibrato: [4, 6], filter });
    }

    this.tone({ type: "sawtooth", from: 262, to: 233, time: 1.1, gain: 0.22, delay: 1.08, vibrato: [11, 5.5], filter });
  }

  /** Shutter of a camera, which clicks even while everything else is paused. */
  async shutter(): Promise<void> {
    await this.context?.resume().catch(() => {});
    this.hiss({ from: 3800, to: 2200, time: 0.035, gain: 0.3 });
    this.hiss({ from: 2600, to: 1500, time: 0.05, gain: 0.22, delay: 0.07 });

    setTimeout(() => {
      if (this.isPaused) {
        this.pause();
      }
    }, 250);
  }

  tick(): void {
    this.tone({ type: "square", from: 880, to: 880, time: 0.04, gain: 0.05 });
  }

  /** End of a round. */
  finish(isRecord: boolean): void {
    const melody = isRecord ? [523, 659, 784, 1047, 784, 1047] : [784, 659, 523];

    for (const [i, pitch] of melody.entries()) {
      this.tone({ type: "triangle", from: pitch, to: pitch, time: 0.24, gain: 0.22, delay: i * 0.15 });
    }
  }

  private setUp(context: AudioContext): void {
    this.master = context.createGain();
    this.master.gain.value = this.volume;
    const limiter = context.createDynamicsCompressor();
    this.master.connect(limiter).connect(context.destination);

    this.trumpet = new Trumpet(context, this.master);

    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = this.noise.getChannelData(0);

    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.random() * 2 - 1;
    }

    const loop = (type: BiquadFilterType, frequency: number, q: number) => {
      const source = context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.master);
      source.start();

      return { gain, filter };
    };

    this.wind = loop("bandpass", 300, 0.6);
    this.wheels = loop("lowpass", 200, 1.2);
    this.surf = loop("lowpass", 500, 0.4);
    // Voices of many people melt into something like this.
    const murmur = loop("bandpass", 420, 1.1);
    this.crowd = murmur.gain;
    const swell = context.createOscillator();
    const depth = context.createGain();
    swell.frequency.value = 0.23;
    depth.gain.value = 110;
    swell.connect(depth).connect(murmur.filter.frequency);
    swell.start();
  }

  private tone({ type, from, to, time, gain, delay = 0, hold = 0, vibrato, filter }: Tone, at?: Vector3): void {
    this.emit(at, gain, delay, time, (context, output, start) => {
      const source = context.createOscillator();
      source.type = type;
      source.frequency.setValueAtTime(from, start);
      source.frequency.exponentialRampToValueAtTime(to, start + time);

      if (vibrato) {
        const [depth, speed] = vibrato;
        const wobble = context.createOscillator();
        const amount = context.createGain();
        wobble.frequency.value = speed;
        amount.gain.value = depth;
        wobble.connect(amount).connect(source.frequency);
        wobble.start(start);
        wobble.stop(start + time + 0.05);
      }

      if (filter) {
        const shape = context.createBiquadFilter();
        shape.type = filter.type;
        shape.frequency.value = filter.frequency;
        shape.Q.value = filter.q ?? 1;
        source.connect(shape).connect(output);
      } else {
        source.connect(output);
      }

      return source;
    }, hold);
  }

  private hiss({ from, to, time, gain, delay = 0, type = "bandpass", q = 1 }: Noise, at?: Vector3): void {
    this.emit(at, gain, delay, time, (context, output, start) => {
      const source = context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      source.loopStart = Math.random();
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, start + time);
      source.connect(filter).connect(output);

      return source;
    });
  }

  /** Starts a source with a quick attack and a soft end, placed around the listener. */
  private emit(
    at: Vector3 | undefined,
    gain: number,
    delay: number,
    time: number,
    create: (context: AudioContext, output: AudioNode, start: number) => AudioScheduledSourceNode,
    hold = 0,
  ): void {
    const { context } = this;

    if (!context || context.state !== "running" || this.voices >= MOST_VOICES) {
      return;
    }

    const { distance, pan: side } = at ? this.place(at) : { distance: 0, pan: 0 };
    const volume = gain * loudness(distance);

    if (volume < INAUDIBLE * gain) {
      return;
    }

    const start = context.currentTime + delay;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.012, time * 0.2));

    if (hold > 0) {
      envelope.gain.setValueAtTime(volume, start + time * hold);
    }

    envelope.gain.exponentialRampToValueAtTime(0.0001, start + time);
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    envelope.connect(pan).connect(this.master);
    const source = create(context, envelope, start);
    this.voices++;

    source.onended = () => {
      this.voices--;
      pan.disconnect();
    };

    source.start(start);
    source.stop(start + time + 0.03);
  }

  /** Where something is for the listener; `pan` tells how far to the right of the view. */
  private place({ x, y, z }: Pick<Vector3, "x" | "y" | "z">): { distance: number; pan: number } {
    const { ear } = this;
    const dx = x - ear.x;
    const dz = z - ear.z;
    const distance = Math.hypot(dx, y - ear.y, dz);

    return { distance, pan: distance > 0.5 ? ((dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / distance) * 0.7 : 0 };
  }
}
