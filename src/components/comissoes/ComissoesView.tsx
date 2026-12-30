"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Loader2,
  Lock,
  Unlock,
  Wallet,
} from "lucide-react";
import { formatBRL, formatPct } from "@/lib/money";
import { getInitials } from "@/lib/dates";
import {
  addDaysToDateStr,
  formatDateShortPt,
  formatTimeInTz,
  getMondayOfWeekStr,
} from "@/lib/slots";
import { getOrigemLabel, getPagamentoLabel } from "@/lib/constants";
import { notifyNotificationsChanged } from "@/lib/notifications";
import { isLoggingOut, LOGOUT_EVENT } from "@/lib/logout-signal";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import { DatePicker } from "@/components/ui/DatePicker";
import type {
  AgendamentoExtra,
  CicloPagamento,
  FormaPagamento,
  OrigemCliente,
} from "@/types/database";

interface ComissaoItem {
  id: string;
  inicio: string;
  cliente_nome: string;
  servico_nome: string;
  preco_servico_centavos: number;
  valor_extras_centavos: number;
  valor_total_centavos: number;
  comissao_servico_pct: number | null;
  comissao_servico_centavos: number;
  comissao_extras_centavos: number;
  comissao_total_centavos: number;
  forma_pagamento: FormaPagamento | null;
  origem_cliente: OrigemCliente;
  status_pagamento: "pago" | "fechado" | "aberto";
  extras: AgendamentoExtra[];
}

interface FechamentoInfo {
  id: string;
  barbeiro_id: string;
  barbeiro_nome?: string;
  periodo_inicio: string;
  periodo_fim: string;
  qtd_atendimentos: number;
  comissao_total_centavos: number;
  status: "fechado" | "pago";
  fechado_em: string;
  pago_em: string | null;
}

interface ResumoBarbeiro {
  barbeiro: {
    id: string;
    nome: string;
    apelido: string | null;
    cor_agenda: string;
    comissao_servico_pct: number;
    comissao_extra_pct: number | null;
    ativo: boolean;
  };
  qtd_atendimentos: number;
  total_servicos_centavos: number;
  total_extras_centavos: number;
  faturamento_total_centavos: number;
  comissao_servicos_centavos: number;
  comissao_extras_centavos: number;
  clube_comissao_centavos?: number;
  clube_previa_aberto_centavos?: number;
  comissao_subtotal_centavos?: number;
  minimo_garantido?: {
    modulo_ativo: boolean;
    barbeiro_ativo: boolean;
    mes_cheio: boolean;
    base: "so_servicos" | "servicos_produtos_clube";
    minimo_valor_centavos: number;
    aplicado: boolean;
    complemento_centavos: number;
  };
  comissao_total_centavos: number;
  gorjetas_centavos?: number;
  comissao_paga_centavos: number;
  comissao_fechada_centavos: number;
  comissao_aberta_centavos: number;
  status_periodo: "pago" | "parcial" | "fechado" | "aberto";
  tem_sobreposicao: boolean;
  fechamento: FechamentoInfo | null;
  itens: ComissaoItem[];
}

interface ComissoesPayload {
  isDono: boolean;
  inicio: string;
  fim: string;
  fusoHorario: string;
  resumoPorBarbeiro: ResumoBarbeiro[];
  totaisLoja: {
    qtd_atendimentos: number;
    total_servicos_centavos: number;
    total_extras_centavos: number;
    faturamento_total_centavos: number;
    comissao_total_centavos: number;
    comissao_paga_centavos: number;
    comissao_restante_centavos: number;
  } | null;
  resumoCaixa?: {
    total_centavos: number;
    gorjetas_total_centavos?: number;
    dinheiro_centavos: number;
    por_forma: {
      forma: FormaPagamento;
      label: string;
      qtd: number;
      valor_centavos: number;
      pct: number;
    }[];
  } | null;
  historicoFechamentos: FechamentoInfo[];
}

const CAIXA_BAR_COLORS: Record<FormaPagamento, string> = {
  pix: "#2d8a68",
  cartao_credito: "#5b9bd5",
  cartao_debito: "#c29b56",
  dinheiro: "#8b79c2",
  vale_presente: "#c47f4b",
  outro: "#6e7e99",
};

