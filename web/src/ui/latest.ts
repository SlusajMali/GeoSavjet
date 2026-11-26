// Drops answers that arrive after a newer request, or after cancel(). No DOM, no imports, so node tests can use it.
export const STALE: unique symbol = Symbol("stale");

/** Only the newest call resolves to its value; an older one that settles later resolves to STALE. `cancel()` makes every call still on its way resolve to STALE. */
export function latestOnly<T>(): ((p: Promise<T>) => Promise<T | typeof STALE>) & { cancel(): void } {
  let seq = 0;
  const run = async (p: Promise<T>) => {
    const mine = ++seq;
    const v = await p;
    return mine === seq ? v : STALE;
  };
  run.cancel = () => { seq++; };
  return run;
}
