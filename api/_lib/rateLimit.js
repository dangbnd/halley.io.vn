// Very small in-memory rate limiter (best-effort).
// Note: on serverless, memory can reset between cold starts, but still helps against bursts.

const buckets = new Map();

export function rateLimit(req, res, { key = "global", limit = 8, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const b = buckets.get(key) || { resetAt: now + windowMs, count: 0 };

  if (now > b.resetAt) {
    b.resetAt = now + windowMs;
    b.count = 0;
  }

  b.count += 1;
  buckets.set(key, b);

  const remaining = Math.max(0, limit - b.count);
  res.setHeader("X-RateLimit-Limit", String(limit));
  res.setHeader("X-RateLimit-Remaining", String(remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(b.resetAt / 1000)));

  if (b.count > limit) {
    res.statusCode = 429;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "RATE_LIMITED" }));
    return false;
  }

  return true;
}
