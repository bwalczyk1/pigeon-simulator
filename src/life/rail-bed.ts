/** Metres on both sides over which the height of a track is smoothed; the scan shows a car on it somewhere. */
const SMOOTHING = { lowest: 9, average: 12 };

/** Smooth heights of a track from those of the ground at every metre, without what stands on it. */
export function smoothBed(ground: readonly number[]): number[] {
  const last = ground.length - 1;
  // Measured from a straight line, because the lowest place nearby would always lie further down the slope.
  const slope = last > 0 ? (ground[last] - ground[0]) / last : 0;
  const level = ground.map((height, i) => height - slope * i);

  const around = (values: number[], i: number, reach: number) => values.slice(Math.max(0, i - reach), i + reach + 1);
  const eroded = level.map((_, i) => Math.min(...around(level, i, SMOOTHING.lowest)));
  const opened = eroded.map((_, i) => Math.max(...around(eroded, i, SMOOTHING.lowest)));

  return opened.map((_, i) => {
    const near = around(opened, i, SMOOTHING.average);

    return near.reduce((sum, height) => sum + height, 0) / near.length + slope * i;
  });
}
