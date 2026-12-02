import "server-only";

/**
 * Fixed-window rate limiting.
 *
 * With UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN set, counters live in Redis and are
 * shared by every instance (required on serverless / a load-balanced setup). Without them the
 * counters are per process, which is fine for one VPS running PM2 in fork mode and weak anywhere
 * else — see README → Hosting. A Redis problem falls back to memory rather than blocking sign-in.
 */
export type RateLimitResult = { ok: boolean; retryAfter: number };

const buckets = new Map<string, { count: number; resetAt: number }>();

function memory(key: string, max: number, windowSeconds: number): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return { ok: true, retryAfter: 0 };
  }

  bucket.count++;
  return { ok: bucket.count <= max, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
}

const redisBase = () => process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "") ?? "";
const redisToken = () => process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";

async function call(base: string, auth: string, commands: unknown[][]): Promise<Array<{ result?: number; error?: string }> | null> {
  const res = await fetch(`${base}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) return null;
  return (await res.json()) as Array<{ result?: number; error?: string }>;
}

async function redis(key: string, max: number, windowSeconds: number): Promise<RateLimitResult | null> {
  const base = redisBase();
  const auth = redisToken();
  if (!base || !auth) return null;
  try {
    const out = await call(base, auth, [["INCR", key], ["TTL", key]]);
    const count = Number(out?.[0]?.result);
    if (!Number.isFinite(count)) return null;
    let ttl = Number(out?.[1]?.result);
    if (ttl < 0) {
      // the INCR made the key: give the window its expiry (a later request never extends it)
      await call(base, auth, [["EXPIRE", key, windowSeconds]]);
      ttl = windowSeconds;
    }
    return { ok: count <= max, retryAfter: count <= max ? 0 : Math.max(1, ttl) };
  } catch (e) {
    console.error("[rate-limit] Redis unavailable, falling back to memory", e);
    return null;
  }
}

export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<RateLimitResult> {
  return (await redis(`bd_rl:${key}`, max, windowSeconds)) ?? memory(key, max, windowSeconds);
}
