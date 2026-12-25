/** Pauses in milliseconds before trying again; mobile connections often fail for a moment only. */
const PAUSES = [400, 1500, 4000];

/** Milliseconds after which a part of the map that still failed is asked for again. */
export const NEXT_CHANCE = 20_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Repeats something that depends on the network until it works, and gives up after a few times. */
export async function retry<T>(attempt: () => Promise<T>, pauses: readonly number[] = PAUSES): Promise<T> {
  for (const pause of pauses) {
    try {
      return await attempt();
    } catch (error) {
      console.info(`trying again in ${pause} ms`, error);
      await wait(pause);
    }
  }

  return attempt();
}
