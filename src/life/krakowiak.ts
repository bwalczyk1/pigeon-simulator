import type { Note } from "../engine/trumpet.ts";

const G4 = 392;
const FIS4 = 370;
const A4 = 440;
const B4 = 493.88;
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.26;
const FIS5 = 739.99;
const G5 = 783.99;

/** Seconds of a quaver. */
const QUAVER = 0.225;

/** Our own tune with the rhythm of a krakowiak, short, long, short; pitches with their lengths in quavers. */
const TUNE: [pitch: number, quavers: number][] = [
  [D5, 1], [G5, 2], [FIS5, 1], [E5, 1], [D5, 1], [B4, 2],
  [C5, 1], [E5, 2], [D5, 1], [C5, 1], [A4, 1], [D5, 2],
  [D5, 1], [G5, 2], [FIS5, 1], [E5, 1], [D5, 1], [B4, 2],
  [C5, 1], [D5, 1], [FIS4, 1], [A4, 1], [G4, 4],

  [B4, 1], [D5, 2], [B4, 1], [C5, 1], [E5, 1], [C5, 2],
  [A4, 1], [C5, 2], [A4, 1], [B4, 1], [D5, 1], [B4, 2],
  [G5, 1], [FIS5, 1], [E5, 1], [D5, 1], [C5, 1], [E5, 1], [D5, 2],
  [D5, 1], [C5, 1], [A4, 1], [FIS4, 1], [G4, 4],
];

const total = TUNE.reduce((sum, [, quavers]) => sum + quavers, 0);

/** What the band plays over and over again. */
export const KRAKOWIAK: readonly Note[] = TUNE.reduce<Note[]>((notes, [pitch, quavers]) => {
  const last = notes.at(-1);
  // Every note starts a little after the last one has faded.
  const start = last ? last.start + last.length / 0.9 : 0;

  return [...notes, { pitch, start, length: quavers * QUAVER * 0.9 }];
}, []);

export const KRAKOWIAK_TIME = total * QUAVER;
/** Seconds between two strokes of the drum. */
export const DRUM_TIME = QUAVER * 2;
