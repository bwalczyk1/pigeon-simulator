import { CatmullRomCurve3, MathUtils, Vector3 } from "three";

/** Metres between two places at which the track is measured. */
const PACE = 0.5;

/** A place that the track leads through. */
export interface TrackPoint {
  at: Vector3;
  /** Metres to each side that are free there. */
  room: number;
  /** How far somebody has come here, in metres of the whole race; measured on the way between two that say it. */
  mark?: number;
  /** Seconds that are spent here. */
  stop?: number;
}

interface Sample {
  at: Vector3;
  direction: Vector3;
  room: number;
  mark: number;
  /** Part of a circle that the way turns within a metre. */
  bend: number;
}

/** A smooth way through the air, measured in metres from its beginning. */
export class Track {
  readonly length: number;
  /** Where somebody stops, and for how many seconds. */
  readonly stops: readonly { way: number; seconds: number }[];
  /** Distance from the beginning to every point that the track was made of. */
  readonly ways: readonly number[];
  private readonly samples: Sample[];

  constructor(points: readonly TrackPoint[]) {
    const curve = new CatmullRomCurve3(points.map(({ at }) => at), false, "centripetal");
    const ways = [0];
    const places = [{ at: points[0].at.clone(), way: 0, room: points[0].room }];

    for (const [i, { at, room }] of points.slice(1).entries()) {
      const steps = Math.max(2, Math.ceil(at.distanceTo(points[i].at) / PACE));

      for (let k = 1; k <= steps; k++) {
        const place = curve.getPoint((i + k / steps) / (points.length - 1));
        const last = places.at(-1)!;
        places.push({ at: place, way: last.way + place.distanceTo(last.at), room: MathUtils.lerp(points[i].room, room, k / steps) });
      }

      ways.push(places.at(-1)!.way);
    }

    this.ways = ways;
    this.length = ways.at(-1)!;
    this.stops = points.flatMap(({ stop }, i) => (stop ? [{ way: ways[i], seconds: stop }] : []));
    this.samples = measure(places, this.length, createScale(points, ways));
  }

  /** Where the track is after some metres. */
  at(way: number, target = new Vector3()): Vector3 {
    const [a, b, share] = this.around(way);

    return target.lerpVectors(a.at, b.at, share);
  }

  directionAt(way: number, target = new Vector3()): Vector3 {
    const [a, b, share] = this.around(way);

    return target.lerpVectors(a.direction, b.direction, share).normalize();
  }

  roomAt(way: number): number {
    const [a, b, share] = this.around(way);

    return MathUtils.lerp(a.room, b.room, share);
  }

  /** How far somebody has come in the race. */
  markAt(way: number): number {
    const [a, b, share] = this.around(way);

    return MathUtils.lerp(a.mark, b.mark, share);
  }

  /** Radians that the track turns within a metre. */
  bendAt(way: number): number {
    const [a, b, share] = this.around(way);

    return MathUtils.lerp(a.bend, b.bend, share);
  }

  private around(way: number): [Sample, Sample, number] {
    const { samples, length } = this;
    const place = MathUtils.clamp(way / length, 0, 1) * (samples.length - 1);
    const index = Math.min(samples.length - 2, Math.floor(place));

    return [samples[index], samples[index + 1], place - index];
  }
}

/** Turns metres on this track into metres of the whole race. */
function createScale(points: readonly TrackPoint[], ways: readonly number[]): (way: number) => number {
  const known = points.flatMap(({ mark }, i) => (mark === undefined ? [] : [{ way: ways[i], mark }]));

  if (known.length < 2) {
    return (way) => way;
  }

  return (way) => {
    const next = Math.max(1, known.findIndex((item, i) => i > 0 && (item.way >= way || i === known.length - 1)));
    const [from, to] = [known[next - 1], known[next]];

    return MathUtils.mapLinear(way, from.way, to.way, from.mark, to.mark);
  };
}

/** Places at equal distances, with everything that has to be known there. */
function measure(places: readonly { at: Vector3; way: number; room: number }[], length: number, scale: (way: number) => number): Sample[] {
  const count = Math.max(2, Math.ceil(length / PACE));
  const samples: Sample[] = [];
  let next = 1;

  for (let i = 0; i <= count; i++) {
    const way = (i / count) * length;

    while (next < places.length - 1 && places[next].way < way) {
      next++;
    }

    const [a, b] = [places[next - 1], places[next]];
    const share = MathUtils.clamp((way - a.way) / (b.way - a.way || 1), 0, 1);
    samples.push({ at: a.at.clone().lerp(b.at, share), room: MathUtils.lerp(a.room, b.room, share), direction: new Vector3(), mark: scale(way), bend: 0 });
  }

  for (const [i, { direction }] of samples.entries()) {
    direction.copy(samples[Math.min(count, i + 1)].at).sub(samples[Math.max(0, i - 1)].at).normalize();
  }

  for (const [i, sample] of samples.entries()) {
    const [before, after] = [samples[Math.max(0, i - 2)], samples[Math.min(count, i + 2)]];
    sample.bend = before.direction.angleTo(after.direction) / ((4 * length) / count);
  }

  return samples;
}
