import { createWriteStream } from "node:fs";
import { mkdir, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";

const PARALLEL_DOWNLOADS = 4;
const MAX_ATTEMPTS = 4;

async function fileSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

async function remoteSize(url: string): Promise<number> {
  const response = await fetch(url, { method: "HEAD" });

  if (!response.ok) {
    throw new Error(`HEAD ${url}: ${response.status}`);
  }

  return Number(response.headers.get("content-length"));
}

/** Downloads a file, resuming a partial one, and verifies the final size. */
export async function download(url: string, target: string): Promise<void> {
  const expected = await remoteSize(url);

  if ((await fileSize(target)) === expected) {
    return;
  }

  const partial = `${target}.part`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const offset = await fileSize(partial);

    if (offset < expected) {
      try {
        const response = await fetch(url, { headers: { Range: `bytes=${offset}-` } });

        if (!response.ok || !response.body) {
          throw new Error(`GET ${url}: ${response.status}`);
        }

        const resumed = response.status === 206;

        await pipeline(
          Readable.fromWeb(response.body as never),
          createWriteStream(partial, { flags: resumed ? "a" : "w" }),
        );
      } catch (error) {
        console.warn(`attempt ${attempt} failed for ${url}:`, (error as Error).message);
      }
    }

    if ((await fileSize(partial)) === expected) {
      await rename(partial, target);

      return;
    }
  }

  throw new Error(`could not download ${url}`);
}

export async function fetchSheets(config: MapConfig): Promise<void> {
  const directory = join("data/raw", config.id);
  const queue = [...config.sheets];
  let done = 0;

  await mkdir(directory, { recursive: true });

  const worker = async () => {
    for (let sheet = queue.shift(); sheet; sheet = queue.shift()) {
      await download(`${config.sheetBaseUrl}${sheet}.zip`, join(directory, `${sheet}.zip`));
      done++;
      console.log(`[${done}/${config.sheets.length}] ${sheet}`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
}

if (import.meta.main) {
  for (const config of wantedMaps(process.argv)) {
    await fetchSheets(config);
  }
}
