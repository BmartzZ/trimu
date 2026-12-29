"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AppAreaError({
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
        rota: typeof window !== "undefined" ? window.location.pathname : "/app",
        mensagem: error?.message || "Erro inesperado no painel interno",
        digest: error?.digest ?? null,
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-danger-border/70 bg-surface p-8 text-center shadow-calm space-y-5 my-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-danger-border bg-danger-bg text-danger-ink">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold tracking-tight text-ink">
          Não foi possível carregar esta tela
        </h1>
        <p className="text-sm text-ink-muted">
          O erro foi registrado automaticamente para análise. Verifique sua conexão e tente novamente.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2.5">
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Tentar novamente
        </button>
        <Link
          href="/app"
          className="inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-input px-4 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Voltar ao painel
        </Link>
      </div>
    </div>
  );
}
