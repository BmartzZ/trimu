"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { TrimuLogo } from "@/components/ui/TrimuLogo";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void fetch("/api/errors/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rota: typeof window !== "undefined" ? window.location.pathname : "/",
        mensagem: error?.message || "Erro inesperado na página",
        digest: error?.digest ?? null,
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-12 text-center">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border-subtle bg-surface/95 p-8 shadow-calm">
        <div className="inline-flex items-center gap-2.5">
          <TrimuLogo size={38} />
          <span className="text-xl font-bold tracking-tight text-ink">
            Trimmu<span className="text-accent">.</span>
          </span>
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-danger-border bg-danger-bg text-danger-ink">
          <AlertTriangle className="h-7 w-7" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Algo saiu do esperado
          </h1>
          <p className="text-sm text-ink-muted">
            Já registramos o ocorrido automaticamente (sem dados pessoais de clientes). Tente carregar novamente.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-on-accent hover:bg-accent-hover transition cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Tentar novamente
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border-subtle bg-input px-5 text-sm font-semibold text-ink hover:bg-surface-muted transition"
          >
            Início
          </Link>
        </div>
      </div>
    </main>
  );
}
