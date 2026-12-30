"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarOff,
  Clock,
  Check,
  Copy,
  CreditCard,
  Loader2,
  MessageCircle,
  Receipt,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@/lib/money";
import { getInitials } from "@/lib/dates";
import { PainelGestaoSection } from "@/components/painel/PainelGestaoSection";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import {
  addDaysToDateStr,
  formatDateShortPt,
  formatTimeInTz,
  getMondayOfWeekStr,
} from "@/lib/slots";
import {
  buildRemarketingMsg,
  getMotivoAjusteLabel,
  ORIGENS_SELECIONAVEIS,
} from "@/lib/constants";
import { isLoggingOut, LOGOUT_EVENT } from "@/lib/logout-signal";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import { DatePicker } from "@/components/ui/DatePicker";
import {
  OnboardingChecklist,
  type OnboardingStep,
} from "@/components/painel/OnboardingChecklist";
import { SystemErrorsAlert } from "@/components/painel/SystemErrorsAlert";
import type { LossSummary } from "@/lib/losses";
import type { FormaPagamento, OrigemCliente } from "@/types/database";

interface PainelPayload {
  isDono: boolean;
  inicio: string;
  fim: string;
  prevInicio: string;
  prevFim: string;
  granularity?: "dia" | "mes";
  diasClienteSumido: number;
  kpis: {
    faturamento_total_centavos: number;
    faturamento_servicos_centavos: number;
    faturamento_extras_centavos: number;
    clube_receita_centavos?: number;
    minimo_complemento_centavos?: number;
    gorjetas_total_centavos?: number;
    faturamento_anterior_centavos: number;
    comissao_total_centavos: number;
    margem_loja_centavos: number;
    lucro_liquido_centavos?: number | null;
    margem_liquida_pct?: number | null;
    qtd_concluidos: number;
    qtd_concluidos_anterior: number;
    total_agendamentos_periodo: number;
    taxa_conclusao_pct: number;
    ticket_medio_centavos: number;
  };
  custosFixos?: {
    total_mensal_centavos: number;
    periodo_centavos: number;
    mes_cheio: boolean;
    fator_label: string;
    qtd_ativos: number;
    migration_pendente: boolean;
  } | null;
  taxas?: {
    imposto_percentual: number;
    taxa_cartao_percentual: number;
    descontar_taxas_antes_comissao: boolean;
    base_cartao_centavos: number;
    taxa_cartao_centavos: number;
    imposto_centavos: number;
    comissao_efetiva_centavos: number;
    economia_comissao_centavos: number;
  } | null;
  perdas: LossSummary;
  perdasInicioLimitado?: boolean;
  perdasDataInicio?: string;
  porOrigem: {
    origem: string;
    label: string;
    short: string;
    qtd: number;
    valor_centavos: number;
    pct: number;
  }[];
  porPagamento: {
    forma: string;
    label: string;
    qtd: number;
    valor_centavos: number;
    pct: number;
  }[];
  porTurno: {
    turno: string;
    label: string;
    faixa: string;
    qtd: number;
    valor_centavos: number;
    pct: number;
  }[];
  serieDiaria: {
    data: string;
    label: string;
    dataCompleta: string;
    faturamento_centavos: number;
    perdas_centavos: number;
    atendimentos: number;
  }[];
  origensPendentes?: {
    total: number;
    itens: {
      id: string;
      inicio: string;
      cliente_nome: string;
      servico_nome: string;
      barbeiro_nome: string;
      forma_pagamento: FormaPagamento;
    }[];
  };
  comandasAjustadas?: {
    total_qtd: number;
    total_desconto_centavos: number;
    por_motivo: {
      motivo: string;
      qtd: number;
      total_desconto_centavos: number;
    }[];
    itens: {
      id: string;
      inicio: string;
      barbeiro_id: string;
      barbeiro_nome: string;
      cliente_nome: string;
      servico_nome: string;
      motivo_ajuste: string;
      valor_tabela_centavos: number;
      valor_pago_centavos: number;
      desconto_centavos: number;
      comissao_total_centavos: number;
      obs_comanda: string | null;
    }[];
    barbeiros: { id: string; nome: string }[];
  };
  retencao: {
    novos: number;
    recorrentes: number;
    sumidos_total: number;
    sumidos: {
      id: string;
      nome: string;
      telefone_whatsapp: string;
      dias_sem_voltar: number;
      ultima_visita_em: string;
      ultimo_barbeiro: string;
      ultimo_servico: string;
      total_visitas: number;
    }[];
  };
  rankingBarbeiros:
    | {
        id: string;
        nome: string;
        cor_agenda: string;
        atendimentos: number;
        faltas: number;
        extras_centavos: number;
        faturamento_centavos: number;
        comissao_centavos: number;
      }[]
    | null;
}

const ORIGIN_COLORS = [
  "#c29b56", // Bronze dourado
  "#4f86b8", // Azul aço suave
  "#2d8a68", // Verde floresta unificado
  "#8372b8", // Lavanda fechada
  "#c47f4b", // Âmbar terracota
  "#6e7e99", // Ardósia
];

const PAYMENT_COLORS = [
  "#2d8a68", // Pix (verde unificado)
  "#4f86b8", // Crédito
  "#c29b56", // Débito
  "#8372b8", // Dinheiro
  "#c47f4b", // Vale-presente
  "#6e7e99", // Outro
];

