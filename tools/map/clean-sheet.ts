import { mapNamed } from "../../maps/maps.ts";
import { cleanSheet } from "./streets.ts";

// Runs as a child process of build.ts, so that several sheets are cleaned at once.
await cleanSheet(mapNamed(process.argv[2]), process.argv[3]);
