import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import { PL2000_ZONE_7, project } from "./coordinates.ts";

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
}

function buildQuery({ osmBounds, square }: MapConfig): string {
  const { south, west, north, east } = osmBounds;
  const outlines = square ? [...square.outlines, square.fountain].map((id) => `way(${id});`).join("") : "";

  return `
    [out:json][timeout:60][bbox:${south},${west},${north},${east}];
    (
      node[highway=street_lamp];
      nwr[amenity~"^(bench|waste_basket)$"];
      node[natural=tree];
      node[shop=florist];
      node[barrier=bollard];
      way[building];
      way[landuse=grass];
      way["building:part"];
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

  return elements.map(({ id, tags, lat, lon, geometry }) => ({
    id,
    tags: tags ?? {},

    points: (geometry ?? [{ lat: lat!, lon: lon! }]).map((point): Point => {
      const { e, n } = project(point.lat, point.lon, PL2000_ZONE_7);

      return [e - config.origin.e, config.origin.n - n];
    }),
  }));
}

export function middle(points: Point[]): Point {
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);

  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
}
