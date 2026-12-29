"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  Moon,
  Plus,
  Utensils,
  X,
} from "lucide-react";
import { DIAS_SEMANA, normalizeTimeHHMM } from "@/lib/dates";
import { TimePicker } from "@/components/ui/TimePicker";
import { Switch } from "@/components/ui/Switch";
import { ExcecoesCalendarioCard } from "@/components/config/ExcecoesCalendarioCard";
import type { Barbeiro, HorarioBarbearia, HorarioBarbeiro } from "@/types/database";

interface DiaState {
  dia_semana: number;
  ativo: boolean;
  inicio: string;
  fim: string;
  almocoAtivo: boolean;
  almocoInicio: string;
  almocoFim: string;
  jantaAtiva: boolean;
  jantaInicio: string;
  jantaFim: string;
}

function buildBarbeariaState(rows: HorarioBarbearia[]): DiaState[] {
  const byDay = new Map(rows.map((r) => [r.dia_semana, r]));
  return DIAS_SEMANA.map((d) => {
    const r = byDay.get(d.valor);
    const almocoInicio = normalizeTimeHHMM(r?.intervalo_inicio);
    const almocoFim = normalizeTimeHHMM(r?.intervalo_fim);
    const jantaInicio = normalizeTimeHHMM(r?.janta_inicio);
    const jantaFim = normalizeTimeHHMM(r?.janta_fim);
    return {
      dia_semana: d.valor,
      ativo: r?.aberto ?? d.valor !== 0,
      inicio: normalizeTimeHHMM(r?.hora_abertura) || "09:00",
      fim: normalizeTimeHHMM(r?.hora_fechamento) || (d.valor === 6 ? "18:00" : "20:00"),
      almocoAtivo: Boolean(almocoInicio && almocoFim),
      almocoInicio: almocoInicio || "12:00",
      almocoFim: almocoFim || "13:00",
      jantaAtiva: Boolean(jantaInicio && jantaFim),
      jantaInicio: jantaInicio || "18:00",
      jantaFim: jantaFim || "19:00",
    };
  });
}

function buildBarbeiroState(rows: HorarioBarbeiro[], baseLoja: DiaState[]): DiaState[] {
  const byDay = new Map(rows.map((r) => [r.dia_semana, r]));
  return DIAS_SEMANA.map((d, idx) => {
    const r = byDay.get(d.valor);
    if (!r) return { ...baseLoja[idx] };
    const almocoInicio = normalizeTimeHHMM(r.almoco_inicio);
    const almocoFim = normalizeTimeHHMM(r.almoco_fim);
    const jantaInicio = normalizeTimeHHMM(r.janta_inicio);
    const jantaFim = normalizeTimeHHMM(r.janta_fim);
    return {
      dia_semana: d.valor,
      ativo: r.trabalha,
      inicio: normalizeTimeHHMM(r.hora_inicio) || baseLoja[idx].inicio,
      fim: normalizeTimeHHMM(r.hora_fim) || baseLoja[idx].fim,
      almocoAtivo: Boolean(almocoInicio && almocoFim),
      almocoInicio: almocoInicio || "12:00",
      almocoFim: almocoFim || "13:00",
      jantaAtiva: Boolean(jantaInicio && jantaFim),
      jantaInicio: jantaInicio || "18:00",
      jantaFim: jantaFim || "19:00",
    };
  });
}

