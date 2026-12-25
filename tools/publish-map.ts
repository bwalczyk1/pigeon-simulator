import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MAPS = "public/maps";
const RELEASE = "map";
/** Tells the deployment which map belongs to the code; part of the repository. */
const NAME_FILE = "maps/archive.txt";

const NOTES = `Built maps, too large for the repository. \`npm run map:publish\` uploads them, the deployment uses them.

3D model: Head Office of Geodesy and Cartography (GUGiK), geoportal.gov.pl, processed.
Positions of street furniture and outlines: © OpenStreetMap contributors, available under the Open Database License.`;

const gh = (...args: string[]) => execFileSync("gh", args, { encoding: "utf8" }).trim();

/** Names the map after its content, so that it is uploaded only when it has changed. */
async function nameMap(): Promise<string> {
  const files = (await readdir(MAPS, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

  const hash = createHash("sha256");

  for (const file of files) {
    hash.update(`${file}\n`).update(await readFile(file));
  }

  return `map-${hash.digest("hex").slice(0, 12)}.tar`;
}

async function upload(name: string): Promise<void> {
  const releases = JSON.parse(gh("release", "list", "--json", "tagName")) as { tagName: string }[];

  if (!releases.some(({ tagName }) => tagName === RELEASE)) {
    gh("release", "create", RELEASE, "--title", "Map data", "--notes", NOTES, "--prerelease");
  }

  const { assets } = JSON.parse(gh("release", "view", RELEASE, "--json", "assets")) as { assets: { name: string }[] };

  if (assets.some((asset) => asset.name === name)) {
    console.log(`${name} has been uploaded before`);

    return;
  }

  const archive = join("data", name);
  console.log(`uploading ${name}`);

  // Without this macOS adds its own files with extended attributes.
  execFileSync("tar", ["-cf", archive, "--exclude", ".DS_Store", "-C", "public", "maps"], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });

  try {
    gh("release", "upload", RELEASE, archive);
  } finally {
    await rm(archive);
  }
}

if (!existsSync(join(MAPS, "krakow-rynek/manifest.json"))) {
  throw new Error('the map is not built, run "npm run map:build" first');
}

const name = await nameMap();
await upload(name);
await writeFile(NAME_FILE, `${name}\n`);
console.log(`commit ${NAME_FILE}, the next release will use this map`);
