import { describe, expect, it } from "vitest";
import { Settings } from "../src/settings.ts";

function memory(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe("Settings", () => {
  it("draws a lighter picture on phones until the player decides otherwise", () => {
    const phone = new Settings(memory(), true);
    expect(phone.quality).toBe("low");
    expect(new Settings(memory(), false).quality).toBe("high");

    phone.set("quality", "medium");
    expect(phone.quality).toBe("medium");
  });

  it("remembers choices and tells about changes", () => {
    const store = memory();
    const settings = new Settings(store, false);
    let changes = 0;
    settings.onChange(() => changes++);
    settings.set("volume", 0.2);

    expect(changes).toBe(1);
    expect(new Settings(store, false).get("volume")).toBe(0.2);
  });

  it("survives broken and foreign data", () => {
    const broken = new Settings(memory({ "pigeon-simulator.settings": "{oops" }), false);
    expect(broken.get("volume")).toBe(0.7);

    const foreign = new Settings(memory({ "pigeon-simulator.settings": '{"volume":"loud","quality":"ultra"}' }), false);
    expect(foreign.get("volume")).toBe(0.7);
    expect(foreign.quality).toBe("high");
  });

  it("works without any storage", () => {
    const settings = new Settings(null, false);
    settings.set("invertY", true);

    expect(settings.get("invertY")).toBe(true);
  });
});
