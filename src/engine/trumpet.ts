/** One tone of a melody; times in seconds from its beginning. */
export interface Note {
  /** Hertz. */
  pitch: number;
  start: number;
  length: number;
}

interface Performance {
  source: OscillatorNode;
  wobble: OscillatorNode;
  envelope: GainNode;
  /** Full until the performance is cut off. */
  voice: GainNode;
}

/** Distance in metres at which the trumpet is half as loud as next to it. */
const HALF_DISTANCE = 55;
const LOUDNESS = 0.62;
const ATTACK = 0.035;

/** How much of a trumpet on a tower arrives over a distance in metres; it carries much further than anything else. */
export function carry(distance: number): number {
  return 1 / (1 + (distance / HALF_DISTANCE) ** 1.6);
}

/** Plays a melody that can be heard all over the city, louder and brighter the closer the listener is. */
export class Trumpet {
  private readonly context: AudioContext;
  /** Air between the trumpet and the listener. */
  private readonly air: BiquadFilterNode;
  private readonly volume: GainNode;
  private readonly pan: StereoPannerNode;
  private playing: Performance | null = null;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.air = context.createBiquadFilter();
    this.air.type = "lowpass";
    this.air.Q.value = 0.3;
    this.volume = context.createGain();
    this.volume.gain.value = 0;
    this.pan = context.createStereoPanner();
    this.air.connect(this.volume).connect(this.pan).connect(output);

    // The houses around the square answer.
    const echo = context.createDelay(1);
    echo.delayTime.value = 0.34;
    const answer = context.createGain();
    answer.gain.value = 0.24;
    this.air.connect(echo).connect(answer).connect(this.volume);
    answer.connect(echo);
  }

  /** Call once per frame while it plays; `pan` goes from -1 on the left to 1 on the right. */
  hear(distance: number, pan: number): void {
    const { currentTime } = this.context;
    const share = carry(distance);
    this.volume.gain.setTargetAtTime(share * LOUDNESS, currentTime, 0.08);
    this.air.frequency.setTargetAtTime(700 + share * 7000, currentTime, 0.08);
    this.pan.pan.setTargetAtTime(pan, currentTime, 0.08);
  }

  play(notes: readonly Note[]): void {
    this.stop();
    const { context } = this;
    const begin = context.currentTime + 0.05;
    const source = context.createOscillator();
    source.type = "sawtooth";
    const wobble = context.createOscillator();
    wobble.frequency.value = 5.2;
    const depth = context.createGain();
    depth.gain.value = 0;
    wobble.connect(depth).connect(source.frequency);
    const brightness = context.createBiquadFilter();
    brightness.type = "lowpass";
    brightness.Q.value = 0.8;
    const brass = context.createBiquadFilter();
    brass.type = "peaking";
    brass.frequency.value = 1250;
    brass.gain.value = 7;
    const envelope = context.createGain();
    envelope.gain.value = 0;
    const voice = context.createGain();
    source.connect(brightness).connect(brass).connect(envelope).connect(voice).connect(this.air);

    for (const { pitch, start, length } of notes) {
      const from = begin + start;
      const to = from + length * 0.94;
      const attacked = from + Math.min(ATTACK, length * 0.3);
      const settled = from + Math.min(0.25, length * 0.6);
      source.frequency.setValueAtTime(pitch * 0.97, from);
      source.frequency.exponentialRampToValueAtTime(pitch, attacked);
      envelope.gain.setValueAtTime(0, from);
      envelope.gain.linearRampToValueAtTime(0.5, attacked);
      envelope.gain.linearRampToValueAtTime(0.4, settled);
      envelope.gain.setValueAtTime(0.4, Math.max(settled, to - 0.07));
      envelope.gain.linearRampToValueAtTime(0, to);
      brightness.frequency.setValueAtTime(900, from);
      brightness.frequency.linearRampToValueAtTime(4200, attacked);
      brightness.frequency.linearRampToValueAtTime(2600, settled);
      // Only held notes tremble.
      depth.gain.setValueAtTime(0, from);
      depth.gain.linearRampToValueAtTime(length > 1 ? pitch * 0.007 : 0, to);
    }

    const last = notes[notes.length - 1];
    const playing = { source, wobble, envelope, voice };
    this.playing = playing;

    for (const node of [source, wobble]) {
      node.start(begin);
      node.stop(begin + last.start + last.length + 0.1);
    }

    source.onended = () => {
      voice.disconnect();

      if (this.playing === playing) {
        this.playing = null;
      }
    };
  }

  /** Silence; `cracked` lets the note that is just played slip away. */
  stop(cracked = false): void {
    if (!this.playing) {
      return;
    }

    const { source, wobble, envelope, voice } = this.playing;
    const now = this.context.currentTime;
    const time = cracked ? 0.55 : 0.04;

    if (cracked) {
      envelope.gain.cancelScheduledValues(now);
      envelope.gain.setValueAtTime(0.45, now);
      source.frequency.cancelScheduledValues(now);
      source.frequency.setValueAtTime(760, now);
      source.frequency.exponentialRampToValueAtTime(130, now + time);
    }

    voice.gain.setValueAtTime(1, now);
    voice.gain.linearRampToValueAtTime(0, now + time);
    source.stop(now + time + 0.02);
    wobble.stop(now + time + 0.02);
    this.playing = null;
  }
}
