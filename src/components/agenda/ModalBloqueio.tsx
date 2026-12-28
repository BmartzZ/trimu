"use client";

import { useState } from "react";
import { Loader2, Utensils, X } from "lucide-react";
import { hhmmToMinutes, minutesToHHMM } from "@/lib/slots";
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
  defaultMotivo = "",
  defaultHoraInicio = "09:00",
  defaultHoraFim = "12:00",
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  isDono: boolean;
  barbeiros: Barbeiro[];
  defaultData: string;
  defaultBarbeiroId: string | null;
  defaultMotivo?: string;
  defaultHoraInicio?: string;
  defaultHoraFim?: string;
}) {
  const [escopo, setEscopo] = useState<string>(
    isDono ? (defaultBarbeiroId ?? "loja") : (barbeiros[0]?.id ?? "")
  );
  const [data, setData] = useState(defaultData);
  const [horaInicio, setHoraInicio] = useState(defaultHoraInicio);
  const [horaFim, setHoraFim] = useState(defaultHoraFim);
  const [motivo, setMotivo] = useState(defaultMotivo);

  function aplicarAtalho(label: string, duracaoMin: number) {
    setMotivo(label);
    const ini = hhmmToMinutes(horaInicio);
    if (ini !== null) {
      setHoraFim(minutesToHHMM(Math.min(ini + duracaoMin, 23 * 60 + 45)));
    }
  }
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
        aria-label="Bloqueio de agenda"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">Bloqueio de agenda</h3>
            <p className="text-xs text-ink-muted">
              Almoço, curso, consulta ou imprevisto — bloqueie pelo tempo que precisar (não conta como horário vazio perdido).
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

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-ink-muted">
              Atalhos rápidos <span className="font-normal">(opcional)</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => aplicarAtalho("Almoço", 30)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-lunch-border bg-lunch-bg px-2.5 text-[11px] font-semibold text-lunch-ink transition hover:opacity-90 cursor-pointer"
              >
                <Utensils className="h-3 w-3" />
                Almoço 30m
              </button>
              <button
                type="button"
                onClick={() => aplicarAtalho("Almoço", 60)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-lunch-border bg-lunch-bg px-2.5 text-[11px] font-semibold text-lunch-ink transition hover:opacity-90 cursor-pointer"
              >
                <Utensils className="h-3 w-3" />
                Almoço 1h
              </button>
              <button
                type="button"
                onClick={() => aplicarAtalho("Compromisso", 60)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink-muted transition hover:text-ink cursor-pointer"
              >
                Compromisso 1h
              </button>
              <button
                type="button"
                onClick={() => {
                  setHoraInicio("08:00");
                  setHoraFim("12:00");
                  if (!motivo.trim()) setMotivo("Ausência (manhã)");
                }}
                className="inline-flex h-8 items-center rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink-muted transition hover:text-ink cursor-pointer"
              >
                Manhã
              </button>
              <button
                type="button"
                onClick={() => {
                  setHoraInicio("13:00");
                  setHoraFim("18:00");
                  if (!motivo.trim()) setMotivo("Ausência (tarde)");
                }}
                className="inline-flex h-8 items-center rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink-muted transition hover:text-ink cursor-pointer"
              >
                Tarde
              </button>
              <button
                type="button"
                onClick={() => {
                  setHoraInicio("00:00");
                  setHoraFim("23:45");
                  if (!motivo.trim()) setMotivo("Dia inteiro indisponível");
                }}
                className="inline-flex h-8 items-center rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink-muted transition hover:text-ink cursor-pointer"
              >
                Dia inteiro
              </button>
            </div>
          </div>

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
              placeholder="Ex.: Almoço, curso, consulta, imprevisto..."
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
              Salvar bloqueio
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
