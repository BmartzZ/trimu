"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarX2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Loader2,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  addDaysToDateStr,
  formatDateLongPt,
  formatTimeInTz,
} from "@/lib/slots";
import { formatBRL } from "@/lib/money";
import { getPagamentoLabel, STATUS_META } from "@/lib/constants";
import { isLoggingOut, LOGOUT_EVENT } from "@/lib/logout-signal";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import { DatePicker } from "@/components/ui/DatePicker";
import { FechamentoSheet } from "@/components/fechamento/FechamentoSheet";
import { ModalCancelados } from "@/components/agenda/ModalCancelados";
import type { LossSummary } from "@/lib/losses";
import type {
  AgendamentoExtra,
  AgendamentoItem,
  Barbeiro,
} from "@/types/database";

interface HojePayload {
  dataRef: string;
  fusoHorario: string;
  barbeiros: Barbeiro[];
  agendamentos: AgendamentoItem[];
  extrasPorAgendamento: Record<string, AgendamentoExtra[]>;
  resumo: {
    total_agendados: number;
    total_concluidos: number;
    total_faltas: number;
    total_cancelados: number;
    faturamento_servicos_centavos: number;
    faturamento_extras_centavos: number;
    faturamento_total_centavos: number;
    comissao_total_centavos: number;
  };
  perdas: LossSummary;
}

