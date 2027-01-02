/** Metres on both sides over which the height of a track is smoothed; the scan shows a car on it somewhere. */
const SMOOTHING = { lowest: 9, average: 12 };

/** Metres on both sides with which a place is compared, and how much lower than most of them only a hole is. */
const HOLE = { around: 7, depth: 0.5 };

/** Heights at every metre, without the holes that the scan has below bushes and where something was removed. */
export function fillHoles(ground: readonly number[]): number[] {
  const last = ground.length - 1;
  const slope = last > 0 ? (ground[last] - ground[0]) / last : 0;
  const level = ground.map((height, i) => height - slope * i);

  return level.map((height, i) => {
    const near = level.slice(Math.max(0, i - HOLE.around), i + HOLE.around + 1).sort((a, b) => a - b);
    const usual = near[Math.floor(near.length / 2)];

    return (height < usual - HOLE.depth ? usual : height) + slope * i;
  });
}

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
