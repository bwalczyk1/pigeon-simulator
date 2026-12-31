import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Track } from "../src/life/track.ts";

describe("Track", () => {
  const points = [[0, 5, 0], [40, 5, 0], [60, 20, 20], [60, 20, 60]].map(([x, y, z], i) => ({ at: new Vector3(x, y, z), room: i }));

  it("leads smoothly through all of its points", () => {
    const track = new Track(points);

    for (const [i, { at, room }] of points.entries()) {
      expect(track.at(track.ways[i]).distanceTo(at)).toBeLessThan(0.05);
      expect(track.roomAt(track.ways[i])).toBeCloseTo(room, 1);
    }

    for (let way = 1; way < track.length; way++) {
      expect(track.at(way).distanceTo(track.at(way - 1))).toBeGreaterThan(0.97);
      expect(track.directionAt(way).angleTo(track.directionAt(way - 1))).toBeLessThan(0.2);
    }

    expect(track.bendAt(track.ways[1] + 3)).toBeGreaterThan(track.bendAt(8) * 2);
  });

  it("counts a short cut like the way that it saves", () => {
    const [a, b, c, d] = points;
    const track = new Track([{ ...a, mark: 0 }, { ...b, mark: 40 }, { ...c, stop: 2 }, { ...d, mark: 240 }]);

    expect(track.markAt(track.ways[1])).toBeCloseTo(40, 0);
    expect(track.markAt((track.ways[1] + track.length) / 2)).toBeCloseTo(140, 0);
    expect(track.markAt(track.length)).toBeCloseTo(240, 5);
    expect(track.stops).toEqual([{ way: track.ways[2], seconds: 2 }]);
  });
});
