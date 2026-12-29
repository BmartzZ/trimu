"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";

interface SystemErrItem {
  id: string;
  rota: string;
  mensagem: string;
  created_at: string;
}

export function SystemErrorsAlert() {
  const [errors, setErrors] = useState<SystemErrItem[]>([]);
  const [dismissing, setDismissing] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/system-errors", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { errors: [] }))
      .then((json) => {
        if (active) setErrors((json.errors ?? []) as SystemErrItem[]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (errors.length === 0) return null;

  async function marcarTodosVistos() {
    setDismissing(true);
    try {
      await fetch("/api/admin/system-errors", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolverTodos: true }),
      });
      setErrors([]);
    } finally {
      setDismissing(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning-border bg-warning-bg/70 px-4 py-3 text-xs text-warning-ink">
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold">
            {errors.length === 1
              ? "1 alerta técnico recente registrado"
              : `${errors.length} alertas técnicos recentes registrados`}
          </p>
          <p className="truncate opacity-85">
            Último: <span className="font-mono">{errors[0].rota}</span> — {errors[0].mensagem}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={dismissing}
        onClick={() => void marcarTodosVistos()}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-warning-border bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
      >
        <Check className="h-3.5 w-3.5" />
        Marcar como visto
      </button>
    </div>
  );
}
