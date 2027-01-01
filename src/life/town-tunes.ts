import type { Note } from "../engine/trumpet.ts";

const E3 = 164.81;
const G3 = 196;
const GIS3 = 207.65;
const A3 = 220;
const B3 = 246.94;
const C4 = 261.63;
const D4 = 293.66;
const E4 = 329.63;
const F4 = 349.23;
const FIS4 = 369.99;
const G4 = 392;
const GIS4 = 415.3;
const A4 = 440;
const B4 = 493.88;
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.26;
const F5 = 698.46;
const FIS5 = 739.99;
const G5 = 783.99;

type Line = [pitch: number, quavers: number][];

/** Notes one after another; each fades a little before the next one. */
function perform(line: Line, quaver: number): Note[] {
  let quavers = 0;

  return line.map(([pitch, length]) => {
    const note = { pitch, start: quavers * quaver, length: length * quaver * 0.92 };
    quavers += length;

    return note;
  });
}

const lengthOf = (line: Line, quaver: number) => line.reduce((sum, [, quavers]) => sum + quavers, 0) * quaver;

/** Seconds of a quaver. */
const WALTZ_QUAVER = 0.21;
const SONG_QUAVER = 0.235;

/** Our own waltz for an accordion in the street, in A minor; every line has four bars of six quavers. */
const WALTZ_MELODY: Line = [
  [E5, 3], [D5, 1], [C5, 2], [B4, 1], [C5, 1], [A4, 4], [D5, 3], [E5, 1], [F5, 2], [E5, 1], [D5, 1], [A4, 4],
  [GIS4, 2], [B4, 2], [E5, 2], [D5, 2], [C5, 2], [B4, 2], [C5, 1], [B4, 1], [A4, 2], [E4, 2], [A4, 6],
  [F5, 3], [E5, 1], [C5, 2], [A4, 2], [C5, 2], [F5, 2], [E5, 3], [D5, 1], [C5, 2], [G4, 2], [C5, 2], [E5, 2],
  [D5, 1], [E5, 1], [D5, 1], [C5, 1], [A4, 2], [B4, 2], [GIS4, 2], [E4, 2], [A4, 1], [B4, 1], [C5, 1], [B4, 1], [A4, 2], [A4, 6],
];

/** A low tone and two higher ones in each bar. */
const WALTZ_CHORDS: [low: number, high: number][] = [
  [A3, E4], [A3, E4], [D4, A4], [D4, A4], [E3, GIS3], [E3, B3], [A3, E4], [A3, E4],
  [F4, A4], [F4, A4], [C4, G4], [C4, G4], [D4, A4], [E3, B3], [A3, E4], [A3, E4],
];

export const WALTZ: readonly Note[] = perform(WALTZ_MELODY, WALTZ_QUAVER);
export const WALTZ_BASS: readonly Note[] = perform(WALTZ_CHORDS.flatMap(([low, high]): Line => [[low, 2], [high, 2], [high, 2]]), WALTZ_QUAVER);
export const WALTZ_TIME = lengthOf(WALTZ_MELODY, WALTZ_QUAVER);

/** Our own song about the summer, in G major; every line has four bars of eight quavers. */
const SONG_MELODY: Line = [
  [B4, 1], [D5, 1], [E5, 1], [D5, 1], [B4, 2], [G4, 2], [G4, 1], [A4, 1], [B4, 1], [G4, 1], [E5, 3], [D5, 1],
  [C5, 2], [E5, 1], [G5, 1], [E5, 2], [C5, 2], [A4, 1], [B4, 1], [C5, 1], [A4, 1], [D5, 4],

  [B4, 1], [D5, 1], [G5, 2], [FIS5, 1], [E5, 1], [D5, 2], [E5, 1], [D5, 1], [B4, 1], [G4, 1], [B4, 3], [A4, 1],
  [G4, 2], [C5, 1], [E5, 1], [D5, 2], [C5, 2], [B4, 1], [A4, 1], [FIS4, 1], [A4, 1], [D5, 4],

  [E5, 3], [G5, 1], [FIS5, 1], [E5, 1], [B4, 2], [C5, 3], [E5, 1], [D5, 1], [C5, 1], [G4, 2],
  [B4, 3], [D5, 1], [C5, 1], [B4, 1], [D5, 2], [A4, 1], [C5, 1], [B4, 1], [A4, 1], [FIS5, 2], [D5, 2],

  [G5, 2], [FIS5, 1], [D5, 1], [E5, 2], [D5, 2], [C5, 1], [E5, 1], [G5, 1], [E5, 1], [C5, 2], [E5, 2],
  [D5, 1], [C5, 1], [B4, 1], [A4, 1], [B4, 1], [C5, 1], [A4, 2], [G4, 8],
];

const G: Line = [[G3, 1], [D4, 1], [G4, 1], [D4, 1], [B3, 1], [D4, 1], [G4, 1], [D4, 1]];
const E_MINOR: Line = [[E3, 1], [B3, 1], [E4, 1], [B3, 1], [G3, 1], [B3, 1], [E4, 1], [B3, 1]];
const C: Line = [[C4, 1], [E4, 1], [G4, 1], [E4, 1], [G3, 1], [E4, 1], [G4, 1], [E4, 1]];
const D: Line = [[D4, 1], [FIS4, 1], [A4, 1], [FIS4, 1], [A3, 1], [FIS4, 1], [A4, 1], [FIS4, 1]];
const LAST: Line = [[G3, 1], [B3, 1], [D4, 1], [G4, 5]];

export const SONG: readonly Note[] = perform(SONG_MELODY, SONG_QUAVER);
/** Broken chords of two guitars, which take turns. */
export const SONG_CHORDS: readonly Note[] = perform([G, E_MINOR, C, D, G, E_MINOR, C, D, E_MINOR, C, G, D, G, C, D, LAST].flat(), SONG_QUAVER);
export const SONG_TIME = lengthOf(SONG_MELODY, SONG_QUAVER);

/** The notes that begin within `dt` seconds after `time`. */
export const notesWithin = (notes: readonly Note[], time: number, dt: number): Note[] => notes.filter(({ start }) => start >= time && start < time + dt);
