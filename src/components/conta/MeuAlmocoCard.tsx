"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Utensils } from "lucide-react";
import { DIAS_SEMANA, normalizeTimeHHMM } from "@/lib/dates";
import { hhmmToMinutes } from "@/lib/slots";
import { Switch } from "@/components/ui/Switch";
import { TimePicker } from "@/components/ui/TimePicker";

interface DiaAlmocoState {
  dia_semana: number;
  trabalha: boolean;
  hora_inicio: string | null;
  hora_fim: string | null;
  almocoAtivo: boolean;
  almocoInicio: string;
  almocoFim: string;
}

export function MeuAlmocoCard() {
  const [dias, setDias] = useState<DiaAlmocoState[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/conta/almoco", { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar almoço.");
        return json as {
          dias: {
            dia_semana: number;
            trabalha: boolean;
            hora_inicio: string | null;
            hora_fim: string | null;
            almoco_inicio: string | null;
            almoco_fim: string | null;
          }[];
        };
      })
      .then((json) => {
        const mapped = json.dias.map((d) => {
          const ini = normalizeTimeHHMM(d.almoco_inicio);
          const fim = normalizeTimeHHMM(d.almoco_fim);
          return {
            dia_semana: d.dia_semana,
            trabalha: d.trabalha,
            hora_inicio: d.hora_inicio,
            hora_fim: d.hora_fim,
            almocoAtivo: Boolean(ini && fim),
            almocoInicio: ini || "12:00",
            almocoFim: fim || "13:00",
          };
        });
        setDias(mapped);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });

    return () => controller.abort();
  }, []);

  function updateDia(diaSemana: number, patch: Partial<DiaAlmocoState>) {
    setSaved(false);
    setError(null);
    setDias((prev) =>
      prev.map((d) => (d.dia_semana === diaSemana ? { ...d, ...patch } : d))
    );
  }

  function aplicarNosDiasUteis(origemDia: DiaAlmocoState) {
    setSaved(false);
    setError(null);
    setDias((prev) =>
      prev.map((d) =>
        d.dia_semana >= 1 && d.dia_semana <= 5 && d.trabalha
          ? {
              ...d,
              almocoAtivo: origemDia.almocoAtivo,
              almocoInicio: origemDia.almocoInicio,
              almocoFim: origemDia.almocoFim,
            }
          : d
      )
    );
  }

  async function handleSave() {
    setError(null);
    setSaved(false);

    // Validação local clara antes de enviar
    for (const d of dias) {
      if (!d.trabalha || !d.almocoAtivo) continue;
      const meta = DIAS_SEMANA.find((m) => m.valor === d.dia_semana);
      const s = hhmmToMinutes(d.almocoInicio);
      const e = hhmmToMinutes(d.almocoFim);
      const ws = hhmmToMinutes(d.hora_inicio);
      const we = hhmmToMinutes(d.hora_fim);
      if (s === null || e === null || e <= s) {
        setError(
          `Em ${meta?.nome ?? "dia selecionado"}, o fim do almoço precisa ser depois do início.`
        );
        return;
      }
      if (ws !== null && we !== null && (s <= ws || e >= we)) {
        setError(
          `Em ${meta?.nome ?? "dia selecionado"}, o almoço precisa ficar dentro do seu expediente (${d.hora_inicio}–${d.hora_fim}).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/conta/almoco", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dias: dias.map((d) => ({
            dia_semana: d.dia_semana,
            almoco_inicio: d.trabalha && d.almocoAtivo ? d.almocoInicio : null,
            almoco_fim: d.trabalha && d.almocoAtivo ? d.almocoFim : null,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar seu horário de almoço.");
        return;
      }
      setSaved(true);
    } catch {
      setError("Falha de conexão ao salvar seu horário de almoço.");
    } finally {
      setSaving(false);
    }
  }

  const diasVisiveis = DIAS_SEMANA.map((meta) => ({
    meta,
    d: dias.find((item) => item.dia_semana === meta.valor),
  })).filter((entry): entry is { meta: (typeof DIAS_SEMANA)[number]; d: DiaAlmocoState } =>
    Boolean(entry.d && entry.d.trabalha)
  );

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-lunch-border bg-lunch-bg text-lunch-ink">
            <Utensils className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Meu horário de almoço</h2>
            <p className="text-xs text-ink-muted">
              Defina seu intervalo padrão por dia. Precisa sair só hoje (almoço, curso ou imprevisto)? Use{" "}
              <strong className="text-ink">Bloqueio de agenda</strong> na sua Agenda.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          {error}
        </div>
      )}
      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success-ink">
          <Check className="h-4 w-4 shrink-0" />
          Seu horário de almoço foi atualizado!
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando seus dias de trabalho...
        </div>
      ) : diasVisiveis.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-4 py-6 text-center text-xs text-ink-muted">
          Nenhum dia de trabalho ativo configurado ainda. Peça ao dono para ajustar sua escala em Horários.
        </p>
      ) : (
        <div className="space-y-2.5">
          {diasVisiveis.map(({ meta, d }) => (
            <div
              key={meta.valor}
              className="rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Switch
                    checked={d.almocoAtivo}
                    onChange={(checked) =>
                      updateDia(meta.valor, {
                        almocoAtivo: checked,
                        almocoInicio: d.almocoInicio || "12:00",
                        almocoFim: d.almocoFim || "13:00",
                      })
                    }
                    label={`Ter intervalo de almoço em ${meta.nome}`}
                  />
                  <div>
                    <p className="text-xs font-semibold text-ink">{meta.nome}</p>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      Expediente: {d.hora_inicio ?? "—"} às {d.hora_fim ?? "—"}
                    </p>
                  </div>
                </div>

                {meta.valor >= 1 && meta.valor <= 5 && (
                  <button
                    type="button"
                    onClick={() => aplicarNosDiasUteis(d)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 text-[10px] font-medium text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    Aplicar nos dias úteis
                  </button>
                )}
              </div>

              {d.almocoAtivo && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle/70 pt-2.5">
                  <span className="text-[11px] font-medium text-ink-muted">
                    Início
                  </span>
                  <TimePicker
                    size="sm"
                    variant="lunch"
                    minuteStep={15}
                    value={d.almocoInicio}
                    onChange={(val) =>
                      updateDia(meta.valor, { almocoInicio: val })
                    }
                  />
                  <span className="text-[11px] font-medium text-ink-muted">
                    Fim
                  </span>
                  <TimePicker
                    size="sm"
                    variant="lunch"
                    minuteStep={15}
                    value={d.almocoFim}
                    onChange={(val) =>
                      updateDia(meta.valor, { almocoFim: val })
                    }
                  />
                </div>
              )}
            </div>
          ))}

          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Salvando..." : "Salvar meu almoço"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
