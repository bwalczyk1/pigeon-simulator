import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";

/** Keeps what was published before, so that only changed files are sent the next time. */
const STORE = "data/pages.git";
const BUILD = "dist";
const BRANCH = "gh-pages";
const AUTHOR = { name: "pigeon-simulator", email: "pigeon-simulator@users.noreply.github.com" };

function git(...args: string[]): string {
  return execFileSync("git", ["-c", "core.compression=1", "--git-dir", STORE, "--work-tree", BUILD, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 1 << 26,

    env: {
      ...process.env,
      GIT_AUTHOR_NAME: AUTHOR.name,
      GIT_AUTHOR_EMAIL: AUTHOR.email,
      GIT_COMMITTER_NAME: AUTHOR.name,
      GIT_COMMITTER_EMAIL: AUTHOR.email,
    },
  }).trim();
}

/** The last published version, or null when there is none or its history is to be dropped. */
function previous(fresh: boolean): string | null {
  const isPublished = git("for-each-ref", `refs/heads/${BRANCH}`) !== "";

  return isPublished && !fresh ? git("rev-parse", BRANCH) : null;
}

/**
 * Builds the game and publishes it on the branch that GitHub Pages serves. Only files that have changed since the last
 * version are sent. As old maps stay in the history, `fresh` starts a new one and sends everything again.
 */
async function deploy(repository: string, fresh: boolean): Promise<void> {
  if (!existsSync("public/maps/krakow-rynek/manifest.json")) {
    throw new Error('the map is not built, run "npm run map:build" first');
  }

  execFileSync("npm", ["run", "build"], { stdio: "inherit" });
  // Otherwise GitHub would run the files through a site generator.
  await writeFile(`${BUILD}/.nojekyll`, "");

  if (!existsSync(STORE)) {
    execFileSync("git", ["init", "--quiet", "--bare", STORE]);
  }

  git("add", "--all");
  const parent = previous(fresh);
  const commit = git("commit-tree", git("write-tree"), ...(parent ? ["-p", parent] : []), "-m", "published game");
  git("update-ref", `refs/heads/${BRANCH}`, commit);
  git("-c", "http.postBuffer=524288000", "push", "--force", repository, `${BRANCH}:${BRANCH}`);
  console.log(`published ${commit.slice(0, 7)} to ${repository}`);
}

const [repository, option] = process.argv.slice(2);

if (!repository) {
  throw new Error("usage: node tools/deploy.ts <url of the repository that serves the game> [--fresh]");
}

await deploy(repository, option === "--fresh");
