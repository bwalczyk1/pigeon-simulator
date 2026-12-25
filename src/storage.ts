/** Where the browser keeps choices and records. */
export type Store = Pick<Storage, "getItem" | "setItem">;

/** Storage of the browser, or null where it is switched off. */
export function browserStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Saved values that still have the type of their default; anything else comes from another version of the game. */
export function load<T extends object>(store: Store | null, key: string, defaults: T): T {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "{}") as Partial<T>;
    const usable = (Object.keys(defaults) as (keyof T)[]).filter((name) => typeof saved[name] === typeof defaults[name]);

    return { ...defaults, ...Object.fromEntries(usable.map((name) => [name, saved[name]])) };
  } catch {
    return { ...defaults };
  }
}

export function save(store: Store | null, key: string, values: object): void {
  try {
    store?.setItem(key, JSON.stringify(values));
  } catch {
    // Private windows may refuse to store anything; the values then hold until the page is closed.
  }
}
