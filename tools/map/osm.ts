import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import { project, systemNamed } from "./coordinates.ts";

const API = "https://overpass-api.de/api/interpreter";

export type Point = [x: number, z: number];

export interface OsmObject {
  id: number;
  tags: Record<string, string>;
  /** One point for nodes, the outline for ways. Game space. */
  points: Point[];
}

interface RawElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  geometry?: { lat: number; lon: number }[];
  members?: { role: string; geometry?: { lat: number; lon: number }[] }[];
}

function buildQuery({ osmBounds, square, sea }: MapConfig): string {
  const { south, west, north, east } = osmBounds;
  const wanted = [...(square ? [...square.outlines, square.fountain] : []), ...(sea?.coast ?? [])];
  // These may reach beyond the map or begin outside of it.
  const outlines = wanted.map((id) => `way(${id})(-90,-180,90,180);`).join("");

  return `
    [out:json][timeout:60][bbox:${south},${west},${north},${east}];
    (
      node[highway=street_lamp];
      way[highway];
      way[amenity=parking];
      nwr[amenity~"^(bench|waste_basket)$"];
      node[natural=tree];
      node[shop=florist];
      node[barrier=bollard];
      way[building];
      relation[building];
      way[landuse=grass];
      way[natural=beach];
      way[leisure~"^(park|garden)$"];
      way["building:part"];
      way[amenity=marketplace];
      way[railway=funicular];
      wr[natural=wood];
      wr[landuse=forest];
      way[barrier=wall];
      ${outlines}
    );
    out body geom;
  `;
}

/** Downloads street furniture and outlines once; delete the file in data/raw to refresh them. */
export async function loadOsm(config: MapConfig): Promise<OsmObject[]> {
  const directory = join("data/raw", config.id);
  const file = join(directory, "osm.json");

  if (!existsSync(file)) {
    await mkdir(directory, { recursive: true });

    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "map-build/1.0" },
      body: `data=${encodeURIComponent(buildQuery(config))}`,
    });

    if (!response.ok) {
      throw new Error(`OpenStreetMap: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();

    if (!JSON.parse(text).elements?.length) {
      throw new Error("OpenStreetMap returned no objects");
    }

    await writeFile(`${file}.part`, text);
    await rename(`${file}.part`, file);
  }

  const { elements } = JSON.parse(await readFile(file, "utf8")) as { elements: RawElement[] };

  const system = systemNamed(config.system);

  const toGame = (points: { lat: number; lon: number }[]) =>
    points.map((point): Point => {
      const { e, n } = project(point.lat, point.lon, system);

      return [e - config.origin.e, config.origin.n - n];
    });

  return elements.flatMap(({ id, tags = {}, lat, lon, geometry, members }): OsmObject[] => {
    if (members) {
      // Buildings with courtyards; only their outer walls are of interest.
      return members
        .filter((member) => member.role === "outer" && member.geometry)
        .map((member) => ({ id, tags, points: toGame(member.geometry!) }));
    }

    return [{ id, tags, points: toGame(geometry ?? [{ lat: lat!, lon: lon! }]) }];
  });
}

/** Whether a point lies within an outline. */
export function isInside([x, z]: Point, outline: Point[]): boolean {
  let inside = false;

  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[j];

    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
      inside = !inside;
    }
  }

  return inside;
}

export function middle(points: Point[]): Point {
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);

  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
}
