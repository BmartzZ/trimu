"use client";

import { useEffect, useState } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

export function ModalPinAdmin({
  open,
  titulo,
  descricao,
  confirmLabel = "Confirmar",
  busy = false,
  error,
  bloqueadoAte,
  onClose,
  onConfirm,
}: {
  open: boolean;
  titulo: string;
  descricao: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  bloqueadoAte?: string | null;
  onClose: () => void;
  onConfirm: (payload: { pin: string; motivo: string }) => void;
}) {
  const [pin, setPin] = useState("");
  const [motivo, setMotivo] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEscapeKey(open, onClose);

  const targetMs = bloqueadoAte ? new Date(bloqueadoAte).getTime() : NaN;
  const restanteMs =
    open && !Number.isNaN(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const isBloqueado = restanteMs > 0;

  // #13: Contagem regressiva ao vivo quando PIN estiver bloqueado
  useEffect(() => {
    if (!open || Number.isNaN(targetMs)) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, targetMs]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isBloqueado) return;
    if (motivo.trim().length < 3) {
      setLocalError("Informe o motivo da alteração (mín. 3 caracteres).");
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setLocalError("Digite o PIN de 4 números.");
      return;
    }
    setLocalError(null);
    onConfirm({ pin, motivo: motivo.trim() });
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet w-full max-w-sm rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink">{titulo}</h3>
              <p className="mt-0.5 text-xs text-ink-muted">{descricao}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {(localError || error || isBloqueado) && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
            {isBloqueado
              ? `PIN bloqueado temporariamente. Tente novamente em ${formatRemaining(restanteMs)}.`
              : localError || error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="pin-motivo" className="block text-xs font-medium text-ink">
              Motivo obrigatório
            </label>
            <textarea
              id="pin-motivo"
              rows={2}
              required
              minLength={3}
              disabled={isBloqueado}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setLocalError(null);
              }}
              placeholder="Ex.: erro na forma de pagamento / cliente pediu ajuste"
              className="w-full rounded-xl border border-border-subtle bg-input px-3 py-2 text-xs focus:border-accent focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="pin-digits" className="block text-xs font-medium text-ink">
              PIN do administrador (4 dígitos)
            </label>
            <input
              id="pin-digits"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              disabled={isBloqueado}
              autoComplete="off"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                setLocalError(null);
              }}
              placeholder="••••"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-center text-base font-bold tracking-[0.5em] tabular-nums focus:border-accent focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 flex-1 rounded-xl border border-border-subtle text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || isBloqueado}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isBloqueado ? `Aguarde ${formatRemaining(restanteMs)}` : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
