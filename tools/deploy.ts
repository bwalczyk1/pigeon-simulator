import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

const MAPS = "public/maps";
const RELEASE = "map";
const WORKFLOW = "deploy.yml";

const NOTES = `Built maps, too large for the repository. \`npm run deploy\` uploads and uses them.

3D model: Head Office of Geodesy and Cartography (GUGiK), geoportal.gov.pl, processed.
Positions of street furniture and outlines: © OpenStreetMap contributors, available under the Open Database License.`;

/** Runs a program and returns what it prints. */
const read = (program: string, ...args: string[]) => execFileSync(program, args, { encoding: "utf8" }).trim();

/** Runs a program that reports to the terminal itself. */
const run = (program: string, ...args: string[]) => void execFileSync(program, args, { stdio: "inherit" });

/** GitHub builds what it has, so anything that was not pushed would be missing without a word. */
function requirePushedCode(): void {
  run("git", "fetch", "--quiet");

  if (read("git", "status", "--porcelain")) {
    throw new Error("commit your changes first");
  }

  if (read("git", "rev-parse", "HEAD") !== read("git", "rev-parse", "origin/main")) {
    throw new Error("the current commit is not the one on origin/main, push it first");
  }
}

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

async function uploadMap(name: string): Promise<void> {
  const releases = JSON.parse(read("gh", "release", "list", "--json", "tagName")) as { tagName: string }[];

  if (!releases.some(({ tagName }) => tagName === RELEASE)) {
    run("gh", "release", "create", RELEASE, "--title", "Map data", "--notes", NOTES, "--prerelease");
  }

  const { assets } = JSON.parse(read("gh", "release", "view", RELEASE, "--json", "assets")) as { assets: { name: string }[] };

  if (assets.some((asset) => asset.name === name)) {
    console.log(`the map has not changed (${name})`);

    return;
  }

  const archive = join("data", name);
  console.log(`uploading the map (${name})`);

  // Without this macOS adds its own files with extended attributes.
  execFileSync("tar", ["-cf", archive, "--exclude", ".DS_Store", "-C", "public", "maps"], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });

  try {
    run("gh", "release", "upload", RELEASE, archive);
  } finally {
    await rm(archive);
  }
}

/** Lets GitHub build and publish the game from the code on `main` and waits for the result. */
function publish(map: string): void {
  const started = new Date(Date.now() - 5000).toISOString();
  run("gh", "workflow", "run", WORKFLOW, "--ref", "main", "-f", `map=${map}`);
  let id = "";

  // The run shows up in the list a moment later.
  for (let attempt = 0; attempt < 15 && !id; attempt++) {
    execFileSync("sleep", ["2"]);
    id = read("gh", "run", "list", "--workflow", WORKFLOW, "--created", `>=${started}`, "--json", "databaseId", "--jq", ".[0].databaseId // empty");
  }

  if (!id) {
    throw new Error("GitHub did not start the deployment, see the Actions tab");
  }

  run("gh", "run", "watch", id, "--exit-status", "--interval", "10");
  console.log(`published: ${read("gh", "api", "repos/{owner}/{repo}/pages", "--jq", ".html_url")}`);
}

if (!existsSync(join(MAPS, "krakow-rynek/manifest.json"))) {
  throw new Error('the map is not built, run "npm run map:build" first');
}

requirePushedCode();
const map = await nameMap();
await uploadMap(map);
publish(map);
