import { describe, expect, it } from "vitest";
import { introOf, isNewer, NEWS, type News, takeNews } from "../src/news.ts";
import { Settings } from "../src/settings.ts";
import type { Store } from "../src/storage.ts";

const entry = (version: string): News => ({ version, changes: [["🐦", `Change in ${version}`]] });
const OLD = [entry("0.3.0")];
const CURRENT = [entry("0.10.0"), entry("0.4.0"), ...OLD];
const yes = async () => true;
const no = async () => false;

function memory(): Store {
  const values = new Map<string, string>();

  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

const versions = async (...input: Parameters<typeof takeNews>) => (await takeNews(...input)).map(({ version }) => version);

describe("news", () => {
  it("compare versions as numbers", () => {
    expect(isNewer("0.10.0", "0.9.5")).toBe(true);
    expect(isNewer("1.0.0", "0.9.5")).toBe(true);
    expect(isNewer("0.3.0", "0.3.0")).toBe(false);
    expect(isNewer("0.3.0", "0.3.1")).toBe(false);
  });

  it("are not for new players, who get to know the next ones", async () => {
    const store = memory();
    expect(await versions(store, no, OLD)).toEqual([]);
    // By now the map is there, which must not make the player look like an old one.
    expect(await versions(store, yes, OLD)).toEqual([]);
    expect(await versions(store, yes, CURRENT)).toEqual(["0.10.0", "0.4.0"]);
    expect(await versions(store, yes, CURRENT)).toEqual([]);
  });

  it("recognise players of older versions by the downloaded map", async () => {
    const store = memory();
    expect(await versions(store, yes, CURRENT)).toEqual(["0.10.0"]);
    expect(await versions(store, yes, CURRENT)).toEqual([]);
  });

  it("recognise them by their settings, too", async () => {
    const store = memory();
    new Settings(store, false).set("volume", 0.4);

    expect(await versions(store, no, CURRENT)).toEqual(["0.10.0"]);
  });

  it("do not come up again and again where nothing can be saved", async () => {
    const refusing: Store = {
      getItem: () => null,

      setItem: () => {
        throw new Error("no space");
      },
    };

    expect(await versions(null, yes, CURRENT)).toEqual([]);
    expect(await versions(refusing, yes, CURRENT)).toEqual([]);
  });

  it("are listed from the newest version on", () => {
    for (const [i, { version, changes }] of NEWS.entries()) {
      expect(changes.length).toBeGreaterThan(0);
      expect(i === 0 || isNewer(NEWS[i - 1].version, version)).toBe(true);
    }
  });

  it("have a sentence above them that fits, also when the version has none of its own", () => {
    expect(introOf({ ...entry("0.6.0"), intro: "Something special." })).toBe("Something special.");
    expect(introOf(entry("0.6.0")).length).toBeGreaterThan(10);
  });
});