function DeltaBadge({ atual, anterior }: { atual: number; anterior: number }) {
  if (anterior <= 0) {
    if (atual <= 0) return null;
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-success-border bg-success-bg px-1.5 py-0.5 text-[10px] font-semibold text-success-ink">
        <ArrowUpRight className="h-3 w-3" />
        Novo
      </span>
    );
  }
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  if (pct === 0) {
    return (
      <span className="rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
        0%
      </span>
    );
  }
  const up = pct > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
        up
          ? "border-success-border bg-success-bg text-success-ink"
          : "border-danger-border bg-danger-bg text-danger-ink"
      }`}
    >
      {up ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {up ? "+" : ""}
      {pct}%
    </span>
  );
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  name?: string;
  value?: number;
  payload?: {
    dataCompleta?: string;
    atendimentos?: number;
    label?: string;
    qtd?: number;
    pct?: number;
  };
}

function RevenueTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const fat = payload.find((p) => p.dataKey === "faturamento")?.value ?? 0;

  return (
    <div className="rounded-xl border border-border-strong bg-surface-elevated px-3.5 py-2.5 text-xs shadow-pop space-y-1.5">
      <p className="font-bold text-ink border-b border-border-subtle pb-1">
        {row?.dataCompleta}
      </p>
      <div className="flex items-center justify-between gap-5">
        <span className="inline-flex items-center gap-1.5 text-ink-muted">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Faturamento
        </span>
        <span className="font-bold tabular-nums text-ink">
          {formatBRL(Math.round(fat * 100))}
        </span>
      </div>
      <p className="text-[10px] text-ink-muted pt-0.5 tabular-nums">
        {row?.atendimentos ?? 0}{" "}
        {(row?.atendimentos ?? 0) === 1 ? "atendimento concluído" : "atendimentos concluídos"}
      </p>
    </div>
  );
}

function MonthlyRevenueTooltip({
  active,
  payload,
  totalAnualCentavos,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  totalAnualCentavos: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const fatCentavos = Math.round((payload[0].value ?? 0) * 100);
  const pctAno =
    totalAnualCentavos > 0
      ? Math.round((fatCentavos / totalAnualCentavos) * 100)
      : 0;

  return (
    <div className="rounded-xl border border-accent/40 bg-surface-elevated px-3.5 py-2.5 text-xs shadow-pop space-y-1.5">
      <p className="font-bold text-ink border-b border-border-subtle pb-1">
        {row?.dataCompleta}
      </p>
      <div className="flex items-center justify-between gap-5">
        <span className="inline-flex items-center gap-1.5 text-ink-muted">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Faturamento
        </span>
        <span className="font-bold tabular-nums text-accent-ink">
          {formatBRL(fatCentavos)}
        </span>
      </div>
      {fatCentavos > 0 && (
        <div className="flex items-center justify-between gap-5 text-[11px]">
          <span className="text-ink-muted">Fatia do período</span>
          <span className="font-semibold tabular-nums text-ink">{pctAno}%</span>
        </div>
      )}
      <p className="text-[10px] text-ink-muted pt-0.5 tabular-nums">
        {row?.atendimentos ?? 0}{" "}
        {(row?.atendimentos ?? 0) === 1
          ? "atendimento concluído"
          : "atendimentos concluídos"}
      </p>
    </div>
  );
}

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="rounded-xl border border-border-strong bg-surface-elevated px-3 py-2 text-xs shadow-pop">
      <p className="font-bold text-ink">{item.payload?.label}</p>
      <p className="tabular-nums text-accent-ink font-semibold mt-0.5">
        {formatBRL(Math.round((item.value ?? 0) * 100))}
      </p>
      <p className="text-[10px] text-ink-muted tabular-nums">
        {item.payload?.qtd ?? 0}{" "}
        {(item.payload?.qtd ?? 0) === 1 ? "atendimento" : "atendimentos"} ·{" "}
        {item.payload?.pct ?? 0}%
      </p>
    </div>
  );
}

export function PainelView({
  isDono,
  nomeBarbearia,
  bookingUrl,
  todayStr,
  timeZone,
  onboardingSteps = [],
}: {
  isDono: boolean;
  nomeBarbearia: string;
  bookingUrl?: string;
  todayStr: string;
  timeZone: string;
  onboardingSteps?: OnboardingStep[];
}) {
  const thisMonday = getMondayOfWeekStr(todayStr, timeZone);
  const thisSunday = addDaysToDateStr(thisMonday, 6, timeZone);

  const [inicio, setInicio] = useState(thisMonday);
  const [fim, setFim] = useState(thisSunday);
  const [incluirHistorico, setIncluirHistorico] = useState(false);
  const [preset, setPreset] = useState<
    "semana" | "passada" | "mes" | "ano" | "custom"
  >("semana");
  const [payload, setPayload] = useState<PainelPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [showPendentesOrigem, setShowPendentesOrigem] = useState(false);
  const [savingOrigemId, setSavingOrigemId] = useState<string | null>(null);
  const [origemFeedbackErr, setOrigemFeedbackErr] = useState<string | null>(null);
  const [copiedSumidoId, setCopiedSumidoId] = useState<string | null>(null);
  const [filtroBarbAjuste, setFiltroBarbAjuste] = useState<string>("todos");

  useEffect(() => {
    if (isLoggingOut()) return;
    const controller = new AbortController();
    const onLogout = () => controller.abort();
    window.addEventListener(LOGOUT_EVENT, onLogout);

    fetch(
      `/api/painel?inicio=${inicio}&fim=${fim}${incluirHistorico ? "&incluirHistorico=1" : ""}`,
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
          throw new Error("Sua sessão expirou. Entre novamente para ver o painel.");
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar painel.");
        return json as PainelPayload;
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

  async function definirOrigemRapida(
    agendamentoId: string,
    formaPagamento: FormaPagamento,
    origemCliente: OrigemCliente
  ) {
    setSavingOrigemId(agendamentoId);
    setOrigemFeedbackErr(null);
    try {
      const res = await fetch(
        `/api/agenda/agendamentos/${agendamentoId}/pagamento`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ formaPagamento, origemCliente }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setOrigemFeedbackErr(
          json.error ?? "Não foi possível salvar a origem."
        );
        return;
      }
      setRefreshTick((t) => t + 1);
    } catch {
      setOrigemFeedbackErr("Erro ao salvar origem.");
    } finally {
      setSavingOrigemId(null);
    }
  }

  async function copiarMsgRemarketing(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiedSumidoId(id);
      setTimeout(() => setCopiedSumidoId(null), 1800);
    } catch {
      // ignora erro de clipboard em contexto restrito
    }
  }

  function aplicarPreset(tipo: "semana" | "passada" | "mes" | "ano") {
    setPreset(tipo);
    setLoading(true);
    if (tipo === "semana") {
      setInicio(thisMonday);
      setFim(thisSunday);
    } else if (tipo === "passada") {
      const prevMon = addDaysToDateStr(thisMonday, -7, timeZone);
      const prevSun = addDaysToDateStr(prevMon, 6, timeZone);
      setInicio(prevMon);
      setFim(prevSun);
    } else if (tipo === "mes") {
      const [y, m] = todayStr.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      setInicio(`${y}-${String(m).padStart(2, "0")}-01`);
      setFim(`${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`);
    } else {
      const year = todayStr.slice(0, 4);
      setInicio(`${year}-01-01`);
      setFim(`${year}-12-31`);
    }
  }

  const fatTotal = payload?.kpis.faturamento_total_centavos ?? 0;
  const fatServ = payload?.kpis.faturamento_servicos_centavos ?? 0;
  const fatExtras = payload?.kpis.faturamento_extras_centavos ?? 0;
  const pctServ = fatTotal > 0 ? Math.round((fatServ / fatTotal) * 100) : 0;
  const pctExtras = fatTotal > 0 ? 100 - pctServ : 0;

  const comTotal = payload?.kpis.comissao_total_centavos ?? 0;
  const margemLoja = payload?.kpis.margem_loja_centavos ?? 0;
  const pctComissao = fatTotal > 0 ? Math.round((comTotal / fatTotal) * 100) : 0;

  const custosFixosInfo = payload?.custosFixos ?? null;
  const temCustosFixos = (custosFixosInfo?.qtd_ativos ?? 0) > 0;
  const custosPeriodo = custosFixosInfo?.periodo_centavos ?? 0;
  const lucroLiquido =
    payload?.kpis.lucro_liquido_centavos !== undefined &&
    payload?.kpis.lucro_liquido_centavos !== null
      ? payload.kpis.lucro_liquido_centavos
      : margemLoja - custosPeriodo;
  const margemLiquidaPct =
    payload?.kpis.margem_liquida_pct !== undefined &&
    payload?.kpis.margem_liquida_pct !== null
      ? payload.kpis.margem_liquida_pct
      : fatTotal > 0
        ? Math.round((lucroLiquido / fatTotal) * 100)
        : 0;
  const lucroNegativo = lucroLiquido < 0;

  const perdaTotal = payload?.perdas.perda_total_centavos ?? 0;

  const isAnual = payload?.granularity === "mes";
  const anoRefInicio = inicio.slice(0, 4);
  const anoRefFim = fim.slice(0, 4);
  const labelAno =
    anoRefInicio === anoRefFim ? anoRefInicio : `${anoRefInicio}–${anoRefFim}`;
  const mesesComMovimento = isAnual
    ? (payload?.serieDiaria ?? []).filter((d) => d.faturamento_centavos > 0)
    : [];
  const mediaMensalAtivos =
    mesesComMovimento.length > 0
      ? Math.round(
          mesesComMovimento.reduce((s, d) => s + d.faturamento_centavos, 0) /
            mesesComMovimento.length
        )
      : 0;
  const maxFatSerie = Math.max(
    0,
    ...(payload?.serieDiaria ?? []).map((d) => d.faturamento_centavos)
  );

  const serieChart = (payload?.serieDiaria ?? []).map((d) => ({
    ...d,
    faturamento: d.faturamento_centavos / 100,
  }));

  const origensComValor = (payload?.porOrigem ?? [])
    .filter((o) => o.valor_centavos > 0)
    .sort((a, b) => b.valor_centavos - a.valor_centavos)
    .map((o, idx) => ({
      ...o,
      value: o.valor_centavos / 100,
      color: ORIGIN_COLORS[idx % ORIGIN_COLORS.length],
    }));

  const origensAllSorted = (payload?.porOrigem ?? [])
    .slice()
    .sort((a, b) => b.valor_centavos - a.valor_centavos)
    .map((o, idx) => ({
      ...o,
      color: ORIGIN_COLORS[idx % ORIGIN_COLORS.length],
    }));

  const perdasFalta = payload?.perdas.perda_falta_centavos ?? 0;
  const perdasCanc = payload?.perdas.perda_cancelamento_liquida_centavos ?? 0;
  const perdasVazio = payload?.perdas.perda_horario_vazio_centavos ?? 0;
  const shareFalta = perdaTotal > 0 ? (perdasFalta / perdaTotal) * 100 : 0;
  const shareCanc = perdaTotal > 0 ? (perdasCanc / perdaTotal) * 100 : 0;
  const shareVazio = perdaTotal > 0 ? (perdasVazio / perdaTotal) * 100 : 0;

  const totalClientesPeriodo =
    (payload?.retencao.novos ?? 0) + (payload?.retencao.recorrentes ?? 0);
  const pctNovos =
    totalClientesPeriodo > 0
      ? Math.round(((payload?.retencao.novos ?? 0) / totalClientesPeriodo) * 100)
      : 0;

  const maxEquipeFat = Math.max(
    1,
    ...(payload?.rankingBarbeiros ?? []).map((b) => b.faturamento_centavos)
  );

  // Insights automáticos em português simples (leitura em 2 segundos)
  const melhorDia = (payload?.serieDiaria ?? []).reduce<
    PainelPayload["serieDiaria"][number] | null
  >(
    (best, cur) =>
      cur.faturamento_centavos > (best?.faturamento_centavos ?? 0) ? cur : best,
    null
  );
  const melhorOrigem =
    origensComValor.length > 0 ? origensComValor[0] : null;
  const maxTurnoVal = Math.max(
    ...(payload?.porTurno ?? []).map((x) => x.valor_centavos),
    0
  );

  return (
    <div className="space-y-6">
      {/* Cabeçalho Executivo */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent-soft px-3 py-0.5 text-[11px] font-semibold tracking-wide text-accent-ink">
            <Sparkles className="h-3 w-3" />
            Painel de Controle
          </span>
          <h1 className="mt-2.5 text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
            {isDono ? nomeBarbearia : "Meu Desempenho"}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <span>
              {formatDateShortPt(inicio, timeZone)} até{" "}
              {formatDateShortPt(fim, timeZone)} · comparado ao período anterior
            </span>
            {isAnual && (
              <span className="rounded-full border border-accent/40 bg-accent-soft px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-accent-ink">
                Visão anual · {labelAno}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDono && (
            <Link
              href="/app/comissoes"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover"
            >
              <Wallet className="h-4 w-4" />
              Fechar comissões
            </Link>
          )}
        </div>
      </div>

      {isDono && <SystemErrorsAlert />}

      {/* Barra de período */}
      {isDono && onboardingSteps.length > 0 && (
        <OnboardingChecklist steps={onboardingSteps} />
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface/95 p-3 shadow-calm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl bg-input p-1 border border-border-subtle/70">
          {(
            [
              ["semana", "Esta semana"],
              ["passada", "Semana passada"],
              ["mes", "Este mês"],
              ["ano", "Este ano"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => aplicarPreset(key)}
              className={`h-8 rounded-lg border px-3.5 text-xs font-semibold transition cursor-pointer ${
                preset === key
                  ? "border-accent/35 bg-accent-soft text-accent-ink"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-muted">De</span>
          <DatePicker
            size="sm"
            value={inicio}
            onChange={(val) => {
              setPreset("custom");
              setLoading(true);
              setInicio(val);
            }}
          />
          <span className="text-xs text-ink-muted">até</span>
          <DatePicker
            size="sm"
            value={fim}
            onChange={(val) => {
              setPreset("custom");
              setLoading(true);
              setFim(val);
            }}
          />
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft/60 px-2.5 py-1 text-[11px] font-medium text-accent-ink">
              <Loader2 className="h-3 w-3 animate-spin" />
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
              setRefreshTick((t) => t + 1);
            }}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-surface-muted cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {loading && !payload ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-20 text-sm text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Montando painel executivo...
        </div>
      ) : payload ? (
        <div
          className={`space-y-6 transition-opacity duration-200 ${
            loading ? "opacity-65" : ""
          }`}
        >
          {/* Frase-resumo automática (100% focada no realizado e no lucro real) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-accent/30 bg-accent-soft/50 px-4 py-3 text-sm leading-relaxed text-ink shadow-calm">
            <span className="text-ink-muted">Resumo rápido:</span>
            {payload.kpis.qtd_concluidos === 0 ? (
              <span>
                Ainda não há atendimentos concluídos neste período.
                {isDono && temCustosFixos && (
                  <>
                    {" "}
                    A fatia de custos fixos prevista é{" "}
                    <strong className="tabular-nums text-ink">
                      {formatBRL(custosPeriodo)}
                    </strong>
                    .
                  </>
                )}
              </span>
            ) : (
              <span>
                Você atendeu{" "}
                <strong className="tabular-nums">
                  {payload.kpis.qtd_concluidos}{" "}
                  {payload.kpis.qtd_concluidos === 1 ? "cliente" : "clientes"}
                </strong>
                , faturou{" "}
                <strong className="tabular-nums text-ink">
                  {formatBRL(fatTotal)}
                </strong>
                {isDono && (
                  <>
                    {" "}
                    — após{" "}
                    <strong className="tabular-nums text-accent-ink">
                      {formatBRL(comTotal)}
                    </strong>{" "}
                    de comissões
                    {temCustosFixos && (
                      <>
                        {" "}
                        e{" "}
                        <strong className="tabular-nums text-ink">
                          {formatBRL(custosPeriodo)}
                        </strong>{" "}
                        de custos fixos
                      </>
                    )}
                    ,{" "}
                    {lucroNegativo ? (
                      <>
                        faltaram{" "}
                        <strong className="tabular-nums text-danger-ink">
                          {formatBRL(Math.abs(lucroLiquido))}
                        </strong>{" "}
                        para cobrir o período
                      </>
                    ) : (
                      <>
                        sobrou{" "}
                        <strong className="tabular-nums text-success-ink">
                          {formatBRL(lucroLiquido)}
                        </strong>{" "}
                        de{" "}
                        <strong>
                          {temCustosFixos
                            ? "lucro líquido real"
                            : "lucro da barbearia"}
                        </strong>
                        {!temCustosFixos && " (antes de custos fixos)"}
                      </>
                    )}
                  </>
                )}
                .
              </span>
            )}
          </div>

          {/* Alerta acionável: atendimentos concluídos sem origem informada */}
          {(payload.origensPendentes?.total ?? 0) > 0 && (
            <div className="rounded-2xl border border-warning-border bg-warning-bg/65 p-4 shadow-calm space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" />
                  <div className="text-xs leading-relaxed text-ink">
                    <p>
                      <strong className="tabular-nums text-warning-ink">
                        {payload.origensPendentes!.total}{" "}
                        {payload.origensPendentes!.total === 1
                          ? "atendimento concluído"
                          : "atendimentos concluídos"}
                      </strong>{" "}
                      sem origem informada neste período.
                    </p>
                    {isDono && (
                      <p className="text-ink-muted">
                        Para evitar esquecimentos, use os{" "}
                        <Link
                          href="/app/config/barbearia"
                          className="font-semibold text-accent-ink hover:underline"
                        >
                          links com rastreio automático
                        </Link>{" "}
                        no Instagram, Google e Anúncios.
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPendentesOrigem((v) => !v);
                    setOrigemFeedbackErr(null);
                  }}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-warning-border bg-surface px-3.5 text-xs font-semibold text-warning-ink transition hover:opacity-90 cursor-pointer"
                >
                  {showPendentesOrigem ? "Fechar lista" : "Preencher agora"}
                </button>
              </div>

              {origemFeedbackErr && (
                <p className="rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {origemFeedbackErr}
                </p>
              )}

              {showPendentesOrigem && (
                <div className="space-y-2 border-t border-warning-border/50 pt-3">
                  {(payload.origensPendentes?.itens ?? []).map((item) => {
                    const busy = savingOrigemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 text-xs">
                          <p className="truncate font-semibold text-ink">
                            {item.cliente_nome}{" "}
                            <span className="font-normal text-ink-muted">
                              · {item.servico_nome}
                            </span>
                          </p>
                          <p className="tabular-nums text-[11px] text-ink-muted">
                            {formatTimeInTz(item.inicio, timeZone)} ·{" "}
                            {item.barbeiro_nome}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ORIGENS_SELECIONAVEIS.map((o) => (
                            <button
                              key={o.value}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                definirOrigemRapida(
                                  item.id,
                                  item.forma_pagamento,
                                  o.value
                                )
                              }
                              className="h-8 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-medium text-ink transition hover:border-accent hover:bg-accent-soft hover:text-accent-ink disabled:opacity-50 cursor-pointer"
                            >
                              {o.short}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {(payload.origensPendentes?.total ?? 0) >
                    (payload.origensPendentes?.itens.length ?? 0) && (
                    <p className="text-[11px] text-ink-muted">
                      Mostrando os primeiros{" "}
                      {payload.origensPendentes?.itens.length} pendentes — ao
                      preencher, os próximos aparecem automaticamente.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 1) KPIs Hero — 100% financeiro real (sem misturar "Dinheiro na mesa") */}
          {isDono ? (
            <div className="space-y-3.5">
              {/* Linha 1: Faturamento − Comissões − Custos Fixos = Lucro Líquido */}
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                {/* Faturamento */}
                <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm transition hover:border-accent/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
                      <TrendingUp className="h-4 w-4" />
                    </span>
                    <DeltaBadge
                      atual={fatTotal}
                      anterior={payload.kpis.faturamento_anterior_centavos}
                    />
                  </div>
                  <div className="mt-4">
                    <p className="text-xs font-medium text-ink-muted">
                      Total faturado
                    </p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
                      {formatBRL(fatTotal)}
                    </p>
                  </div>
                  <div className="mt-3.5 space-y-1.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full bg-accent transition-all duration-500"
                        style={{ width: `${pctServ}%` }}
                      />
                      <div
                        className="h-full transition-all duration-500"
                        style={{
                          width: `${pctExtras}%`,
                          backgroundColor: "var(--trimu-success-ink)",
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap justify-between gap-1 text-[10px] tabular-nums text-ink-muted">
                      <span>Serviços: {formatBRL(fatServ)}</span>
                      <span>Extras: {formatBRL(fatExtras)}</span>
                    </div>
                  </div>
                </div>

                {/* Comissões */}
                <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm transition hover:border-accent/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-warning-border/70 bg-warning-bg text-warning-ink">
                      <Wallet className="h-4 w-4" />
                    </span>
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">
                      Média {pctComissao}%
                    </span>
                  </div>
                  <div className="mt-4">
                    <p className="text-xs font-medium text-ink-muted">
                      Comissões dos barbeiros
                    </p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-accent-ink">
                      {formatBRL(comTotal)}
                    </p>
                  </div>
                  <div className="mt-3.5 border-t border-border-subtle/70 pt-2.5 flex justify-between text-[11px] tabular-nums text-ink-muted">
                    <span>Atend. concluídos</span>
                    <span className="font-semibold text-ink">
                      {payload.kpis.qtd_concluidos}
                    </span>
                  </div>
                </div>

                {/* Custos fixos (proporcional ao período) */}
                <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm transition hover:border-accent/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-strong bg-surface-muted text-ink">
                      <Receipt className="h-4 w-4" />
                    </span>
                    <Link
                      href="/app/config/custos"
                      className="rounded-full border border-border-subtle bg-input px-2.5 py-0.5 text-[10px] font-semibold text-accent-ink transition hover:border-accent/50"
                    >
                      {temCustosFixos ? "Editar" : "+ Cadastrar"}
                    </Link>
                  </div>
                  <div className="mt-4">
                    <p className="text-xs font-medium text-ink-muted">
                      Custos fixos do período
                    </p>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
                      {temCustosFixos ? formatBRL(custosPeriodo) : "—"}
                    </p>
                  </div>
                  <div className="mt-3.5 border-t border-border-subtle/70 pt-2.5 text-[11px] text-ink-muted">
                    {temCustosFixos ? (
                      <span className="tabular-nums">
                        {formatBRL(custosFixosInfo!.total_mensal_centavos)}/mês ·{" "}
                        {custosFixosInfo!.fator_label}
                      </span>
                    ) : (
                      <Link
                        href="/app/config/custos"
                        className="text-accent-ink hover:underline"
                      >
                        Adicione aluguel, luz, internet...
                      </Link>
                    )}
                  </div>
                </div>

                {/* Lucro líquido real (STAR CARD) */}
                <div
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-calm transition ${
                    lucroNegativo
                      ? "border-danger-border bg-gradient-to-b from-danger-bg/75 to-surface"
                      : "border-success-border bg-gradient-to-b from-success-bg/75 to-surface"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                        lucroNegativo
                          ? "border-danger-border bg-danger-bg text-danger-ink"
                          : "border-success-border bg-success-bg text-success-ink"
                      }`}
                    >
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        lucroNegativo
                          ? "border-danger-border bg-danger-bg text-danger-ink"
                          : "border-success-border bg-success-bg text-success-ink"
                      }`}
                    >
                      Margem {margemLiquidaPct}%
                    </span>
                  </div>
                  <div className="mt-4">
                    <p
                      className={`text-xs font-semibold ${
                        lucroNegativo ? "text-danger-ink" : "text-success-ink"
                      }`}
                    >
                      {temCustosFixos
                        ? "Lucro líquido real"
                        : "Lucro da barbearia"}
                    </p>
                    <p
                      className={`mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${
                        lucroNegativo ? "text-danger-ink" : "text-success-ink"
                      }`}
                    >
                      {lucroNegativo ? "−" : ""}
                      {formatBRL(Math.abs(lucroLiquido))}
                    </p>
                  </div>
                  <div
                    className={`mt-3.5 border-t pt-2.5 text-[11px] text-ink-muted ${
                      lucroNegativo
                        ? "border-danger-border/45"
                        : "border-success-border/45"
                    }`}
                  >
                    {payload.taxas &&
                    (payload.taxas.taxa_cartao_centavos > 0 ||
                      payload.taxas.imposto_centavos > 0)
                      ? "Bruto − cartão − imposto − comissões − custos"
                      : temCustosFixos
                        ? "Faturado − comissões − custos fixos"
                        : (
                          <span>
                            Faturado − comissões{" "}
                            <Link
                              href="/app/config/custos"
                              className="font-medium text-accent-ink hover:underline"
                            >
                              (incluir custos / taxas)
                            </Link>
                          </span>
                        )}
                  </div>
                </div>
              </div>

              {/* B9: Breakdown detalhado do Lucro Líquido (Bruto − Taxa cartão − Imposto − Comissões − Custos = Lucro) */}
              {isDono &&
                payload.taxas &&
                (payload.taxas.taxa_cartao_centavos > 0 ||
                  payload.taxas.imposto_centavos > 0 ||
                  temCustosFixos ||
                  payload.taxas.imposto_percentual > 0 ||
                  payload.taxas.taxa_cartao_percentual > 0) && (
                  <div className="rounded-2xl border border-border-subtle bg-surface px-4 py-3.5 shadow-calm sm:px-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ink">
                        Demonstrativo do lucro líquido
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {payload.taxas.descontar_taxas_antes_comissao && (
                          <span className="rounded-full border border-info-border bg-info-bg px-2 py-0.5 text-[10px] font-semibold text-info-ink">
                            Taxas descontadas antes da comissão
                          </span>
                        )}
                        <Link
                          href="/app/config/custos"
                          className="text-[11px] font-semibold text-accent-ink hover:underline"
                        >
                          Ajustar taxas %
                        </Link>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs tabular-nums">
                      <span className="font-semibold text-ink">
                        Bruto {formatBRL(fatTotal)}
                      </span>
                      <span className="text-ink-muted">−</span>
                      <span className="text-ink-muted">
                        Taxa cartão ({payload.taxas.taxa_cartao_percentual}%){" "}
                        <strong className="text-ink">
                          {formatBRL(payload.taxas.taxa_cartao_centavos)}
                        </strong>
                      </span>
                      <span className="text-ink-muted">−</span>
                      <span className="text-ink-muted">
                        Imposto ({payload.taxas.imposto_percentual}%){" "}
                        <strong className="text-ink">
                          {formatBRL(payload.taxas.imposto_centavos)}
                        </strong>
                      </span>
                      <span className="text-ink-muted">−</span>
                      <span className="text-ink-muted">
                        Comissões{" "}
                        <strong className="text-ink">
                          {formatBRL(payload.taxas.comissao_efetiva_centavos)}
                        </strong>
                      </span>
                      <span className="text-ink-muted">−</span>
                      <span className="text-ink-muted">
                        Custos fixos{" "}
                        <strong className="text-ink">
                          {formatBRL(custosPeriodo)}
                        </strong>
                      </span>
                      <span className="text-ink-muted">=</span>
                      <span
                        className={`font-bold ${
                          lucroNegativo ? "text-danger-ink" : "text-success-ink"
                        }`}
                      >
                        {lucroNegativo ? "−" : ""}
                        {formatBRL(Math.abs(lucroLiquido))}
                      </span>
                    </div>
                  </div>
                )}

              {(payload.kpis.clube_receita_centavos ?? 0) > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-soft/45 px-4 py-2 text-xs text-ink">
                  <span>
                    Inclui mensalidades do <strong>Clube de assinatura</strong>{" "}
                    (visitas de R$ 0,00 não duplicam receita).
                  </span>
                  <strong className="tabular-nums text-accent-ink">
                    {formatBRL(payload.kpis.clube_receita_centavos ?? 0)}
                  </strong>
                </div>
              )}
              {(payload.kpis.minimo_complemento_centavos ?? 0) > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-border bg-warning-bg/45 px-4 py-2 text-xs text-warning-ink">
                  <span>
                    Complemento de <strong>mínimo garantido</strong> já descontado
                    no lucro (uma única vez).
                  </span>
                  <strong className="tabular-nums">
                    {formatBRL(payload.kpis.minimo_complemento_centavos ?? 0)}
                  </strong>
                </div>
              )}
              {(payload.kpis.gorjetas_total_centavos ?? 0) > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info-border bg-info-bg/45 px-4 py-2.5 text-xs text-info-ink">
                  <span>
                    <strong>Gorjetas no período (separadas):</strong> não somam no
                    faturamento, imposto, taxa de cartão nem comissão percentual.
                  </span>
                  <strong className="tabular-nums text-ink">
                    {formatBRL(payload.kpis.gorjetas_total_centavos ?? 0)}
                  </strong>
                </div>
              )}

              {/* Linha 2: Métricas operacionais neutras (sem Dinheiro na mesa) */}
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-calm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-info-border/70 bg-info-bg text-info-ink">
                        <Users className="h-4 w-4" />
                      </span>
                      <p className="text-xs font-semibold text-ink">
                        Valor médio por cliente
                      </p>
                      <DeltaBadge
                        atual={payload.kpis.qtd_concluidos}
                        anterior={payload.kpis.qtd_concluidos_anterior}
                      />
                    </div>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {payload.kpis.qtd_concluidos === 0
                        ? "Nenhum atendimento concluído"
                        : `Baseado em ${payload.kpis.qtd_concluidos} ${
                            payload.kpis.qtd_concluidos === 1
                              ? "atendimento concluído"
                              : "atendimentos concluídos"
                          }`}
                    </p>
                  </div>
                  <p className="shrink-0 text-xl font-bold tracking-tight tabular-nums text-ink sm:text-2xl">
                    {formatBRL(payload.kpis.ticket_medio_centavos)}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-calm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                          (payload.kpis.total_agendamentos_periodo ?? 0) > 0
                            ? "border-success-border/70 bg-success-bg text-success-ink"
                            : "border-border-subtle bg-surface-muted text-ink-muted"
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </span>
                      <p className="text-xs font-semibold text-ink">
                        Taxa de conclusão
                      </p>
                    </div>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {payload.kpis.qtd_concluidos ?? 0}{" "}
                      {(payload.kpis.qtd_concluidos ?? 0) === 1
                        ? "concluído"
                        : "concluídos"}{" "}
                      de {payload.kpis.total_agendamentos_periodo ?? 0}{" "}
                      {(payload.kpis.total_agendamentos_periodo ?? 0) === 1
                        ? "agendado"
                        : "agendados"}{" "}
                      no período
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-xl font-bold tracking-tight tabular-nums sm:text-2xl ${
                      (payload.kpis.total_agendamentos_periodo ?? 0) > 0
                        ? "text-success-ink"
                        : "text-ink-muted"
                    }`}
                  >
                    {(payload.kpis.total_agendamentos_periodo ?? 0) > 0
                      ? payload.kpis.taxa_conclusao_pct ?? 0
                      : 0}
                    %
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-3">
              <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
                    <TrendingUp className="h-4 w-4" />
                  </span>
                  <DeltaBadge
                    atual={fatTotal}
                    anterior={payload.kpis.faturamento_anterior_centavos}
                  />
                </div>
                <div className="mt-4">
                  <p className="text-xs font-medium text-ink-muted">
                    Total que você gerou
                  </p>
                  <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
                    {formatBRL(fatTotal)}
                  </p>
                </div>
                <div className="mt-3.5 border-t border-border-subtle/70 pt-2.5 flex justify-between text-[10px] tabular-nums text-ink-muted">
                  <span>Serviços: {formatBRL(fatServ)}</span>
                  <span>Extras: {formatBRL(fatExtras)}</span>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-success-border bg-gradient-to-b from-success-bg/70 to-surface p-5 shadow-calm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-success-border bg-success-bg text-success-ink">
                    <Wallet className="h-4 w-4" />
                  </span>
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">
                    Média {pctComissao}%
                  </span>
                </div>
                <div className="mt-4">
                  <p className="text-xs font-semibold text-success-ink">
                    Sua comissão
                  </p>
                  <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-success-ink">
                    {formatBRL(comTotal)}
                  </p>
                </div>
                <div className="mt-3.5 border-t border-success-border/45 pt-2.5 text-[11px] text-ink-muted">
                  {payload.kpis.qtd_concluidos}{" "}
                  {payload.kpis.qtd_concluidos === 1
                    ? "atendimento concluído"
                    : "atendimentos concluídos"}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-info-border/70 bg-info-bg text-info-ink">
                    <Users className="h-4 w-4" />
                  </span>
                  <DeltaBadge
                    atual={payload.kpis.qtd_concluidos}
                    anterior={payload.kpis.qtd_concluidos_anterior}
                  />
                </div>
                <div className="mt-4">
                  <p className="text-xs font-medium text-ink-muted">
                    Valor médio por cliente
                  </p>
                  <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
                    {formatBRL(payload.kpis.ticket_medio_centavos)}
                  </p>
                </div>
                <div className="mt-3.5 border-t border-border-subtle/70 pt-2.5 text-[11px] tabular-nums text-ink-muted">
                  Concluídos: {payload.kpis.qtd_concluidos} de{" "}
                  {payload.kpis.total_agendamentos_periodo}
                </div>
              </div>
            </div>
          )}

          {/* 2) Gráfico Principal Full-Width: Evolução Diária ou Visão Anual Estilizada */}
          <section
            className={`rounded-2xl border p-5 shadow-calm sm:p-6 space-y-4 ${
              isAnual
                ? "border-accent/35 bg-gradient-to-b from-accent-soft/20 via-surface to-surface"
                : "border-border-subtle bg-surface"
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold tracking-tight text-ink">
                    {isAnual
                      ? `Evolução mensal · ${labelAno}`
                      : "Evolução diária"}
                  </h2>
                  {isAnual && (
                    <span className="rounded-full border border-accent/35 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-ink">
                      Consolidado do ano
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {isAnual
                    ? "Faturamento mês a mês. O mês recorde aparece destacado em dourado intenso."
                    : "Dinheiro que realmente entrou em cada dia do período."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                {melhorDia && melhorDia.faturamento_centavos > 0 && (
                  <span className="rounded-full border border-accent/40 bg-accent-soft px-2.5 py-1 font-semibold tabular-nums text-accent-ink">
                    {isAnual ? "Mês recorde" : "Melhor dia"}:{" "}
                    {melhorDia.dataCompleta} (
                    {formatBRL(melhorDia.faturamento_centavos)})
                  </span>
                )}
              </div>
            </div>

            <div className="relative h-64 w-full">
              {maxFatSerie === 0 && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                  <div className="rounded-xl border border-dashed border-border-strong/70 bg-surface/90 px-4 py-2.5 text-center shadow-calm">
                    <p className="text-xs font-semibold text-ink">
                      Sem movimentação no período
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Assim que houver atendimentos concluídos, a evolução aparece aqui.
                    </p>
                  </div>
                </div>
              )}
              <ResponsiveContainer width="100%" height="100%">
                {isAnual ? (
                  <BarChart
                    data={serieChart}
                    margin={{ top: 14, right: 8, left: -10, bottom: 0 }}
                    barCategoryGap="24%"
                  >
                    <defs>
                      <linearGradient id="trimuBarBest" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f3d89b" stopOpacity={1} />
                        <stop offset="100%" stopColor="#b8893a" stopOpacity={0.92} />
                      </linearGradient>
                      <linearGradient id="trimuBarNormal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#d4af6a" stopOpacity={0.72} />
                        <stop offset="100%" stopColor="#8f6e33" stopOpacity={0.42} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--trimu-border)"
                      strokeDasharray="3 4"
                      strokeOpacity={0.55}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "var(--trimu-ink-muted)" }}
                      axisLine={false}
                      tickLine={false}
                      tickMargin={8}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "var(--trimu-ink-muted)" }}
                      tickFormatter={(v) =>
                        v >= 1000 ? `R$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `R$${v}`
                      }
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--trimu-accent-soft)", opacity: 0.35 }}
                      content={
                        <MonthlyRevenueTooltip totalAnualCentavos={fatTotal} />
                      }
                    />
                    <Bar
                      dataKey="faturamento"
                      radius={[8, 8, 3, 3]}
                      maxBarSize={42}
                      minPointSize={4}
                      animationDuration={280}
                    >
                      {serieChart.map((entry) => {
                        const isBest =
                          maxFatSerie > 0 &&
                          entry.faturamento_centavos === maxFatSerie;
                        const hasValue = entry.faturamento_centavos > 0;
                        return (
                          <Cell
                            key={entry.data}
                            fill={
                              isBest
                                ? "url(#trimuBarBest)"
                                : hasValue
                                  ? "url(#trimuBarNormal)"
                                  : "var(--trimu-surface-muted)"
                            }
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                ) : (
                  <AreaChart
                    data={serieChart}
                    margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="trimuFatGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#d4af6a" stopOpacity={0.34} />
                        <stop offset="100%" stopColor="#d4af6a" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--trimu-border)"
                      strokeDasharray="3 4"
                      strokeOpacity={0.65}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "var(--trimu-ink-muted)" }}
                      axisLine={false}
                      tickLine={false}
                      tickMargin={8}
                      minTickGap={16}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "var(--trimu-ink-muted)" }}
                      tickFormatter={(v) => `R$${v}`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<RevenueTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="faturamento"
                      stroke="#d4af6a"
                      strokeWidth={2.5}
                      fill="url(#trimuFatGrad)"
                      animationDuration={280}
                      activeDot={{
                        r: 5,
                        fill: "#d4af6a",
                        stroke: "var(--trimu-surface)",
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>

            {isAnual && (
              <div className="grid gap-3 border-t border-border-subtle/70 pt-4 sm:grid-cols-3">
                <div className="rounded-xl border border-border-subtle bg-canvas/55 px-4 py-3">
                  <p className="text-[11px] text-ink-muted">
                    Média mensal (ativos)
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                    {formatBRL(mediaMensalAtivos)}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-canvas/55 px-4 py-3">
                  <p className="text-[11px] text-ink-muted">
                    Meses com movimento
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                    {mesesComMovimento.length}{" "}
                    <span className="text-xs font-medium text-ink-muted">
                      de {serieChart.length}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-accent/30 bg-accent-soft/45 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-accent-ink">
                      Projeção 12 meses
                    </p>
                    <span className="rounded bg-surface/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-ink-muted">
                      Estimativa
                    </span>
                  </div>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-accent-ink">
                    {formatBRL(mediaMensalAtivos * 12)}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* 3) Duo do Faturamento Real: Origem dos clientes + Formas de pagamento */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Origens: Donut + Lista ranqueada */}
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-ink">
                    Origem dos clientes
                  </h2>
                  <p className="text-xs text-ink-muted">
                    De onde veio o dinheiro dos atendimentos concluídos.
                  </p>
                </div>
                {melhorOrigem && (
                  <span className="rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 text-[10px] font-semibold text-accent-ink">
                    Melhor: {melhorOrigem.label} ({melhorOrigem.pct}%)
                  </span>
                )}
              </div>

              {payload.kpis.qtd_concluidos === 0 || origensComValor.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-4 py-10 text-center">
                  <Sparkles className="h-5 w-5 text-ink-muted/70" />
                  <p className="mt-2 text-xs font-semibold text-ink">
                    Sem movimentação no período
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Assim que houver atendimentos concluídos, as origens aparecerão aqui.
                  </p>
                </div>
              ) : (
                <div className="grid items-center gap-6 sm:grid-cols-[190px_1fr]">
                  <div className="relative mx-auto h-[190px] w-[190px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Tooltip content={<DonutTooltip />} />
                        <Pie
                          data={origensComValor}
                          dataKey="value"
                          nameKey="label"
                          innerRadius={62}
                          outerRadius={86}
                          paddingAngle={origensComValor.length > 1 ? 3 : 0}
                          cornerRadius={5}
                          stroke="none"
                          animationDuration={280}
                        >
                          {origensComValor.map((entry, idx) => (
                            <Cell key={`${entry.label}-${idx}`} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        Total
                      </span>
                      <span className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                        {formatBRL(fatTotal)}
                      </span>
                      <span className="text-[10px] tabular-nums text-ink-muted">
                        {payload.kpis.qtd_concluidos}{" "}
                        {payload.kpis.qtd_concluidos === 1
                          ? "atendimento"
                          : "atendimentos"}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {origensAllSorted.map((o) => (
                      <div key={o.origem} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-2 font-medium text-ink">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: o.color }}
                            />
                            {o.label}
                          </span>
                          <span className="tabular-nums text-ink-muted">
                            <strong className="text-ink">
                              {formatBRL(o.valor_centavos)}
                            </strong>{" "}
                            · {o.pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${o.pct}%`,
                              backgroundColor: o.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Formas de pagamento */}
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-info-bg text-info-ink">
                  <CreditCard className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold tracking-tight text-ink">
                    Formas de pagamento
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Conferência rápida entre Pix, cartão e dinheiro.
                  </p>
                </div>
              </div>

              {payload.kpis.qtd_concluidos === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-4 py-10 text-center">
                  <CreditCard className="h-5 w-5 text-ink-muted/70" />
                  <p className="mt-2 text-xs font-semibold text-ink">
                    Sem movimentação no período
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Os recebimentos por Pix, cartão e dinheiro aparecerão aqui.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5 pt-1">
                  {(payload.porPagamento ?? []).map((fp, idx) => (
                    <div key={fp.forma} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{fp.label}</span>
                        <span className="tabular-nums text-ink-muted">
                          <strong className="text-ink">
                            {formatBRL(fp.valor_centavos)}
                          </strong>{" "}
                          · {fp.qtd} ({fp.pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${fp.pct}%`,
                            backgroundColor:
                              PAYMENT_COLORS[idx % PAYMENT_COLORS.length],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 4) Movimento por turno */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
                <Clock className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Movimento por turno
                </h2>
                <p className="text-[11px] text-ink-muted">
                  {isDono
                    ? "Onde concentram os horários mais disputados da loja."
                    : "Onde concentram seus horários mais disputados."}
                </p>
              </div>
            </div>

            {payload.kpis.qtd_concluidos === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-4 py-8 text-center">
                <Clock className="h-5 w-5 text-ink-muted/70" />
                <p className="mt-2 text-xs font-semibold text-ink">
                  Sem movimentação no período
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  A distribuição por manhã, tarde e noite será exibida após os atendimentos.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(payload.porTurno ?? []).map((t) => {
                  const isPeak =
                    t.valor_centavos > 0 && t.valor_centavos === maxTurnoVal;
                  return (
                    <div
                      key={t.turno}
                      className={`relative rounded-xl border p-4 text-center transition ${
                        isPeak
                          ? "border-accent/50 bg-accent-soft/60"
                          : "border-border-subtle bg-canvas/55"
                      }`}
                    >
                      {isPeak && (
                        <span className="mb-1 inline-block rounded-full bg-accent px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-on-accent">
                          Mais cheio
                        </span>
                      )}
                      <p className="text-xs font-semibold text-ink">{t.label}</p>
                      <p className="text-[10px] text-ink-muted">{t.faixa}</p>
                      <p className="mt-2.5 text-lg font-bold tabular-nums text-ink">
                        {formatBRL(t.valor_centavos)}
                      </p>
                      <p
                        className={`mt-1 text-[10px] font-semibold tabular-nums ${
                          isPeak ? "text-accent-ink" : "text-ink-muted"
                        }`}
                      >
                        {t.qtd} {t.qtd === 1 ? "atendimento" : "atendimentos"} ·{" "}
                        {t.pct}%
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 5) Retenção de Clientes */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold tracking-tight text-ink">
                  Retenção de clientes
                </h2>
                <p className="text-xs text-ink-muted">
                  Sumidos = sem atendimento concluído há mais de{" "}
                  <strong>{payload.diasClienteSumido} dias</strong>.
                </p>
              </div>
              {isDono && (
                <Link
                  href="/app/clientes?filtro=sumidos"
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-input px-3 py-1.5 text-xs font-semibold text-accent-ink transition hover:border-accent/50"
                >
                  Ver todos os clientes
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-info-border/70 bg-info-bg/70 p-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-info-ink">
                  <UserPlus className="h-3.5 w-3.5" />
                  Novos
                </span>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-info-ink">
                  {payload.retencao.novos}
                </p>
                <p className="mt-0.5 text-[10px] tabular-nums text-info-ink/80">
                  {pctNovos}% do período
                </p>
              </div>
              <div className="rounded-xl border border-success-border/70 bg-success-bg/70 p-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-ink">
                  <UserCheck className="h-3.5 w-3.5" />
                  Recorrentes
                </span>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-success-ink">
                  {payload.retencao.recorrentes}
                </p>
                <p className="mt-0.5 text-[10px] tabular-nums text-success-ink/80">
                  {totalClientesPeriodo > 0 ? 100 - pctNovos : 0}% do período
                </p>
              </div>
              <div className="rounded-xl border border-warning-border/70 bg-warning-bg/70 p-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning-ink">
                  <UserMinus className="h-3.5 w-3.5" />
                  Sumidos
                </span>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-warning-ink">
                  {payload.retencao.sumidos_total}
                </p>
                <p className="mt-0.5 text-[10px] text-warning-ink/80">
                  Para resgate
                </p>
              </div>
            </div>

            {payload.retencao.sumidos.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Lista rápida para resgate no WhatsApp
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {payload.retencao.sumidos.map((c) => {
                    const msg = buildRemarketingMsg({
                      clienteNome: c.nome,
                      nomeBarbearia,
                      diasSemVoltar: c.dias_sem_voltar,
                      bookingUrl,
                    });
                    const copied = copiedSumidoId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-2.5 transition hover:border-warning-border"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {c.nome}
                          </p>
                          <p className="truncate text-[11px] text-ink-muted">
                            <span className="font-semibold text-warning-ink tabular-nums">
                              {c.dias_sem_voltar} dias sem voltar
                            </span>{" "}
                            · {formatPhoneBR(c.telefone_whatsapp)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copiarMsgRemarketing(c.id, msg)}
                            title="Copiar mensagem com link"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                          >
                            {copied ? (
                              <Check className="h-3.5 w-3.5 text-success-ink" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <a
                            href={buildWhatsAppUrl(c.telefone_whatsapp, msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-success-border bg-success-bg px-2.5 text-[11px] font-semibold text-success-ink hover:opacity-90"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Chamar
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 6) Ranking da Equipe (somente dono) */}
          {isDono && payload.rankingBarbeiros && (
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
                    <Users className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-ink">
                      Desempenho da equipe
                    </h2>
                    <p className="text-[11px] text-ink-muted">
                      Ordenado por quem mais faturou. A barra mostra a comparação entre a equipe.
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 font-semibold">Barbeiro</th>
                      <th className="py-2.5 text-right font-semibold">Atend.</th>
                      <th className="py-2.5 text-right font-semibold">Faltas</th>
                      <th className="py-2.5 text-right font-semibold">Extras</th>
                      <th className="py-2.5 text-right font-semibold">Faturamento</th>
                      <th className="py-2.5 text-right font-semibold">Comissão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {payload.rankingBarbeiros.map((b, idx) => {
                      const pctRel = Math.round(
                        (b.faturamento_centavos / maxEquipeFat) * 100
                      );
                      return (
                        <tr
                          key={b.id}
                          className="transition hover:bg-surface-muted/30"
                        >
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-3">
                              <span className="w-4 text-center font-mono text-[11px] font-bold text-ink-muted">
                                {idx + 1}º
                              </span>
                              <span
                                className="barber-avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                                style={{ backgroundColor: b.cor_agenda }}
                              >
                                {getInitials(b.nome)}
                              </span>
                              <div className="min-w-[140px]">
                                <p className="font-semibold text-ink">{b.nome}</p>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                      width: `${pctRel}%`,
                                      backgroundColor: b.cor_agenda,
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 text-right font-medium tabular-nums text-ink">
                            {b.atendimentos}
                          </td>
                          <td className="py-3 text-right tabular-nums text-danger-ink">
                            {b.faltas}
                          </td>
                          <td className="py-3 text-right tabular-nums text-ink-muted">
                            {formatBRL(b.extras_centavos)}
                          </td>
                          <td className="py-3 text-right font-semibold tabular-nums text-ink">
                            {formatBRL(b.faturamento_centavos)}
                          </td>
                          <td className="py-3 text-right font-bold tabular-nums text-accent-ink">
                            {formatBRL(b.comissao_centavos)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 7) Dinheiro na mesa — seção separada e estritamente informativa (não afeta o lucro) */}
          <section className="rounded-2xl border border-dashed border-border-strong/70 bg-surface/70 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-ink">
                    Dinheiro na mesa
                  </h2>
                  <span className="rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                    {isDono
                      ? "Informativo · Não afeta o lucro"
                      : "Informativo · Não afeta sua comissão"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Apenas acompanhamento de oportunidades que não viraram atendimento.{" "}
                  {isDono
                    ? "Esses valores não são descontados do seu faturamento nem do lucro líquido."
                    : "Esses valores não são descontados da sua comissão nem do que você recebeu."}
                </p>
                {payload.perdasInicioLimitado && payload.perdasDataInicio && (
                  <p className="mt-1 text-[11px] font-medium text-accent-ink/90">
                    Horários vagos contabilizados a partir de{" "}
                    {payload.perdasDataInicio.split("-").reverse().join("/")} (início do uso do sistema).
                  </p>
                )}
              </div>
              <span className="shrink-0 text-lg font-bold tabular-nums text-ink">
                {formatBRL(perdaTotal)}
              </span>
            </div>

            <div className="flex h-2 w-full gap-1 overflow-hidden rounded-full bg-surface-muted">
              {shareFalta > 0 && (
                <div
                  className="h-full rounded-full bg-ink-muted/70 transition-all duration-500"
                  style={{ width: `${shareFalta}%` }}
                  title={`Faltas: ${formatBRL(perdasFalta)}`}
                />
              )}
              {shareCanc > 0 && (
                <div
                  className="h-full rounded-full bg-warning-ink/70 transition-all duration-500"
                  style={{ width: `${shareCanc}%` }}
                  title={`Cancelamentos: ${formatBRL(perdasCanc)}`}
                />
              )}
              {shareVazio > 0 && (
                <div
                  className="h-full rounded-full bg-accent/70 transition-all duration-500"
                  style={{ width: `${shareVazio}%` }}
                  title={`Horários vazios: ${formatBRL(perdasVazio)}`}
                />
              )}
            </div>

            <div className="grid gap-2.5 md:grid-cols-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted">
                    <UserX className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Faltas</p>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {payload.perdas.qtd_faltas}{" "}
                      {payload.perdas.qtd_faltas === 1
                        ? "cliente faltou"
                        : "clientes faltaram"}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold tabular-nums text-ink">
                    {formatBRL(perdasFalta)}
                  </p>
                  <p className="text-[10px] tabular-nums text-ink-muted">
                    {Math.round(shareFalta)}%
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-warning-ink">
                    <CalendarOff className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      Cancelados
                    </p>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {payload.perdas.qtd_cancelados}{" "}
                      {payload.perdas.qtd_cancelados === 1
                        ? "não reagendado"
                        : "não reagendados"}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold tabular-nums text-ink">
                    {formatBRL(perdasCanc)}
                  </p>
                  <p className="text-[10px] tabular-nums text-ink-muted">
                    {Math.round(shareCanc)}%
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-accent-ink">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      Horários vagos
                    </p>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {payload.perdas.slots_vazios}{" "}
                      {payload.perdas.slots_vazios === 1
                        ? "vaga estimada"
                        : "vagas estimadas"}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-snug text-ink-muted/80">
                      Janelas livres do expediente × ticket médio.
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold tabular-nums text-ink">
                    {formatBRL(perdasVazio)}
                  </p>
                  <p className="text-[10px] tabular-nums text-ink-muted">
                    {Math.round(shareVazio)}%
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 8) Comandas zeradas / com desconto (Prompt 3 — agrupadas por motivo e filtráveis por barbeiro) */}
          {(() => {
            const ajustadas = payload.comandasAjustadas;
            if (!ajustadas) return null;
            const itensFiltrados =
              filtroBarbAjuste === "todos"
                ? ajustadas.itens
                : ajustadas.itens.filter(
                    (i) => i.barbeiro_id === filtroBarbAjuste
                  );
            const porMotivoMap = new Map<
              string,
              { qtd: number; total_desconto_centavos: number }
            >();
            for (const item of itensFiltrados) {
              const cur = porMotivoMap.get(item.motivo_ajuste) ?? {
                qtd: 0,
                total_desconto_centavos: 0,
              };
              cur.qtd += 1;
              cur.total_desconto_centavos += item.desconto_centavos;
              porMotivoMap.set(item.motivo_ajuste, cur);
            }
            const totalDescFiltrado = itensFiltrados.reduce(
              (s, i) => s + i.desconto_centavos,
              0
            );
            const motivosOrdenados = Array.from(porMotivoMap.entries())
              .map(([motivo, stats]) => ({ motivo, ...stats }))
              .sort(
                (a, b) => b.total_desconto_centavos - a.total_desconto_centavos
              );

            return (
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-ink">
                      Comandas zeradas / com desconto
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Resumo dos descontos concedidos no período, agrupados por motivo.
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-bold tabular-nums text-ink">
                      {formatBRL(totalDescFiltrado)}
                    </p>
                    <p className="text-[11px] tabular-nums text-ink-muted">
                      {itensFiltrados.length}{" "}
                      {itensFiltrados.length === 1 ? "comanda" : "comandas"}
                    </p>
                  </div>
                </div>

                {isDono && ajustadas.barbeiros.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFiltroBarbAjuste("todos")}
                      className={`h-8 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        filtroBarbAjuste === "todos"
                          ? "border-accent/50 bg-accent-soft text-accent-ink"
                          : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                      }`}
                    >
                      Todos
                    </button>
                    {ajustadas.barbeiros.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setFiltroBarbAjuste(b.id)}
                        className={`h-8 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                          filtroBarbAjuste === b.id
                            ? "border-accent/50 bg-accent-soft text-accent-ink"
                            : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                        }`}
                      >
                        {b.nome}
                      </button>
                    ))}
                  </div>
                )}

                {itensFiltrados.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 py-6 text-center text-xs text-ink-muted">
                    Nenhuma comanda zerada ou com desconto neste período.
                  </p>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {motivosOrdenados.map((m) => (
                        <div
                          key={m.motivo}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">
                              {getMotivoAjusteLabel(m.motivo)}
                            </p>
                            <p className="text-[11px] tabular-nums text-ink-muted">
                              {m.qtd} {m.qtd === 1 ? "comanda" : "comandas"}
                            </p>
                          </div>
                          <span className="shrink-0 font-bold tabular-nums text-warning-ink">
                            -{formatBRL(m.total_desconto_centavos)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {itensFiltrados.map((item) => {
                        const localDay = new Intl.DateTimeFormat("en-CA", {
                          timeZone,
                          year: "numeric",
                          month: "2-digit",
                          day: "2-digit",
                        }).format(new Date(item.inicio));
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-canvas/45 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-ink">
                                  {item.cliente_nome}
                                </span>
                                <span className="rounded-full border border-warning-border bg-warning-bg px-2 py-[1px] text-[10px] font-semibold text-warning-ink">
                                  {getMotivoAjusteLabel(item.motivo_ajuste)}
                                </span>
                              </div>
                              <p className="text-[11px] text-ink-muted">
                                {formatDateShortPt(localDay, timeZone)} ·{" "}
                                {item.servico_nome} · {item.barbeiro_nome}
                              </p>
                              {item.obs_comanda && (
                                <p className="truncate text-[11px] italic text-ink-muted/90">
                                  “{item.obs_comanda}”
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-0.5">
                              <span className="text-[11px] tabular-nums text-ink-muted">
                                {formatBRL(item.valor_tabela_centavos)} →{" "}
                                <strong className="text-ink">
                                  {formatBRL(item.valor_pago_centavos)}
                                </strong>
                              </span>
                              <span className="font-bold tabular-nums text-warning-ink">
                                -{formatBRL(item.desconto_centavos)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            );
          })()}
        </div>
      ) : null}

      {/* Prompt 8: Central de avisos, Metas mensais e Evolução 10 métricas por barbeiro (somente dono) */}
      {isDono && <PainelGestaoSection initialMes={todayStr.slice(0, 7)} />}
    </div>
  );
}
