import { mapNamed } from "../../maps/maps.ts";
import { pointSun } from "../../src/world/sun.ts";
import { cleanSheet } from "./streets.ts";

// Runs as a child process of build.ts, so that several sheets are cleaned at once.
const config = mapNamed(process.argv[2]);
pointSun(config.sun);
await cleanSheet(config, process.argv[3]);
