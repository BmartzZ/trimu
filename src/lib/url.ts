import { headers } from "next/headers";

/**
 * Resolve a URL base pública do app (sem barra final):
 * 1) NEXT_PUBLIC_APP_URL se definida e não for localhost em produção
 * 2) Headers da requisição atual (x-forwarded-proto + host)
 * 3) VERCEL_URL se existir
 * 4) Fallback local
 */
export async function getRequestAppUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (configured && !(process.env.VERCEL && configured.includes("localhost"))) {
    return configured;
  }

  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) {
      const proto =
        h.get("x-forwarded-proto") ??
        (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
      return `${proto}://${host}`.replace(/\/$/, "");
    }
  } catch {
    // headers() fora de request context
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  }

  return configured || "http://127.0.0.1:3000";
}

export function getAppUrlFromRequest(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (configured && !(process.env.VERCEL && configured.includes("localhost"))) {
    return configured;
  }

  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto") ??
      (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${proto}://${host}`.replace(/\/$/, "");
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  }

  return configured || "http://127.0.0.1:3000";
}
