import { createAdminClient } from "@/lib/supabase/admin";

interface RateEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateEntry>();
let lastCleanupAt = Date.now();

function cleanupExpired(now: number) {
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit({
  key,
  max,
  windowMs,
}: {
  key: string;
  max: number;
  windowMs: number;
}): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  cleanupExpired(now);

  const cur = buckets.get(key);
  if (!cur || cur.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }

  if (cur.count >= max) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((cur.resetAt - now) / 1000)),
    };
  }

  cur.count += 1;
  return { ok: true, retryAfterSec: 0 };
}

/**
 * S12: Rate limit persistente no Postgres (sobrevive a cold starts serverless).
 * Faz fallback automático para memória caso a migration 0023 ainda não tenha sido aplicada.
 */
export async function checkRateLimitPersistent({
  key,
  max,
  windowMs,
}: {
  key: string;
  max: number;
  windowMs: number;
}): Promise<{ ok: boolean; retryAfterSec: number }> {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit_db", {
      p_key: key.slice(0, 160),
      p_max: max,
      p_window_sec: windowSec,
    });
    if (!error && data && typeof data === "object") {
      const d = data as { ok?: boolean; retryAfterSec?: number };
      return {
        ok: Boolean(d.ok),
        retryAfterSec: Number(d.retryAfterSec ?? 0),
      };
    }
  } catch {
    // Fallback para memória se DB indisponível ou migration 0023 pendente
  }
  return checkRateLimit({ key, max, windowMs });
}
