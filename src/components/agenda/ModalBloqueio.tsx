"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { Barbeiro } from "@/types/database";

export function ModalBloqueio({
  open,
  onClose,
  onSaved,
  isDono,
  barbeiros,
  defaultData,
  defaultBarbeiroId,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  isDono: boolean;
  barbeiros: Barbeiro[];
  defaultData: string;
  defaultBarbeiroId: string | null;
}) {
  const [escopo, setEscopo] = useState<string>(
    isDono ? (defaultBarbeiroId ?? "loja") : (barbeiros[0]?.id ?? "")
  );
  const [data, setData] = useState(defaultData);
  const [horaInicio, setHoraInicio] = useState("09:00");
  const [horaFim, setHoraFim] = useState("12:00");
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(open, onClose);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/agenda/bloqueios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barbeiroId: escopo === "loja" ? null : escopo,
          data,
          horaInicio,
          horaFim,
          motivo,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao criar bloqueio.");
        return;
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao bloquear.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bloquear horário"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">Bloquear horário</h3>
            <p className="text-xs text-ink-muted">
              Folga, feriado ou imprevisto — não conta como horário vazio perdido.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-ink">
              {error}
            </div>
          )}

          {isDono && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Para quem?</label>
              <Select
                value={escopo}
                onChange={setEscopo}
                options={[
                  {
                    value: "loja",
                    label: "Toda a barbearia",
                    subtitle: "Ex.: feriado ou reforma",
                  },
                  ...barbeiros.map((b) => ({
                    value: b.id,
                    label: b.apelido || b.nome,
                    dotColor: b.cor_agenda,
                  })),
                ]}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">Data</label>
            <DatePicker value={data} onChange={setData} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Das</label>
              <TimePicker
                value={horaInicio}
                onChange={setHoraInicio}
                minuteStep={15}
                className="w-full h-11 rounded-xl px-3.5"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Até</label>
              <TimePicker
                value={horaFim}
                onChange={setHoraFim}
                minuteStep={15}
                className="w-full h-11 rounded-xl px-3.5"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">Motivo</label>
            <input
              required
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: Consulta médica, Feriado..."
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-solid text-sm font-semibold text-on-solid hover:bg-solid-hover disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Bloquear
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