export function HorariosManager({
  initialBarbearia,
  barbeiros,
  initialPorBarbeiro,
}: {
  initialBarbearia: HorarioBarbearia[];
  barbeiros: Barbeiro[];
  initialPorBarbeiro: Record<string, HorarioBarbeiro[]>;
}) {
  const router = useRouter();
  const [aba, setAba] = useState<string>("barbearia");
  const [lojaDias, setLojaDias] = useState<DiaState[]>(() =>
    buildBarbeariaState(initialBarbearia)
  );
  const [barbeirosDias, setBarbeirosDias] = useState<Record<string, DiaState[]>>(() => {
    const base = buildBarbeariaState(initialBarbearia);
    const out: Record<string, DiaState[]> = {};
    for (const b of barbeiros) {
      out[b.id] = buildBarbeiroState(initialPorBarbeiro[b.id] ?? [], base);
    }
    return out;
  });

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncAlmocoEquipe, setSyncAlmocoEquipe] = useState(false);

  const diasAtuais = aba === "barbearia" ? lojaDias : (barbeirosDias[aba] ?? lojaDias);
  const isBarbearia = aba === "barbearia";

  function updateDia(diaSemana: number, patch: Partial<DiaState>) {
    setSaved(false);
    setError(null);
    if (isBarbearia) {
      setLojaDias((prev) =>
        prev.map((d) => (d.dia_semana === diaSemana ? { ...d, ...patch } : d))
      );
    } else {
      setBarbeirosDias((prev) => ({
        ...prev,
        [aba]: (prev[aba] ?? lojaDias).map((d) =>
          d.dia_semana === diaSemana ? { ...d, ...patch } : d
        ),
      }));
    }
  }

  function copiarSegundaParaUteis() {
    const segunda = diasAtuais.find((d) => d.dia_semana === 1);
    if (!segunda) return;
    setSaved(false);
    setError(null);
    const aplicar = (list: DiaState[]) =>
      list.map((d) =>
        d.dia_semana >= 2 && d.dia_semana <= 5
          ? { ...segunda, dia_semana: d.dia_semana }
          : d
      );
    if (isBarbearia) {
      setLojaDias(aplicar);
    } else {
      setBarbeirosDias((prev) => ({
        ...prev,
        [aba]: aplicar(prev[aba] ?? lojaDias),
      }));
    }
  }

  function aplicarAlmocoNosDiasUteis(origem: DiaState) {
    setSaved(false);
    setError(null);
    const aplicar = (list: DiaState[]) =>
      list.map((d) =>
        d.dia_semana >= 1 && d.dia_semana <= 5 && d.ativo
          ? {
              ...d,
              almocoAtivo: origem.almocoAtivo,
              almocoInicio: origem.almocoInicio,
              almocoFim: origem.almocoFim,
            }
          : d
      );
    if (isBarbearia) {
      setLojaDias(aplicar);
    } else {
      setBarbeirosDias((prev) => ({
        ...prev,
        [aba]: aplicar(prev[aba] ?? lojaDias),
      }));
    }
  }

  function copiarDaLoja() {
    if (isBarbearia) return;
    setSaved(false);
    setError(null);
    setBarbeirosDias((prev) => ({
      ...prev,
      [aba]: lojaDias.map((d) => ({ ...d })),
    }));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const payload = isBarbearia
        ? {
            escopo: "barbearia",
            sync_almoco_equipe: syncAlmocoEquipe,
            dias: lojaDias.map((d) => ({
              dia_semana: d.dia_semana,
              aberto: d.ativo,
              hora_abertura: d.ativo ? d.inicio : null,
              hora_fechamento: d.ativo ? d.fim : null,
              intervalo_inicio: d.ativo && d.almocoAtivo ? d.almocoInicio : null,
              intervalo_fim: d.ativo && d.almocoAtivo ? d.almocoFim : null,
              janta_inicio: d.ativo && d.jantaAtiva ? d.jantaInicio : null,
              janta_fim: d.ativo && d.jantaAtiva ? d.jantaFim : null,
            })),
          }
        : {
            escopo: "barbeiro",
            barbeiro_id: aba,
            dias: (barbeirosDias[aba] ?? lojaDias).map((d) => ({
              dia_semana: d.dia_semana,
              trabalha: d.ativo,
              hora_inicio: d.ativo ? d.inicio : null,
              hora_fim: d.ativo ? d.fim : null,
              almoco_inicio: d.ativo && d.almocoAtivo ? d.almocoInicio : null,
              almoco_fim: d.ativo && d.almocoAtivo ? d.almocoFim : null,
              janta_inicio: d.ativo && d.jantaAtiva ? d.jantaInicio : null,
              janta_fim: d.ativo && d.jantaAtiva ? d.jantaFim : null,
            })),
          };

      const res = await fetch("/api/config/horarios", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Não foi possível salvar os horários.");
        return;
      }

      setSaved(true);
      router.refresh();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Seletor: Barbearia vs cada barbeiro */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setAba("barbearia");
            setSaved(false);
            setError(null);
          }}
            className={`h-10 rounded-xl border px-3.5 text-sm font-medium transition cursor-pointer ${
              isBarbearia
                ? "border-accent/40 bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
        >
          Barbearia (Geral)
        </button>

        {barbeiros.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              setAba(b.id);
              setSaved(false);
              setError(null);
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition cursor-pointer ${
              aba === b.id
                ? "border-accent/40 bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: b.cor_agenda }}
            />
            {b.apelido || b.nome}
          </button>
        ))}
      </div>

      <div className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-semibold text-ink">
              {isBarbearia
                ? "Horário de funcionamento da barbearia"
                : `Escala individual — ${barbeiros.find((b) => b.id === aba)?.nome ?? ""}`}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {isBarbearia
                ? "Configure quando a loja abre e fecha. Esse é o limite máximo exibido no link de agendamento."
                : "Escolha os dias da semana, entrada, saída, almoço e (se houver) janta deste barbeiro — ele só aparecerá para agendamento nos dias e horários ativos aqui."}
            </p>
            {!isBarbearia && (() => {
              const ativosNoLink = DIAS_SEMANA.filter((meta) => {
                const d = diasAtuais.find((item) => item.dia_semana === meta.valor);
                const l = lojaDias.find((item) => item.dia_semana === meta.valor);
                return Boolean(d?.ativo && l?.ativo);
              }).map((m) => m.curto);
              return (
                <p className="mt-1.5 text-[11px] font-medium text-accent-ink">
                  {ativosNoLink.length > 0
                    ? `Visível no link de agendamento: ${ativosNoLink.join(", ")}.`
                    : "Atenção: nenhum dia visível no link de agendamento (ative pelo menos um dia com a loja aberta)."}
                </p>
              );
            })()}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copiarSegundaParaUteis}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copiar segunda p/ ter–sex
            </button>
            {!isBarbearia && (
              <button
                type="button"
                onClick={copiarDaLoja}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar da loja
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
            {error}
          </div>
        )}
        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-sm text-success-ink">
            <Check className="h-4 w-4" />
            Horários salvos com sucesso.
          </div>
        )}

        <div className="space-y-3">
          {DIAS_SEMANA.map((meta) => {
            const d = diasAtuais.find((item) => item.dia_semana === meta.valor)!;
            const lojaDia = !isBarbearia
              ? lojaDias.find((item) => item.dia_semana === meta.valor)
              : undefined;
            const conflitoLojaFechada = Boolean(!isBarbearia && d.ativo && !lojaDia?.ativo);
            const conflitoForaLoja = Boolean(
              !isBarbearia &&
                d.ativo &&
                lojaDia?.ativo &&
                (d.inicio < lojaDia.inicio || d.fim > lojaDia.fim)
            );
            return (
              <div
                key={meta.valor}
                className={`rounded-xl border p-4 transition ${
                  d.ativo
                    ? "border-border-subtle bg-canvas/50"
                    : "border-dashed border-border-subtle bg-surface-muted/40"
                }`}
              >
                {/* Linha principal: dia + expediente */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Switch
                      checked={d.ativo}
                      onChange={(checked) => updateDia(meta.valor, { ativo: checked })}
                      label={`Ativar ${meta.nome}`}
                    />
                    <span className="text-sm font-semibold text-ink">
                      {meta.nome}
                    </span>
                    {!isBarbearia && lojaDia && (
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-medium tabular-nums text-ink-muted">
                        {lojaDia.ativo
                          ? `Loja: ${lojaDia.inicio}–${lojaDia.fim}`
                          : "Loja fechada"}
                      </span>
                    )}
                  </div>

                  {d.ativo ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        {isBarbearia ? "Abre" : "Entrada"}
                      </span>
                      <TimePicker
                        value={d.inicio}
                        onChange={(val) => updateDia(meta.valor, { inicio: val })}
                        minuteStep={15}
                      />
                      <span className="text-xs font-medium text-ink-muted">
                        {isBarbearia ? "Fecha" : "Saída"}
                      </span>
                      <TimePicker
                        value={d.fim}
                        onChange={(val) => updateDia(meta.valor, { fim: val })}
                        minuteStep={15}
                      />
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-ink-muted">
                      {isBarbearia ? "Loja fechada" : "Folga"}
                    </span>
                  )}
                </div>

                {conflitoLojaFechada && (
                  <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-warning-border bg-warning-bg/70 px-3 py-1.5 text-[11px] text-warning-ink">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    A loja está fechada neste dia — abra na aba{" "}
                    <strong>Barbearia (Geral)</strong> para liberar agendamentos online.
                  </p>
                )}

                {conflitoForaLoja && lojaDia && (
                  <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-warning-border bg-warning-bg/70 px-3 py-1.5 text-[11px] text-warning-ink">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    No link de agendamento serão oferecidos horários apenas entre{" "}
                    <strong className="tabular-nums">
                      {lojaDia.inicio} e {lojaDia.fim}
                    </strong>{" "}
                    (expediente da loja).
                  </p>
                )}

                {/* Linha de pausas (Almoço com toggle explícito + Janta opcional) */}
                {d.ativo && (
                  <div className="mt-3 space-y-2.5 border-t border-border-subtle/70 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-ink">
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
                          <button
                            type="button"
                            onClick={() =>
                              updateDia(meta.valor, {
                                almocoAtivo: !d.almocoAtivo,
                                almocoInicio: d.almocoInicio || "12:00",
                                almocoFim: d.almocoFim || "13:00",
                              })
                            }
                            className="cursor-pointer"
                          >
                            Ter intervalo de almoço
                          </button>
                        </div>

                        {d.almocoAtivo && (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-lunch-border bg-lunch-bg px-2.5 py-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-lunch-ink">
                              <Utensils className="h-3 w-3" />
                              Início do almoço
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
                            <span className="text-[11px] font-semibold text-lunch-ink">
                              Fim do almoço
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

                      {meta.valor >= 1 && meta.valor <= 5 && (
                        <button
                          type="button"
                          onClick={() => aplicarAlmocoNosDiasUteis(d)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          Aplicar este almoço nos dias úteis
                        </button>
                      )}
                    </div>

                    <div>
                    {d.jantaAtiva ? (
                      <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-dinner-border bg-dinner-bg px-2.5 py-1.5">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-dinner-ink">
                          <Moon className="h-3.5 w-3.5" />
                          Janta
                        </span>
                        <TimePicker
                          size="sm"
                          variant="dinner"
                          minuteStep={15}
                          value={d.jantaInicio}
                          onChange={(val) =>
                            updateDia(meta.valor, { jantaInicio: val })
                          }
                        />
                        <span className="text-xs text-dinner-ink/75">até</span>
                        <TimePicker
                          size="sm"
                          variant="dinner"
                          minuteStep={15}
                          value={d.jantaFim}
                          onChange={(val) =>
                            updateDia(meta.valor, { jantaFim: val })
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDia(meta.valor, { jantaAtiva: false })
                          }
                          aria-label={`Remover janta de ${meta.nome}`}
                          title="Remover pausa de janta"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-dinner-ink/75 hover:bg-dinner-border/40 hover:text-dinner-ink cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          updateDia(meta.valor, {
                            jantaAtiva: true,
                            jantaInicio: d.jantaInicio || "18:00",
                            jantaFim: d.jantaFim || "19:00",
                          })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-border-subtle bg-input px-2.5 text-xs font-medium text-ink-muted transition hover:border-dinner-border hover:bg-dinner-bg hover:text-dinner-ink cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar janta (opcional)
                      </button>
                    )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          {isBarbearia ? (
            <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={syncAlmocoEquipe}
                onChange={(e) => setSyncAlmocoEquipe(e.target.checked)}
                className="h-4 w-4 rounded accent-accent"
              />
              <span>
                Aplicar este almoço também a todos os barbeiros agora (opcional)
              </span>
            </label>
          ) : (
            <p className="text-xs text-ink-muted">
              O barbeiro também pode ajustar o próprio almoço em <strong className="text-ink">Minha conta</strong>.
            </p>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar horários
          </button>
        </div>
      </div>

      {isBarbearia && <ExcecoesCalendarioCard />}
    </div>
  );
}
