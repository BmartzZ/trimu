"use client";

import { useEffect, useState } from "react";
import {
  CalendarOff,
  CalendarPlus2,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import type { ExcecaoCalendario } from "@/types/database";

function formatDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function ExcecoesCalendarioCard() {
  const [excecoes, setExcecoes] = useState<ExcecaoCalendario[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [data, setData] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [tipo, setTipo] = useState<"fechado" | "aberto_especial">("fechado");
  const [horaInicio, setHoraInicio] = useState("09:00");
  const [horaFim, setHoraFim] = useState("15:00");
  const [motivo, setMotivo] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config/horarios/excecoes", { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar exceções.");
        return json;
      })
      .then((json) => {
        setExcecoes((json.excecoes ?? []) as ExcecaoCalendario[]);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [tick]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!data) {
      setError("Escolha uma data.");
      return;
    }
    if (tipo === "aberto_especial" && horaInicio >= horaFim) {
      setError("O fechamento deve ser depois da abertura.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/config/horarios/excecoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data,
          tipo,
          hora_inicio: tipo === "aberto_especial" ? horaInicio : null,
          hora_fim: tipo === "aberto_especial" ? horaFim : null,
          motivo: motivo.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar.");
        return;
      }
      setMotivo("");
      setTick((t) => t + 1);
    } catch {
      setError("Erro ao salvar exceção.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(
        `/api/config/horarios/excecoes?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "Não foi possível remover.");
        return;
      }
      setTick((t) => t + 1);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-ink">
          Feriados e aberturas especiais
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
          Feche a loja em um feriado específico ou abra em um domingo/data
          extra. O link de agendamento, a Agenda e o cálculo de{" "}
          <strong>Dinheiro na mesa</strong> respeitam essas datas automaticamente.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="space-y-3 rounded-xl border border-border-subtle bg-canvas/55 p-4"
      >
        <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-ink-muted">
              Data
            </label>
            <DatePicker value={data} onChange={setData} />
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-ink-muted">
              Tipo
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipo("fechado")}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                  tipo === "fechado"
                    ? "border-danger-border bg-danger-bg text-danger-ink"
                    : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <CalendarOff className="h-3.5 w-3.5 shrink-0" />
                Fechado
              </button>
              <button
                type="button"
                onClick={() => setTipo("aberto_especial")}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                  tipo === "aberto_especial"
                    ? "border-accent/50 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <CalendarPlus2 className="h-3.5 w-3.5 shrink-0" />
                Aberto especial
              </button>
            </div>
          </div>
        </div>

        {tipo === "aberto_especial" && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">Das</span>
              <TimePicker value={horaInicio} onChange={setHoraInicio} />
              <span className="text-xs text-ink-muted">às</span>
              <TimePicker value={horaFim} onChange={setHoraFim} />
            </div>
            <p className="text-[11px] text-ink-muted">
              Em aberturas especiais (ex.: domingo), os barbeiros ativos com
              agendamento online ficam liberados nesse horário.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label
              htmlFor="exc-motivo"
              className="block text-[11px] font-medium text-ink-muted"
            >
              Motivo / descrição <span className="font-normal">(opcional)</span>
            </label>
            <input
              id="exc-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={
                tipo === "fechado"
                  ? "Ex.: Feriado municipal / Natal"
                  : "Ex.: Plantão de domingo pré-Natal"
              }
              className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Salvar exceção
          </button>
        </div>
      </form>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando datas especiais...
        </div>
      ) : excecoes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-subtle bg-canvas/40 py-5 text-center text-xs text-ink-muted">
          Nenhum feriado ou abertura especial cadastrado.
        </p>
      ) : (
        <div className="divide-y divide-border-subtle/70">
          {excecoes.map((ex) => (
            <div
              key={ex.id}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-ink tabular-nums">
                    {formatDateBR(ex.data)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      ex.tipo === "fechado"
                        ? "border-danger-border bg-danger-bg text-danger-ink"
                        : "border-success-border bg-success-bg text-success-ink"
                    }`}
                  >
                    {ex.tipo === "fechado"
                      ? "Fechado"
                      : `Aberto ${String(ex.hora_inicio ?? "").slice(0, 5)}–${String(ex.hora_fim ?? "").slice(0, 5)}`}
                  </span>
                </div>
                {ex.motivo && (
                  <p className="truncate text-[11px] text-ink-muted">
                    {ex.motivo}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={deletingId === ex.id}
                onClick={() => handleDelete(ex.id)}
                title="Remover exceção"
                aria-label="Remover exceção"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle text-ink-muted hover:border-danger-border hover:bg-danger-bg hover:text-danger-ink disabled:opacity-50 cursor-pointer"
              >
                {deletingId === ex.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
