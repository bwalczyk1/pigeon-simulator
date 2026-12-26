import type { Note } from "../engine/trumpet.ts";

/** The whole call uses five tones, all of them natural on a trumpet without valves. */
const C4 = 261.63;
const F4 = 349.23;
const A4 = 440;
const C5 = 523.25;
const F5 = 698.46;

/** Seconds of a crotchet. */
const BEAT = 0.7;
/** Extra beats of a note under a fermata. */
const HOLD = 1.5;
/** Rest in beats where the trumpeter takes a breath. */
const BREATH = 0.7;
const TRIPLET = 2 / 3;

/** Pitches with their lengths in beats, and the rest after them. */
const SCORE: [pitch: number, beats: number, rest?: number][] = [
  [F4, 2 + HOLD], [A4, 0.25], [C5, 0.25], [F5, 2 + HOLD],
  [C5, 0.5], [A4, 0.5], [F4, 0.5], [C5, 0.75], [C5, 0.25], [C5, 2 + HOLD, BREATH],

  [A4, 1], [C5, 0.25 * TRIPLET], [A4, 0.25 * TRIPLET], [F4, 0.25 * TRIPLET], [C4, 2],
  [F4, 0.25], [A4, 0.25], [C5, 1], [A4, 0.25], [F4, 0.25], [C4, 2 + HOLD, BREATH],

  [F4, 1], [A4, 0.5 * TRIPLET], [F4, 0.5 * TRIPLET], [A4, 0.5 * TRIPLET], [C5, 1],
  [A4, 0.5], [F4, 0.5], [C5, 0.75], [C5, 0.25], [C5, 2 + HOLD], [A4, 2 + HOLD, BREATH],
  // Breaks off in the middle of the phrase, as tradition has it.
  [C5, 0.35],
];

function perform(): Note[] {
  let beat = 0;

  return SCORE.map(([pitch, beats, rest = 0]) => {
    const note = { pitch, start: beat * BEAT, length: beats * BEAT };
    beat += beats + rest;

    return note;
  });
}

/** The Hejnał mariacki, the traditional call played every hour from the tower of St. Mary's Basilica. */
export const HEJNAL: readonly Note[] = perform();

export const HEJNAL_TIME = HEJNAL.at(-1)!.start + HEJNAL.at(-1)!.length;

/** The same melody several times in a row, with a pause in seconds between them. */
export function repeated(notes: readonly Note[], times: number, pause: number): Note[] {
  const last = notes.at(-1)!;
  const period = last.start + last.length + pause;

  return Array.from({ length: times }, (_, i) => notes.map((note) => ({ ...note, start: note.start + i * period }))).flat();
}
