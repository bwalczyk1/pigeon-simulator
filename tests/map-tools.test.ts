import { describe, expect, it } from "vitest";
import { pl2000, project, systemNamed } from "../tools/map/coordinates.ts";
import { joinPieces, parseMtl, parseObj } from "../tools/map/obj.ts";

const encode = (text: string) => new TextEncoder().encode(text);

describe("project", () => {
  it("places the central meridian at the false easting", () => {
    const { e } = project(50, 21, pl2000(7));

    expect(e).toBeCloseTo(7500000, 6);
  });

  it("puts the Town Hall Tower inside its mesh sheet", () => {
    const { e, n } = project(50.0614744, 19.9364146, pl2000(7));

    expect(Math.floor(e / 200) * 2).toBe(74238);
    expect(n).toBeGreaterThan(5547780);
    expect(n).toBeLessThan(5547820);
  });

  it("measures one arc minute of latitude as about 1853 m", () => {
    const south = project(50, 20, pl2000(7));
    const north = project(50 + 1 / 60, 20, pl2000(7));

    expect(north.n - south.n).toBeGreaterThan(1850);
    expect(north.n - south.n).toBeLessThan(1857);
  });
});

describe("systemNamed", () => {
  it("knows both systems of the country", () => {
    expect(systemNamed("PL-2000/6")).toEqual(pl2000(6));

    // The top of Giewont in PL-1992.
    const { e, n } = project(49.2509, 19.934, systemNamed("PL-1992"));

    expect(Math.hypot(e - 567950, n - 154130)).toBeLessThan(5);
  });
});

describe("parseObj", () => {
  const origin = { e: 7423920, n: 5547810, h: 200 };

  it("converts to game space without losing precision", () => {
    const mesh = parseObj(encode("v 7423920.0913696289 5547809.4736843109 252.55686187744141\n"), origin);

    expect(mesh.positions[0]).toBeCloseTo(0.0913696, 6);
    expect(mesh.positions[1]).toBeCloseTo(52.5568619, 6);
    expect(mesh.positions[2]).toBeCloseTo(0.5263157, 6);
  });

  it("reads negative and exponent notation", () => {
    const mesh = parseObj(encode("vt -1.5e-3 2.5E2\n"), origin);

    expect(mesh.uvs[0]).toBeCloseTo(-0.0015, 9);
    expect(mesh.uvs[1]).toBe(250);
  });

  it("splits faces into groups and triangulates polygons", () => {
    const mesh = parseObj(
      encode(
        [
          "mtllib a.mtl",
          "v 0 0 0",
          "v 1 0 0",
          "v 1 1 0",
          "v 0 1 0",
          "vt 0 0",
          "vt 1 1",
          "usemtl first",
          "f 1/1 2/2 3/1",
          "usemtl second",
          "f 1/1/1 2/2/1 3/1/1 4/2/1 ",
        ].join("\r\n"),
      ),
      { e: 0, n: 0, h: 0 },
    );

    expect(mesh.groups).toEqual([
      { material: "first", start: 0, count: 3 },
      { material: "second", start: 3, count: 6 },
    ]);

    expect([...mesh.cornerPositions]).toEqual([0, 1, 2, 0, 1, 2, 0, 2, 3]);
    expect([...mesh.cornerUvs]).toEqual([0, 1, 0, 0, 1, 0, 0, 0, 1]);
  });
});

describe("parseObj with a material that is named more than once", () => {
  it("puts everything with the same picture into one group", () => {
    const faces = ["usemtl a", "f 1/1 2/1 3/1", "usemtl b", "f 2/1 3/1 4/1", "usemtl a", "f 3/1 4/1 1/1"];
    const mesh = parseObj(encode(["v 0 0 0", "v 1 0 0", "v 1 1 0", "v 0 1 0", "vt 0 0", ...faces].join("\n")), { e: 0, n: 0, h: 0 });

    expect(mesh.groups).toEqual([
      { material: "a", start: 0, count: 6 },
      { material: "b", start: 6, count: 3 },
    ]);

    expect([...mesh.cornerPositions]).toEqual([0, 1, 2, 2, 3, 0, 1, 2, 3]);
  });
});

describe("joinPieces", () => {
  const piece = (material: string, lines: string[]) => parseObj(encode([...lines, "vt 0 0", "vt 1 1", `usemtl ${material}`, "f 1/1 2/2 3/1"].join("\n")), { e: 0, n: 0, h: 0 });
  const lower = piece("lower", ["v 0 0 0", "v 1 0 1", "v 1 1 1"]);
  const upper = piece("upper", ["v 1 0 1", "v 1 1 1", "v 0 1 2"]);
  const splinter = piece("splinter", ["v 0 0 -300", "v 1 0 -300", "v 1 1 -301"]);

  it("lets the pieces share the points on their seam", () => {
    const mesh = joinPieces([lower, upper]);

    expect(mesh.positions.length / 3).toBe(4);
    expect([...mesh.cornerPositions]).toEqual([0, 1, 2, 1, 2, 3]);
    expect([...mesh.cornerUvs]).toEqual([0, 1, 0, 2, 3, 2]);

    expect(mesh.groups).toEqual([
      { material: "lower", start: 0, count: 3 },
      { material: "upper", start: 3, count: 3 },
    ]);
  });

  it("drops splinters far below the ground", () => {
    expect(joinPieces([lower, splinter, upper]).groups.map(({ material }) => material)).toEqual(["lower", "upper"]);
  });

  it("leaves a sheet alone that is one piece", () => {
    expect(joinPieces([lower])).toBe(lower);
  });
});

describe("parseMtl", () => {
  it("maps materials to textures", () => {
    const textures = parseMtl("newmtl tex-0\nKd 1 1 1\nmap_Kd a-0.jpg\nnewmtl tex-1\nmap_Kd a-1.jpg\n");

    expect(textures.get("tex-0")).toBe("a-0.jpg");
    expect(textures.get("tex-1")).toBe("a-1.jpg");
  });
});
