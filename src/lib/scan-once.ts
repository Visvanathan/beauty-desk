import "server-only";

/**
 * Count a poster scan at most once per visitor per day. Kept in process memory: it is an analytics
 * nicety, not a security control, so a restart or a second instance only makes the count a little
 * higher. Next's link prefetch and a person reloading the page no longer inflate it.
 */
const seen = new Map<string, string>();

export function onceADay(key: string, day = new Date().toISOString().slice(0, 10)): boolean {
  if (seen.get(key) === day) return false;
  seen.set(key, day);
  if (seen.size > 20_000) {
    for (const [k, d] of seen) if (d !== day) seen.delete(k);
  }
  return true;
}
