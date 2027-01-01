import { krakowRynek } from "./krakow-rynek/map.config.ts";
import type { MapConfig } from "./map-config.ts";
import { sopotMolo } from "./sopot-molo/map.config.ts";
import { zakopane } from "./zakopane/map.config.ts";

export const MAPS: readonly MapConfig[] = [krakowRynek, sopotMolo, zakopane];

export function mapNamed(id: string): MapConfig {
  const config = MAPS.find((map) => map.id === id);

  if (!config) {
    throw new Error(`there is no map "${id}", only ${MAPS.map((map) => map.id).join(", ")}`);
  }

  return config;
}

/** The maps named in the arguments of a script, or all of them. */
export function wantedMaps(argv: readonly string[]): readonly MapConfig[] {
  const names = argv.slice(2).filter((argument) => !argument.startsWith("--"));

  return names.length > 0 ? names.map(mapNamed) : MAPS;
}
