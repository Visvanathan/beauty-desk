/** "5 minutes ago", "3 days ago": like Carbon's diffForHumans in the original panel. */
export function ago(date: Date, now = new Date()): string {
  const s = Math.round((now.getTime() - date.getTime()) / 1000);
  if (s < 0) return "just now";
  const units: [number, string][] = [
    [31_536_000, "year"],
    [2_592_000, "month"],
    [604_800, "week"],
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${name}${n === 1 ? "" : "s"} ago`;
  }
  return s < 10 ? "just now" : `${s} seconds ago`;
}

/** "in 5 hours", for times in the future. */
export function until(date: Date, now = new Date()): string {
  const past = ago(new Date(now.getTime() - (date.getTime() - now.getTime())), now);
  return past === "just now" ? "in a moment" : `in ${past.replace(/ ago$/, "")}`;
}

/** Midnight-independent "n days ago" for date filters. */
export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