export function HojeView({
  isDono,
  initialDate,
  timeZone,
}: {
  isDono: boolean;
  initialDate: string;
  timeZone: string;
}) {
  const [dataRef, setDataRef] = useState(initialDate);
  const [barbeiroFiltro, setBarbeiroFiltro] = useState("todos");
  const [payload, setPayload] = useState<HojePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [selectedAgId, setSelectedAgId] = useState<string | null>(null);
  const [showPerdasDetalhe, setShowPerdasDetalhe] = useState(false);
  const [canceladosOpen, setCanceladosOpen] = useState(false);

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (isLoggingOut()) return;
    const controller = new AbortController();
    const onLogout = () => controller.abort();
    window.addEventListener(LOGOUT_EVENT, onLogout);
    const qs = new URLSearchParams({
      data: dataRef,
      barbeiroId: barbeiroFiltro,
    });

    fetch(`/api/hoje?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (isLoggingOut()) {
          controller.abort();
          return null;
        }
        if (res.status === 401) {
          emitSessionExpired();
          throw new Error("Sua sessão expirou. Entre novamente para carregar os atendimentos.");
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar o dia.");
        return json as HojePayload;
      })
      .then((json) => {
        if (!json) return;
        setPayload(json);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || isLoggingOut()) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });

    return () => {
      window.removeEventListener(LOGOUT_EVENT, onLogout);
      controller.abort();
    };
  }, [dataRef, barbeiroFiltro, refreshTick]);

  const barbeiroMap = useMemo(() => {
    const m = new Map<string, Barbeiro>();
    for (const b of payload?.barbeiros ?? []) m.set(b.id, b);
    return m;
  }, [payload]);

  const ativos = useMemo(
    () => (payload?.agendamentos ?? []).filter((a) => a.status !== "cancelado"),
    [payload]
  );

  const cancelados = useMemo(
    () => (payload?.agendamentos ?? []).filter((a) => a.status === "cancelado"),
    [payload]
  );

  const perdas = payload?.perdas;

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            {isDono ? "Fechamento do Dia" : "Meu Dia"}
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {formatDateLongPt(dataRef, timeZone)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-border-subtle bg-input">
            <button
              type="button"
              onClick={() =>
                setDataRef((d) => addDaysToDateStr(d, -1, timeZone))
              }
              aria-label="Dia anterior"
              className="flex h-10 w-10 items-center justify-center rounded-l-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDataRef(initialDate)}
              className="h-10 border-x border-border-subtle px-3 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() =>
                setDataRef((d) => addDaysToDateStr(d, 1, timeZone))
              }
              aria-label="Próximo dia"
              className="flex h-10 w-10 items-center justify-center rounded-r-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <DatePicker
            size="sm"
            value={dataRef}
            onChange={(val) => val && setDataRef(val)}
          />
          <button
            type="button"
            onClick={() => setCanceladosOpen(true)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
              cancelados.length > 0
                ? "border-danger-border bg-danger-bg text-danger-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            <CalendarX2 className="h-3.5 w-3.5" />
            <span>{cancelados.length}</span>
          </button>
        </div>
      </div>

      {/* Filtro de barbeiros (dono) */}
      {isDono && (payload?.barbeiros.length ?? 0) > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setBarbeiroFiltro("todos")}
            className={`h-9 shrink-0 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
              barbeiroFiltro === "todos"
                ? "border-accent/50 bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            Todos ({payload?.barbeiros.length ?? 0})
          </button>
          {payload?.barbeiros.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBarbeiroFiltro(b.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                barbeiroFiltro === b.id
                  ? "border-accent/50 bg-accent-soft text-accent-ink"
                  : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              <span
                className="barber-avatar h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: b.cor_agenda }}
              />
              {b.apelido || b.nome}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError(null);
              reload();
            }}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-surface-muted cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* KPIs do dia */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <CheckCircle2 className="h-3.5 w-3.5 text-success-ink" />
            Concluídos
          </span>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {payload?.resumo.total_concluidos ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {payload?.resumo.total_agendados ?? 0}{" "}
            {(payload?.resumo.total_agendados ?? 0) === 1
              ? "pendente"
              : "pendentes"}
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            {isDono ? "Faturado" : "Extras"}
          </span>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {formatBRL(
              isDono
                ? (payload?.resumo.faturamento_total_centavos ?? 0)
                : (payload?.resumo.faturamento_extras_centavos ?? 0)
            )}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
            {isDono
              ? `Extras: ${formatBRL(payload?.resumo.faturamento_extras_centavos ?? 0)}`
              : "Lançados no dia"}
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Wallet className="h-3.5 w-3.5 text-accent" />
            {isDono ? "Comissões" : "Sua comissão"}
          </span>
          <p className="mt-2 text-2xl font-bold tabular-nums text-accent-ink">
            {formatBRL(payload?.resumo.comissao_total_centavos ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Atualizado na hora
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPerdasDetalhe((v) => !v)}
          className="rounded-2xl border border-dashed border-border-strong/70 bg-surface/75 p-4 text-left shadow-calm transition hover:border-accent/50 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5 font-medium">
              <Clock className="h-3.5 w-3.5 text-accent-ink" />
              Na mesa
            </span>
            {showPerdasDetalhe ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {formatBRL(perdas?.perda_total_centavos ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {isDono
              ? "Informativo · não afeta o lucro"
              : "Informativo · não afeta sua comissão"}
          </p>
        </button>
      </div>

      {/* Breakdown informativo de oportunidades (não afeta o lucro/comissão) */}
      {showPerdasDetalhe && perdas && (
        <div className="rounded-2xl border border-dashed border-border-strong/70 bg-surface/85 p-4 shadow-calm space-y-3 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <AlertTriangle className="h-4 w-4 text-accent-ink" />
              Dinheiro na mesa (informativo)
            </div>
            <span className="rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
              {isDono
                ? "Apenas acompanhamento · Não desconta do lucro"
                : "Apenas acompanhamento · Não afeta sua comissão"}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <p className="text-ink-muted">Faltas (no-show)</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {formatBRL(perdas.perda_falta_centavos)}
              </p>
              <p className="mt-0.5 text-ink-muted">
                {perdas.qtd_faltas} {perdas.qtd_faltas === 1 ? "falta" : "faltas"}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <p className="text-ink-muted">Cancelamentos não reagendados</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-warning-ink">
                {formatBRL(perdas.perda_cancelamento_liquida_centavos)}
              </p>
              <p className="mt-0.5 text-ink-muted">
                {perdas.qtd_cancelados} canc.
                {perdas.qtd_cancelados_recuperados > 0
                  ? ` · ${perdas.qtd_cancelados_recuperados} reocup.`
                  : ""}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3">
              <p className="text-ink-muted">Horários vagos (estimado)</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-accent-ink">
                {formatBRL(perdas.perda_horario_vazio_centavos)}
              </p>
              <p className="mt-0.5 tabular-nums text-ink-muted">
                {perdas.slots_vazios} vagas ×{" "}
                {formatBRL(perdas.ticket_medio_centavos)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Lista rápida cronológica para fechar em 1-2 toques */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Clock className="h-4 w-4 text-accent" />
            Atendimentos do dia
          </h2>
          <span className="text-xs text-ink-muted">
            Toque para fechar ou lançar extra
          </span>
        </div>

        {loading && !payload ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Carregando...
          </div>
        ) : error && !payload ? (
          <div className="rounded-xl border border-danger-border bg-danger-bg/60 py-10 px-4 text-center text-sm text-danger-ink space-y-2">
            <p className="font-semibold">Não foi possível carregar os atendimentos</p>
            <p className="text-xs opacity-90">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError(null);
                reload();
              }}
              className="mt-1 inline-flex h-9 items-center rounded-lg border border-danger-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : ativos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 py-10 text-center text-sm text-ink-muted">
            Nenhum atendimento agendado para este dia.
          </div>
        ) : (
          <div className="space-y-2">
            {ativos.map((ag) => {
              const meta = STATUS_META[ag.status];
              const barb = barbeiroMap.get(ag.barbeiro_id);
              const extrasCount =
                payload?.extrasPorAgendamento[ag.id]?.length ?? 0;
              const valorExibido =
                ag.status === "concluido"
                  ? ag.valor_total_centavos
                  : ag.preco_servico_centavos + (ag.valor_extras_centavos ?? 0);

              return (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => setSelectedAgId(ag.id)}
                  className={`flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition hover:brightness-105 cursor-pointer ${meta.cardClass}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="font-mono text-sm font-bold tabular-nums shrink-0">
                      {formatTimeInTz(ag.inicio, timeZone)}
                    </span>
                    <div className="min-w-0 leading-snug">
                      <p className="truncate text-sm font-bold">
                        {ag.cliente?.nome ?? "Cliente"}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-80">
                        <span className="truncate">
                          {ag.servico_nome_snapshot}
                        </span>
                        {isDono && barb && (
                          <span className="inline-flex items-center gap-1">
                            ·{" "}
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: barb.cor_agenda }}
                            />
                            {barb.apelido || barb.nome}
                          </span>
                        )}
                        {extrasCount > 0 && (
                          <span className="rounded bg-canvas/50 px-1.5 py-0.5 text-[10px] font-semibold">
                            +{extrasCount} extra{extrasCount > 1 ? "s" : ""}
                          </span>
                        )}
                        {ag.status === "concluido" && ag.forma_pagamento && (
                          <span>· {getPagamentoLabel(ag.forma_pagamento)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-bold tabular-nums">
                      {formatBRL(valorExibido)}
                    </span>
                    {ag.status === "agendado" ? (
                      <span className="rounded-md bg-accent px-2 py-0.5 text-[10px] font-bold text-on-accent">
                        Fechar
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold opacity-80">
                        {meta.label}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sheet de fechamento rápido */}
      <FechamentoSheet
        key={selectedAgId ?? "closed"}
        agendamentoId={selectedAgId}
        barbeiroMap={barbeiroMap}
        timeZone={timeZone}
        onClose={() => setSelectedAgId(null)}
        onChanged={reload}
      />

      {/* Modal de cancelados */}
      <ModalCancelados
        open={canceladosOpen}
        onClose={() => setCanceladosOpen(false)}
        cancelados={cancelados}
        barbeiroMap={barbeiroMap}
        timeZone={timeZone}
        periodoLabel={formatDateLongPt(dataRef, timeZone)}
        onSelectAgendamento={(ag) => setSelectedAgId(ag.id)}
      />
    </div>
  );
}