export function ComissoesView({
  isDono,
  todayStr,
  timeZone,
  cicloPagamento = "semanal",
}: {
  isDono: boolean;
  todayStr: string;
  timeZone: string;
  cicloPagamento?: CicloPagamento;
}) {
  const thisMonday = getMondayOfWeekStr(todayStr, timeZone);
  const thisSunday = addDaysToDateStr(thisMonday, 6, timeZone);
  const [yr, mo] = todayStr.split("-").map(Number);
  const lastDayOfMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const thisMonthStart = `${yr}-${String(mo).padStart(2, "0")}-01`;
  const thisMonthEnd = `${yr}-${String(mo).padStart(2, "0")}-${String(lastDayOfMonth).padStart(2, "0")}`;

  const [inicio, setInicio] = useState(
    cicloPagamento === "mensal" ? thisMonthStart : thisMonday
  );
  const [fim, setFim] = useState(
    cicloPagamento === "mensal" ? thisMonthEnd : thisSunday
  );
  const [payload, setPayload] = useState<ComissoesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmUnlockId, setConfirmUnlockId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [incluirHistorico, setIncluirHistorico] = useState(false);

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (isLoggingOut()) return;
    const controller = new AbortController();
    const onLogout = () => controller.abort();
    window.addEventListener(LOGOUT_EVENT, onLogout);

    fetch(
      `/api/comissoes?inicio=${inicio}&fim=${fim}${incluirHistorico ? "&incluirHistorico=1" : ""}`,
      {
        signal: controller.signal,
      }
    )
      .then(async (res) => {
        if (isLoggingOut()) {
          controller.abort();
          return null;
        }
        if (res.status === 401) {
          emitSessionExpired();
          throw new Error("Sua sessão expirou. Entre novamente para carregar as comissões.");
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar comissões.");
        return json as ComissoesPayload;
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
  }, [inicio, fim, incluirHistorico, refreshTick]);

  function aplicarPreset(tipo: "semana" | "passada" | "mes") {
    if (tipo === "semana") {
      setInicio(thisMonday);
      setFim(thisSunday);
    } else if (tipo === "passada") {
      const prevMon = addDaysToDateStr(thisMonday, -7, timeZone);
      const prevSun = addDaysToDateStr(prevMon, 6, timeZone);
      setInicio(prevMon);
      setFim(prevSun);
    } else {
      const [y, m] = todayStr.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      setInicio(`${y}-${String(m).padStart(2, "0")}-01`);
      setFim(`${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`);
    }
  }

  async function fecharSemana(barbeiroId: string) {
    setBusyId(barbeiroId);
    setError(null);
    try {
      const res = await fetch("/api/comissoes/fechar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barbeiroId, inicio, fim }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao fechar semana.");
        return;
      }
      notifyNotificationsChanged();
      reload();
    } finally {
      setBusyId(null);
    }
  }

  async function marcarPago(fechamentoId: string) {
    setBusyId(fechamentoId);
    setError(null);
    try {
      const res = await fetch(`/api/comissoes/${fechamentoId}/pagar`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao marcar como pago.");
        return;
      }
      notifyNotificationsChanged();
      reload();
    } finally {
      setBusyId(null);
    }
  }

  async function destravarSemana(fechamentoId: string) {
    setBusyId(fechamentoId);
    setError(null);
    try {
      const res = await fetch(`/api/comissoes/${fechamentoId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao destravar semana.");
        return;
      }
      setConfirmUnlockId(null);
      reload();
    } finally {
      setBusyId(null);
    }
  }

  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
  });

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {isDono ? "Fechamento de Comissões" : "Minhas Comissões"}
            </h1>
            <span className="rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 text-[10px] font-semibold text-accent-ink">
              {cicloPagamento === "mensal"
                ? "Ciclo mensal · fecha fim do mês"
                : "Ciclo semanal · fecha domingo"}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">
            {formatDateShortPt(inicio, timeZone)} até{" "}
            {formatDateShortPt(fim, timeZone)}
            {isDono
              ? " · Confira, feche e marque semanas como pagas."
              : " · Extrato transparente dos seus atendimentos e extras."}
          </p>
        </div>

        {isDono && (
          <div className="flex items-center gap-2">
            <a
              href={`/api/comissoes/excel?inicio=${inicio}&fim=${fim}`}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover"
            >
              <Download className="h-4 w-4" />
              Exportar Excel
            </a>
            <a
              href={`/api/comissoes/csv?inicio=${inicio}&fim=${fim}`}
              title="Baixar em formato CSV simples"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-surface px-3 text-xs font-medium text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            >
              CSV
            </a>
          </div>
        )}
      </div>

      {/* Filtro de período */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => aplicarPreset("semana")}
            className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
              inicio === thisMonday && fim === thisSunday
                ? "border-accent/50 bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-input text-ink-muted hover:text-ink"
            }`}
          >
            Esta semana
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset("passada")}
            className="h-9 rounded-xl border border-border-subtle bg-input px-3 text-xs font-semibold text-ink-muted transition hover:text-ink cursor-pointer"
          >
            Semana passada
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset("mes")}
            className="h-9 rounded-xl border border-border-subtle bg-input px-3 text-xs font-semibold text-ink-muted transition hover:text-ink cursor-pointer"
          >
            Este mês
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-muted">De</span>
          <DatePicker size="sm" value={inicio} onChange={setInicio} />
          <span className="text-xs text-ink-muted">até</span>
          <DatePicker size="sm" value={fim} onChange={(v) => { setLoading(true); setFim(v); }} />
          {isDono && (
            <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={incluirHistorico}
                onChange={(e) => {
                  setLoading(true);
                  setIncluirHistorico(e.target.checked);
                }}
                className="h-3.5 w-3.5 rounded accent-accent"
              />
              Histórico importado
            </label>
          )}
          {loading && payload && (
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              Atualizando...
            </span>
          )}
        </div>
      </div>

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

      {/* Totais gerais da barbearia (somente dono) */}
      {isDono && payload?.totaisLoja && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
            <p className="text-xs text-ink-muted">Atendimentos</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
              {payload.totaisLoja.qtd_atendimentos}
            </p>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
            <p className="text-xs text-ink-muted">Serviços (Total)</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
              {formatBRL(payload.totaisLoja.total_servicos_centavos)}
            </p>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
            <p className="text-xs text-ink-muted">Extras (Total)</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
              {formatBRL(payload.totaisLoja.total_extras_centavos)}
            </p>
          </div>
          <div className="rounded-2xl border border-accent/40 bg-accent-soft/70 p-4 shadow-calm">
            <p className="text-xs font-medium text-accent-ink">
              {payload.totaisLoja.comissao_restante_centavos === 0 &&
              payload.totaisLoja.comissao_paga_centavos > 0
                ? "Total pago"
                : "Total comissões"}
            </p>
            <p
              className={`mt-1.5 text-2xl font-bold tabular-nums ${
                payload.totaisLoja.comissao_restante_centavos === 0 &&
                payload.totaisLoja.comissao_paga_centavos > 0
                  ? "text-success-ink"
                  : "text-accent-ink"
              }`}
            >
              {formatBRL(payload.totaisLoja.comissao_total_centavos)}
            </p>
            {payload.totaisLoja.comissao_paga_centavos > 0 &&
              payload.totaisLoja.comissao_restante_centavos > 0 && (
                <p className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                  Pago: {formatBRL(payload.totaisLoja.comissao_paga_centavos)} · Falta:{" "}
                  {formatBRL(payload.totaisLoja.comissao_restante_centavos)}
                </p>
              )}
          </div>
        </div>
      )}

      {/* Conferência de caixa por forma de pagamento (somente dono) */}
      {isDono &&
        payload?.resumoCaixa &&
        payload.resumoCaixa.total_centavos > 0 && (
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-info-bg text-info-ink">
                  <CreditCard className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Conferência de caixa
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    Bata estes valores com banco, maquininha e gaveta antes de pagar.
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                  Total recebido
                </p>
                <p className="text-base font-bold tabular-nums text-ink">
                  {formatBRL(payload.resumoCaixa.total_centavos)}
                </p>
              </div>
            </div>

            <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-muted">
              {payload.resumoCaixa.por_forma
                .filter((fp) => fp.valor_centavos > 0)
                .map((fp) => (
                  <div
                    key={fp.forma}
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${fp.pct}%`,
                      backgroundColor: CAIXA_BAR_COLORS[fp.forma],
                    }}
                    title={`${fp.label}: ${formatBRL(fp.valor_centavos)}`}
                  />
                ))}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              {payload.resumoCaixa.por_forma.map((fp) => (
                  <div
                    key={fp.forma}
                    className="rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: CAIXA_BAR_COLORS[fp.forma] }}
                      />
                      <span>{fp.label}</span>
                    </div>
                    <p className="mt-1 text-sm font-bold tabular-nums text-ink">
                      {formatBRL(fp.valor_centavos)}
                    </p>
                    <p className="text-[10px] tabular-nums text-ink-muted">
                      {fp.qtd} {fp.qtd === 1 ? "atendimento" : "atendimentos"} ·{" "}
                      {fp.pct}%
                    </p>
                  </div>
                ))}
            </div>

            {payload.resumoCaixa.dinheiro_centavos > 0 && (
              <p className="text-[11px] text-ink-muted">
                Dinheiro em espécie no período:{" "}
                <strong className="tabular-nums text-ink">
                  {formatBRL(payload.resumoCaixa.dinheiro_centavos)}
                </strong>{" "}
                — confirme se ficou no caixa ou já foi descontado pelo barbeiro.
              </p>
            )}
            {(payload.resumoCaixa.gorjetas_total_centavos ?? 0) > 0 && (
              <p className="rounded-xl border border-info-border bg-info-bg/50 px-3 py-2 text-[11px] text-info-ink">
                Gorjetas no período (separadas do faturamento e comissão):{" "}
                <strong className="tabular-nums">
                  {formatBRL(payload.resumoCaixa.gorjetas_total_centavos ?? 0)}
                </strong>{" "}
                — 100% repassadas aos barbeiros.
              </p>
            )}
          </section>
        )}

      {/* Lista por barbeiro */}
      {loading && !payload ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-16 text-sm text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Calculando comissões...
        </div>
      ) : error && !payload ? (
        <div className="rounded-2xl border border-danger-border bg-danger-bg/60 p-10 text-center text-sm text-danger-ink space-y-2">
          <p className="font-semibold">Não foi possível carregar as comissões</p>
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
      ) : (payload?.resumoPorBarbeiro.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-10 text-center text-sm text-ink-muted">
          Nenhum dado de comissão encontrado para este período.
        </div>
      ) : (
        <div className="space-y-3">
          {payload?.resumoPorBarbeiro.map((r) => {
            const isOpen = expandedId === r.barbeiro.id;
            const statusPeriodo = r.status_periodo;
            const faltaPagar = r.comissao_fechada_centavos + r.comissao_aberta_centavos;

            return (
              <div
                key={r.barbeiro.id}
                className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-calm"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="barber-avatar flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                        style={{ backgroundColor: r.barbeiro.cor_agenda }}
                      >
                        {getInitials(r.barbeiro.nome)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-bold text-ink">
                            {r.barbeiro.nome}
                          </p>
                          {statusPeriodo === "pago" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2 py-0.5 text-[10px] font-semibold text-success-ink">
                              <CheckCircle2 className="h-3 w-3" />
                              Paga
                            </span>
                          ) : statusPeriodo === "parcial" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-info-border bg-info-bg px-2 py-0.5 text-[10px] font-semibold text-info-ink">
                              Parcialmente paga
                            </span>
                          ) : statusPeriodo === "fechado" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
                              <Lock className="h-3 w-3" />
                              Fechada
                            </span>
                          ) : (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                              Aberta
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted">
                          {r.qtd_atendimentos}{" "}
                          {r.qtd_atendimentos === 1
                            ? "atendimento"
                            : "atendimentos"}{" "}
                          · Serviço{" "}
                          {formatPct(r.barbeiro.comissao_servico_pct)} · Extra{" "}
                          {formatPct(
                            r.barbeiro.comissao_extra_pct ??
                              r.barbeiro.comissao_servico_pct
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                      <div className="text-left sm:text-right">
                        <p className="text-[11px] text-ink-muted">
                          {statusPeriodo === "pago"
                            ? "Total pago"
                            : statusPeriodo === "parcial"
                              ? "Falta pagar"
                              : "Total a pagar"}
                        </p>
                        <p
                          className={`text-xl font-bold tabular-nums ${
                            statusPeriodo === "pago"
                              ? "text-success-ink"
                              : "text-accent-ink"
                          }`}
                        >
                          {formatBRL(
                            statusPeriodo === "parcial"
                              ? faltaPagar
                              : r.comissao_total_centavos
                          )}
                        </p>
                        {statusPeriodo === "parcial" && (
                          <p className="text-[10px] tabular-nums text-success-ink">
                            Já pago: {formatBRL(r.comissao_paga_centavos)}
                          </p>
                        )}
                        {(r.gorjetas_centavos ?? 0) > 0 && (
                          <p className="text-[10px] tabular-nums text-info-ink">
                            Gorjetas (separadas): +{formatBRL(r.gorjetas_centavos ?? 0)}
                          </p>
                        )}
                        {(r.clube_comissao_centavos ?? 0) > 0 && (
                          <p className="text-[10px] tabular-nums text-accent-ink">
                            Clube fechado: +{formatBRL(r.clube_comissao_centavos ?? 0)}
                          </p>
                        )}
                        {(r.clube_previa_aberto_centavos ?? 0) > 0 && (
                          <p className="text-[10px] tabular-nums text-warning-ink">
                            Prévia Clube em aberto:{" "}
                            {formatBRL(r.clube_previa_aberto_centavos ?? 0)}
                          </p>
                        )}
                        {r.minimo_garantido?.modulo_ativo &&
                          r.minimo_garantido.barbeiro_ativo &&
                          (r.minimo_garantido.mes_cheio ? (
                            r.minimo_garantido.aplicado ? (
                              <p className="text-[10px] tabular-nums font-semibold text-warning-ink">
                                Mínimo garantido aplicado (+
                                {formatBRL(r.minimo_garantido.complemento_centavos)}{" "}
                                comp.)
                              </p>
                            ) : (
                              <p className="text-[10px] tabular-nums text-ink-muted">
                                Mínimo{" "}
                                {formatBRL(r.minimo_garantido.minimo_valor_centavos)}{" "}
                                atingido
                              </p>
                            )
                          ) : (
                            <p className="text-[10px] tabular-nums text-ink-muted">
                              Mínimo mensal (
                              {formatBRL(r.minimo_garantido.minimo_valor_centavos)})
                              apurado no mês
                            </p>
                          ))}
                      </div>

                      {isDono && (
                        <div className="flex flex-col items-start gap-1 sm:items-end">
                          <div className="flex items-center gap-2">
                            {!r.fechamento && !r.tem_sobreposicao && statusPeriodo === "aberto" && (
                              <button
                                type="button"
                                disabled={busyId === r.barbeiro.id}
                                onClick={() => fecharSemana(r.barbeiro.id)}
                                title="Trava o valor do período para pagamento. Pode ser destravado antes de pagar."
                                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-solid px-3.5 text-xs font-semibold text-on-solid hover:bg-solid-hover disabled:opacity-60 cursor-pointer"
                              >
                                {busyId === r.barbeiro.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                                Fechar semana
                              </button>
                            )}
                            {r.fechamento && r.fechamento.status === "fechado" && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === r.fechamento.id}
                                  onClick={() => marcarPago(r.fechamento!.id)}
                                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                                >
                                  <Wallet className="h-3.5 w-3.5" />
                                  Marcar paga
                                </button>
                                {confirmUnlockId === r.fechamento.id ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busyId === r.fechamento.id}
                                      onClick={() => destravarSemana(r.fechamento!.id)}
                                      className="inline-flex h-10 items-center rounded-xl bg-warning-ink px-3 text-xs font-bold text-canvas disabled:opacity-60 cursor-pointer"
                                    >
                                      Destravar?
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmUnlockId(null)}
                                      className="inline-flex h-10 items-center rounded-xl border border-border-subtle px-2.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyId === r.fechamento.id}
                                    onClick={() => setConfirmUnlockId(r.fechamento!.id)}
                                    title="Destravar semana"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                                  >
                                    <Unlock className="h-4 w-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                          {!r.fechamento && !r.tem_sobreposicao && statusPeriodo === "aberto" && (
                            <p className="max-w-[230px] text-[10px] leading-snug text-ink-muted sm:text-right">
                              Trava o valor do período para pagamento. Dá para destravar antes de pagar.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Mini breakdown */}
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-canvas/70 p-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-ink-muted">Serviços (Total)</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-ink">
                        {formatBRL(r.total_servicos_centavos)}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Extras (Total)</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-ink">
                        {formatBRL(r.total_extras_centavos)}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Serviços (Comissão)</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-success-ink">
                        {formatBRL(r.comissao_servicos_centavos)}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Extras (Comissão)</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-success-ink">
                        {formatBRL(r.comissao_extras_centavos)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : r.barbeiro.id)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <span>
                      {isOpen
                        ? "Ocultar atendimentos"
                        : `Ver detalhamento (${r.itens.length} ${
                            r.itens.length === 1 ? "atendimento" : "atendimentos"
                          })`}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Drill-down completo */}
                {isOpen && (
                  <div className="border-t border-border-subtle bg-canvas/45 p-4 sm:px-5 space-y-2">
                    {r.itens.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-muted">
                        Nenhum atendimento concluído neste período.
                      </p>
                    ) : (
                      r.itens.map((it) => (
                        <div
                          key={it.id}
                          className="rounded-xl border border-border-subtle bg-surface p-3 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-semibold tabular-nums text-ink-muted">
                                {dateFmt.format(new Date(it.inicio))}{" "}
                                {formatTimeInTz(it.inicio, timeZone)}
                              </span>{" "}
                              <strong className="text-ink">{it.cliente_nome}</strong>{" "}
                              <span className="text-ink-muted">
                                · {it.servico_nome}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  it.status_pagamento === "pago"
                                    ? "bg-success-bg text-success-ink border border-success-border"
                                    : it.status_pagamento === "fechado"
                                      ? "bg-accent-soft text-accent-ink border border-accent/40"
                                      : "bg-surface-muted text-ink-muted"
                                }`}
                              >
                                {it.status_pagamento === "pago"
                                  ? "Pago"
                                  : it.status_pagamento === "fechado"
                                    ? "Fechado"
                                    : "Em aberto"}
                              </span>
                              <span className="font-bold tabular-nums text-success-ink">
                                +{formatBRL(it.comissao_total_centavos)}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] tabular-nums text-ink-muted">
                            Serviço: {formatBRL(it.preco_servico_centavos)} (
                            {formatPct(it.comissao_servico_pct)} ={" "}
                            {formatBRL(it.comissao_servico_centavos)}) ·{" "}
                            {getPagamentoLabel(it.forma_pagamento)} ·{" "}
                            {getOrigemLabel(it.origem_cliente)}
                          </p>
                          {it.extras.length > 0 && (
                            <div className="space-y-1 border-t border-border-subtle/70 pt-1.5">
                              {it.extras.map((ex) => (
                                <div
                                  key={ex.id}
                                  className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] tabular-nums text-ink-muted"
                                >
                                  <p className="flex flex-wrap items-center gap-1.5">
                                    <span>
                                      + Extra:{" "}
                                      <strong className="text-ink">
                                        {ex.descricao}
                                      </strong>
                                    </span>
                                    <span>
                                      ({dateFmt.format(new Date(ex.registrado_em))}{" "}
                                      {formatTimeInTz(ex.registrado_em, timeZone)}
                                      {ex.registrado_por_nome
                                        ? ` · por ${ex.registrado_por_nome}`
                                        : ""}
                                      )
                                    </span>
                                    {ex.lancado_depois && (
                                      <span
                                        title="Este extra foi registrado em um dia posterior ao atendimento."
                                        className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-1.5 py-0.5 text-[9px] font-semibold text-warning-ink"
                                      >
                                        <AlertTriangle className="h-2.5 w-2.5" />
                                        Lançado depois
                                      </span>
                                    )}
                                  </p>
                                  <span>
                                    {formatBRL(ex.valor_centavos)} →{" "}
                                    <span className="font-semibold text-success-ink">
                                      {formatBRL(ex.comissao_centavos)} (
                                      {formatPct(ex.comissao_pct_snapshot)})
                                    </span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Histórico de semanas fechadas/pagas */}
      {payload && payload.historicoFechamentos.length > 0 && (
        <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-3">
          <h2 className="text-sm font-bold text-ink">
            Histórico de fechamentos
          </h2>
          <div className="divide-y divide-border-subtle">
            {payload.historicoFechamentos.slice(0, 12).map((fc) => (
              <div
                key={fc.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {isDono ? `${fc.barbeiro_nome} · ` : ""}
                    {formatDateShortPt(fc.periodo_inicio, timeZone)} a{" "}
                    {formatDateShortPt(fc.periodo_fim, timeZone)}
                  </p>
                  <p className="text-ink-muted">
                    {fc.qtd_atendimentos}{" "}
                    {fc.qtd_atendimentos === 1 ? "atendimento" : "atendimentos"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums text-ink">
                    {formatBRL(fc.comissao_total_centavos)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      fc.status === "pago"
                        ? "border border-success-border bg-success-bg text-success-ink"
                        : "border border-accent/40 bg-accent-soft text-accent-ink"
                    }`}
                  >
                    {fc.status === "pago" ? "Paga" : "Fechada"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
