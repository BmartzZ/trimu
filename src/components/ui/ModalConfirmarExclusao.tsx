"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

/**
 * Componente reutilizável de proteção contra exclusão em massa ou sensível (S4).
 * Lista exatamente quais/quantos itens serão afetados e exige confirmação explícita
 * (checkbox ou digitar "APAGAR").
 */
export function ModalConfirmarExclusao({
  open,
  titulo,
  descricao,
  itens,
  modoConfirmacao = "checkbox",
  textoBotaoConfirmar = "Confirmar exclusão",
  busy = false,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  titulo: string;
  descricao: string;
  itens: string[];
  modoConfirmacao?: "checkbox" | "digitar_apagar";
  textoBotaoConfirmar?: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [typed, setTyped] = useState("");

  useEscapeKey(open, onClose);

  if (!open) return null;

  const liberado =
    modoConfirmacao === "digitar_apagar"
      ? typed.trim().toUpperCase() === "APAGAR"
      : checked;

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
        className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-danger-border/80 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger-bg text-danger-ink">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink">{titulo}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                {descricao}
              </p>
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

        <div className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {itens.length} {itens.length === 1 ? "item afetado" : "itens afetados"}
          </p>
          <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-ink">
            {itens.slice(0, 20).map((item, idx) => (
              <li key={`${item}-${idx}`} className="truncate">
                • {item}
              </li>
            ))}
            {itens.length > 20 && (
              <li className="text-[11px] italic text-ink-muted">
                ... e mais {itens.length - 20} item(ns).
              </li>
            )}
          </ul>
        </div>

        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
            {error}
          </div>
        )}

        {modoConfirmacao === "digitar_apagar" ? (
          <div className="space-y-1.5">
            <label htmlFor="s4-confirm-input" className="block text-xs text-ink-muted">
              Digite <strong className="font-mono text-danger-ink">APAGAR</strong>{" "}
              para confirmar:
            </label>
            <input
              id="s4-confirm-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="APAGAR"
              autoComplete="off"
              className="h-10 w-full rounded-xl border border-danger-border bg-input px-3 font-mono text-sm uppercase tracking-wider text-ink focus:border-danger-ink focus:outline-none"
            />
          </div>
        ) : (
          <label className="flex items-start gap-2.5 text-xs text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-danger-ink"
            />
            <span>
              Confirmo que revisei os itens acima e desejo prosseguir com esta
              ação.
            </span>
          </label>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 flex-1 rounded-xl border border-border-subtle text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || !liberado}
            onClick={onConfirm}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-danger-ink text-xs font-bold text-canvas transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            {textoBotaoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
