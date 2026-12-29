"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, LogIn, RefreshCw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isLoggingOut, LOGOUT_EVENT } from "@/lib/logout-signal";

export const SESSION_EXPIRED_EVENT = "trimu:session-expired";
export const NETWORK_ERROR_EVENT = "trimu:network-error";

const CHECK_INTERVAL_MS = 60_000;
const REFRESH_THRESHOLD_SEC = 5 * 60;

export function emitSessionExpired(reason?: string) {
  if (typeof window === "undefined" || isLoggingOut()) return;
  window.dispatchEvent(
    new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { reason } })
  );
}

export function emitNetworkError(reason?: string) {
  if (typeof window === "undefined" || isLoggingOut()) return;
  window.dispatchEvent(
    new CustomEvent(NETWORK_ERROR_EVENT, { detail: { reason } })
  );
}

type BannerState = null | {
  kind: "expiring" | "expired";
  message: string;
};

export function SessionGuard() {
  const pathname = usePathname();
  const [banner, setBanner] = useState<BannerState>(null);
  const [retrying, setRetrying] = useState(false);
  const [dismissedExpiring, setDismissedExpiring] = useState(false);
  const checkingRef = useRef(false);

  const checkAndRefreshSession = useCallback(async (forceRefresh = false) => {
    if (isLoggingOut() || checkingRef.current) return;
    checkingRef.current = true;
    try {
      const supabase = createClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (isLoggingOut()) return;

      if (sessionError) {
        setBanner({
          kind: "expired",
          message:
            "Não foi possível confirmar sua sessão. Seus rascunhos ficam salvos neste navegador.",
        });
        return;
      }

      if (!session) {
        setBanner({
          kind: "expired",
          message:
            "Sua sessão expirou. Seus rascunhos ficam salvos neste navegador — entre novamente para continuar.",
        });
        return;
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const expiresIn = (session.expires_at ?? 0) - nowSec;

      if (forceRefresh || expiresIn < REFRESH_THRESHOLD_SEC) {
        const { data: refreshed, error: refreshError } =
          await supabase.auth.refreshSession();

        if (isLoggingOut()) return;

        if (refreshError || !refreshed.session) {
          setBanner({
            kind: "expired",
            message:
              "Sua sessão expirou e não pôde ser renovada. Seus rascunhos ficam salvos neste navegador.",
          });
          return;
        }
      }

      setBanner(null);
      setDismissedExpiring(false);
    } catch {
      if (!isLoggingOut()) {
        setBanner((prev) =>
          prev?.kind === "expired"
            ? prev
            : {
                kind: "expiring",
                message:
                  "Conexão instável ao renovar sua sessão. Seus rascunhos continuam protegidos.",
              }
        );
      }
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (isLoggingOut()) return;
      if (event === "SIGNED_OUT" || (!session && event === "TOKEN_REFRESHED")) {
        setBanner({
          kind: "expired",
          message:
            "Sua sessão expirou. Seus rascunhos ficam salvos neste navegador — entre novamente para continuar.",
        });
      } else if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") {
        setBanner(null);
        setDismissedExpiring(false);
      }
    });

    const onSessionExpired = () => {
      if (isLoggingOut()) return;
      setBanner({
        kind: "expired",
        message:
          "Sua sessão expirou. Seus rascunhos ficam salvos neste navegador — entre novamente para continuar.",
      });
    };

    const onLogout = () => {
      setBanner(null);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkAndRefreshSession(false);
      }
    };

    const onOnline = () => {
      void checkAndRefreshSession(true);
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    window.addEventListener(LOGOUT_EVENT, onLogout);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkAndRefreshSession(false);
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
      window.removeEventListener(LOGOUT_EVENT, onLogout);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.clearInterval(interval);
    };
  }, [checkAndRefreshSession]);

  if (!banner) return null;
  if (banner.kind === "expiring" && dismissedExpiring) return null;

  const loginHref = `/login?next=${encodeURIComponent(pathname || "/app")}`;

  async function handleRetry() {
    setRetrying(true);
    await checkAndRefreshSession(true);
    setRetrying(false);
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-[1.5px] z-50 px-3 pt-2 md:pl-[calc(16rem+1rem)] md:pr-4 pointer-events-none"
    >
      <div
        className={`pointer-events-auto mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-pop backdrop-blur-md ${
          banner.kind === "expired"
            ? "border-danger-border bg-danger-bg/95 text-danger-ink"
            : "border-warning-border bg-warning-bg/95 text-warning-ink"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="leading-snug font-medium">{banner.message}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={retrying}
            onClick={handleRetry}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/25 bg-surface/80 px-2.5 font-semibold text-ink transition hover:bg-surface disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} />
            Tentar renovar
          </button>
          <a
            href={loginHref}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 font-bold text-on-accent transition hover:bg-accent-hover"
          >
            <LogIn className="h-3.5 w-3.5" />
            Entrar novamente
          </a>
          {banner.kind === "expiring" && (
            <button
              type="button"
              onClick={() => setDismissedExpiring(true)}
              aria-label="Dispensar aviso"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
