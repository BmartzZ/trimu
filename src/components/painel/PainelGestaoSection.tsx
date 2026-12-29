"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  ChevronLeft,
  ChevronRight,
  Crown,
  Loader2,
  MessageCircle,
  Package,
  Settings2,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import { centavosToInput, formatBRL, parseBRLToCentavos } from "@/lib/money";
import { getInitials } from "@/lib/dates";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { RitmoMetaResult, StatusRitmoMeta } from "@/lib/panel-metrics";

interface BarbeiroMetricas {
  faturamento_centavos: number;
  servicos_centavos: number;
  atendimentos_concluidos: number;
  ticket_medio_centavos: number;
  comissao_centavos: number;
  faltas: number;
  cancelamentos: number;
  produtos_qtd: number;
  produtos_centavos: number;
  clubes_qtd: number;
  retencao_pct: number;
  clientes_unicos: number;
  clientes_recorrentes: number;
  ocupacao_pct: number;
  minutos_ocupados: number;
  minutos_disponiveis: number;
}

interface EvolucaoItem {
  barbeiro: {
    id: string;
    nome: string;
    nome_completo: string;
    cor_agenda: string;
    foto_url: string | null;
    ativo: boolean;
  };
  atual: BarbeiroMetricas;
  anterior: BarbeiroMetricas;
  variacao: {
    faturamento_pct: number | null;
    atendimentos_pct: number | null;
    ticket_medio_pct: number | null;
    comissao_pct: number | null;
    faltas_pct: number | null;
    cancelamentos_pct: number | null;
    produtos_centavos_pct: number | null;
    produtos_qtd_pct: number | null;
    clubes_qtd_pct: number | null;
    retencao_pct: number | null;
    ocupacao_pct: number | null;
  };
}

interface MetaGrupo {
  meta_servicos_centavos: number;
  meta_produtos_centavos: number;
  meta_produtos_qtd: number;
  meta_clubes_qtd: number;
  servicos: RitmoMetaResult;
  produtos_valor: RitmoMetaResult;
  produtos_qtd: RitmoMetaResult;
  clubes: RitmoMetaResult;
}

interface MetaBarbeiro extends MetaGrupo {
  barbeiro_id: string;
  barbeiro_nome: string;
  cor_agenda: string;
  foto_url: string | null;
}

interface GestaoPayload {
  mesAno: string;
  prevMesAno: string;
  clubeAtivo: boolean;
  estoqueAtivo: boolean;
  metasMigrationPendente: boolean;
  evolucaoBarbeiros: EvolucaoItem[];
  metas: {
    geral: MetaGrupo;
    porBarbeiro: MetaBarbeiro[];
  };
  centralAvisos: {
    clubeVencendo: {
      id: string;
      cliente_nome: string;
      cliente_telefone: string | null;
      sem_contato: boolean;
      plano_nome: string;
      data_vencimento: string;
      dias_para_vencer: number;
      mensagem_whatsapp: string;
    }[];
    estoqueBaixo: {
      id: string;
      nome: string;
      tipo: string;
      estoque_atual: number;
      estoque_minimo: number;
    }[];
    barbeirosAtrasados: {
      barbeiro_id: string;
      barbeiro_nome: string;
      areas: string[];
      servicos_pct: number;
      esperado_pct: number;
    }[];
  };
}

const MESES_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

function formatMesLabel(mesAno: string): string {
  const [y, m] = mesAno.split("-").map(Number);
  return `${MESES_PT[(m - 1) % 12] ?? ""} ${y}`;
}

function stepMes(mesAno: string, delta: -1 | 1): string {
  const [y, m] = mesAno.split("-").map(Number);
  let nm = m + delta;
  let ny = y;
  if (nm < 1) {
    nm = 12;
    ny -= 1;
  } else if (nm > 12) {
    nm = 1;
    ny += 1;
  }
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

const RITMO_META_UI: Record<
  StatusRitmoMeta,
  { label: string; cls: string; bar: string }
> = {
  batida: {
    label: "Meta batida",
    cls: "border-success-border bg-success-bg text-success-ink",
    bar: "bg-success-ink",
  },
  no_ritmo: {
    label: "No ritmo",
    cls: "border-success-border bg-success-bg text-success-ink",
    bar: "bg-success-ink",
  },
  atencao: {
    label: "Atenção",
    cls: "border-warning-border bg-warning-bg text-warning-ink",
    bar: "bg-warning-ink",
  },
  atrasado: {
    label: "Atrasado",
    cls: "border-danger-border bg-danger-bg text-danger-ink",
    bar: "bg-danger-ink",
  },
  sem_meta: {
    label: "Sem meta",
    cls: "border-border-subtle bg-surface-muted text-ink-muted",
    bar: "bg-border-strong",
  },
};

function VariacaoChip({
  pct,
  invertGood = false,
}: {
  pct: number | null;
  invertGood?: boolean;
}) {
  if (pct === null) {
    return (
      <span className="inline-flex items-center rounded bg-info-bg px-1.5 py-0.5 text-[10px] font-semibold text-info-ink">
        Novo
      </span>
    );
  }
  if (pct === 0) {
    return (
      <span className="text-[10px] font-medium tabular-nums text-ink-muted">
        0%
      </span>
    );
  }
  const up = pct > 0;
  const good = invertGood ? !up : up;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
        good ? "text-success-ink" : "text-danger-ink"
      }`}
    >
      {up ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {up ? `+${pct}%` : `${pct}%`}
    </span>
  );
}

function AvatarBarbeiro({
  nome,
  cor,
  fotoUrl,
}: {
  nome: string;
  cor: string;
  fotoUrl: string | null;
}) {
  if (fotoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fotoUrl}
        alt={nome}
        className="h-9 w-9 shrink-0 rounded-xl border border-border-subtle object-cover"
      />
    );
  }
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
      style={{ backgroundColor: cor }}
    >
      {getInitials(nome)}
    </span>
  );
}

function ProgressRow({
  label,
  ritmo,
  formatVal,
}: {
  label: string;
  ritmo: RitmoMetaResult;
  formatVal: (v: number) => string;
}) {
  if (ritmo.status === "sem_meta") return null;
  const ui = RITMO_META_UI[ritmo.status];
  const width = Math.min(100, Math.max(0, ritmo.pctRealizado));
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink">{label}</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-ink-muted">
            <strong className="text-ink">{formatVal(ritmo.realizado)}</strong> /{" "}
            {formatVal(ritmo.meta)}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ui.cls}`}
          >
            {ui.label}
          </span>
        </div>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className={`h-full rounded-full transition-all duration-300 ${ui.bar}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className="text-[10px] text-ink-muted tabular-nums">
        {ritmo.pctRealizado}% atingido
        {ritmo.falta > 0 ? ` · faltam ${formatVal(ritmo.falta)}` : " · meta alcançada!"}
      </p>
    </div>
  );
}

export function PainelGestaoSection({ initialMes }: { initialMes: string }) {
  const [mesAno, setMesAno] = useState(initialMes);
  const [data, setData] = useState<GestaoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Modal configurar metas
  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [metaTargetId, setMetaTargetId] = useState<string>("geral");
  const [mServicos, setMServicos] = useState("");
  const [mProdutosValor, setMProdutosValor] = useState("");
  const [mProdutosQtd, setMProdutosQtd] = useState("");
  const [mClubesQtd, setMClubesQtd] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  useEscapeKey(metaModalOpen, () => setMetaModalOpen(false));

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/painel/gestao?mes=${encodeURIComponent(mesAno)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar gestão.");
        return json as GestaoPayload;
      })
      .then((json) => {
        setData(json);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar gestão.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [mesAno, refreshTick]);

  function openMetaModal(targetId: string) {
    if (!data) return;
    setMetaTargetId(targetId);
    setMetaError(null);
    const src =
      targetId === "geral"
        ? data.metas.geral
        : data.metas.porBarbeiro.find((b) => b.barbeiro_id === targetId);
    setMServicos(src && src.meta_servicos_centavos > 0 ? centavosToInput(src.meta_servicos_centavos) : "");
    setMProdutosValor(src && src.meta_produtos_centavos > 0 ? centavosToInput(src.meta_produtos_centavos) : "");
    setMProdutosQtd(src && src.meta_produtos_qtd > 0 ? String(src.meta_produtos_qtd) : "");
    setMClubesQtd(src && src.meta_clubes_qtd > 0 ? String(src.meta_clubes_qtd) : "");
    setMetaModalOpen(true);
  }

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    setMetaError(null);
    const servCent = mServicos.trim() ? parseBRLToCentavos(mServicos) : 0;
    const prodCent = mProdutosValor.trim() ? parseBRLToCentavos(mProdutosValor) : 0;
    if (Number.isNaN(servCent) || servCent < 0) {
      setMetaError("Informe uma meta de serviços válida.");
      return;
    }
    if (Number.isNaN(prodCent) || prodCent < 0) {
      setMetaError("Informe uma meta de produtos válida.");
      return;
    }
    setSavingMeta(true);
    try {
      const res = await fetch("/api/painel/metas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mes_ano: mesAno,
          barbeiro_id: metaTargetId === "geral" ? null : metaTargetId,
          meta_servicos_centavos: servCent,
          meta_produtos_centavos: prodCent,
          meta_produtos_qtd: Math.max(0, Math.trunc(Number(mProdutosQtd || 0))),
          meta_clubes_qtd: Math.max(0, Math.trunc(Number(mClubesQtd || 0))),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMetaError(json.error ?? "Não foi possível salvar a meta.");
        return;
      }
      setMetaModalOpen(false);
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } catch {
      setMetaError("Erro de conexão ao salvar meta.");
    } finally {
      setSavingMeta(false);
    }
  }

  const totalAvisos =
    (data?.centralAvisos.clubeVencendo.length ?? 0) +
    (data?.centralAvisos.estoqueBaixo.length ?? 0) +
    (data?.centralAvisos.barbeirosAtrasados.length ?? 0);

  const temMetaGeral = Boolean(
    data &&
      (data.metas.geral.meta_servicos_centavos > 0 ||
        data.metas.geral.meta_produtos_centavos > 0 ||
        data.metas.geral.meta_produtos_qtd > 0 ||
        (data.clubeAtivo && data.metas.geral.meta_clubes_qtd > 0))
  );

  return (
    <div className="space-y-5 pt-2">
      {/* Cabeçalho com seletor de mês */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <TrendingUp className="h-5 w-5 text-accent" />
            Gestão mensal e evolução da equipe
          </h2>
          <p className="text-xs text-ink-muted">
            Comparativo direto com o mês anterior, metas mensais e central de avisos acionáveis.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMesAno((m) => stepMes(m, -1));
              setLoading(true);
            }}
            aria-label="Mês anterior"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[100px] rounded-xl border border-border-subtle bg-surface px-3 py-2 text-center text-xs font-bold text-ink">
            {formatMesLabel(mesAno)}
          </span>
          <button
            type="button"
            onClick={() => {
              setMesAno((m) => stepMes(m, 1));
              setLoading(true);
            }}
            aria-label="Próximo mês"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs text-danger-ink">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-12 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando evolução da equipe e metas...
        </div>
      ) : data ? (
        <>
          {/* Central de Avisos acionável */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 space-y-3 shadow-calm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                <BellRing className="h-4 w-4 text-accent" />
                Central de avisos
                {totalAvisos > 0 && (
                  <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[10px] font-bold text-danger-ink border border-danger-border">
                    {totalAvisos}
                  </span>
                )}
              </h3>
            </div>

            {totalAvisos === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle px-4 py-4 text-center text-xs text-ink-muted">
                Tudo em dia! Nenhum alerta de Clube, estoque baixo ou meta atrasada no momento.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-3">
                {/* Clube perto de vencer */}
                {data.clubeAtivo && data.centralAvisos.clubeVencendo.length > 0 && (
                  <div className="rounded-xl border border-warning-border bg-warning-bg/35 p-3 space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-warning-ink">
                      <Crown className="h-3.5 w-3.5" />
                      Clube vencendo ({data.centralAvisos.clubeVencendo.length})
                    </p>
                    <div className="space-y-1.5">
                      {data.centralAvisos.clubeVencendo.slice(0, 4).map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">
                              {c.cliente_nome}
                            </p>
                            <p className="truncate text-ink-muted">
                              {c.dias_para_vencer < 0
                                ? `Venceu há ${Math.abs(c.dias_para_vencer)}d`
                                : c.dias_para_vencer === 0
                                  ? "Vence hoje"
                                  : `Vence em ${c.dias_para_vencer}d`}
                              {c.cliente_telefone
                                ? ` · ${formatPhoneBR(c.cliente_telefone)}`
                                : " · Sem contato"}
                            </p>
                          </div>
                          {c.cliente_telefone && !c.sem_contato && (
                            <a
                              href={buildWhatsAppUrl(
                                c.cliente_telefone,
                                c.mensagem_whatsapp
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-success-border bg-success-bg px-2 text-[10px] font-bold text-success-ink"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Zap
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Estoque baixo */}
                {data.estoqueAtivo && data.centralAvisos.estoqueBaixo.length > 0 && (
                  <div className="rounded-xl border border-danger-border bg-danger-bg/35 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-danger-ink">
                        <Package className="h-3.5 w-3.5" />
                        Estoque baixo ({data.centralAvisos.estoqueBaixo.length})
                      </p>
                      <Link
                        href="/app/estoque"
                        className="text-[10px] font-semibold text-accent-ink hover:underline"
                      >
                        Abrir
                      </Link>
                    </div>
                    <div className="space-y-1.5">
                      {data.centralAvisos.estoqueBaixo.slice(0, 4).map((e) => (
                        <div
                          key={e.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-2 text-[11px]"
                        >
                          <span className="truncate font-semibold text-ink">
                            {e.nome}
                          </span>
                          <span className="shrink-0 font-bold tabular-nums text-danger-ink">
                            {e.estoque_atual} / mín. {e.estoque_minimo}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Barbeiros atrasados na meta */}
                {data.centralAvisos.barbeirosAtrasados.length > 0 && (
                  <div className="rounded-xl border border-danger-border bg-danger-bg/35 p-3 space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-danger-ink">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Metas em atraso ({data.centralAvisos.barbeirosAtrasados.length})
                    </p>
                    <div className="space-y-1.5">
                      {data.centralAvisos.barbeirosAtrasados.map((b) => (
                        <div
                          key={b.barbeiro_id}
                          className="rounded-lg bg-surface px-2.5 py-2 text-[11px]"
                        >
                          <p className="font-semibold text-ink">
                            {b.barbeiro_nome}
                          </p>
                          <p className="text-ink-muted">
                            Atraso em: {b.areas.join(", ")} ({b.servicos_pct}% vs.{" "}
                            {b.esperado_pct}% esperado)
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Metas Mensais */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 space-y-4 shadow-calm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Target className="h-4 w-4 text-accent" />
                  Metas mensais ({formatMesLabel(mesAno)})
                </h3>
                <p className="text-[11px] text-ink-muted">
                  Acompanhe o ritmo de Serviços, Produtos e Clube — geral e por barbeiro.
                </p>
              </div>
              {!data.metasMigrationPendente && (
                <button
                  type="button"
                  onClick={() => openMetaModal("geral")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent-ink hover:opacity-90 cursor-pointer"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Configurar metas
                </button>
              )}
            </div>

            {data.metasMigrationPendente ? (
              <div className="rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs text-warning-ink">
                Execute a migration <strong>0021_prompt8_metas_e_capa.sql</strong> no SQL Editor do Supabase para ativar as metas mensais.
              </div>
            ) : (
              <div className="space-y-4">
                {temMetaGeral ? (
                  <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/55 p-3.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Meta geral da barbearia
                    </p>
                    <ProgressRow
                      label="Serviços"
                      ritmo={data.metas.geral.servicos}
                      formatVal={formatBRL}
                    />
                    <ProgressRow
                      label="Produtos (R$)"
                      ritmo={data.metas.geral.produtos_valor}
                      formatVal={formatBRL}
                    />
                    <ProgressRow
                      label="Produtos (qtd)"
                      ritmo={data.metas.geral.produtos_qtd}
                      formatVal={(v) => `${v} un`}
                    />
                    {data.clubeAtivo && (
                      <ProgressRow
                        label="Clubes vendidos"
                        ritmo={data.metas.geral.clubes}
                        formatVal={(v) => `${v} assinatura(s)`}
                      />
                    )}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-border-subtle px-4 py-5 text-center text-xs text-ink-muted">
                    Nenhuma meta definida para {formatMesLabel(mesAno)}. Clique em{" "}
                    <strong>Configurar metas</strong> para começar.
                  </p>
                )}

                {data.metas.porBarbeiro.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {data.metas.porBarbeiro.map((mb) => {
                      const temBarbMeta =
                        mb.meta_servicos_centavos > 0 ||
                        mb.meta_produtos_centavos > 0 ||
                        mb.meta_produtos_qtd > 0 ||
                        (data.clubeAtivo && mb.meta_clubes_qtd > 0);
                      return (
                        <div
                          key={mb.barbeiro_id}
                          className="rounded-xl border border-border-subtle bg-canvas/45 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <AvatarBarbeiro
                                nome={mb.barbeiro_nome}
                                cor={mb.cor_agenda}
                                fotoUrl={mb.foto_url}
                              />
                              <span className="truncate text-xs font-bold text-ink">
                                {mb.barbeiro_nome}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openMetaModal(mb.barbeiro_id)}
                              className="text-[11px] font-semibold text-accent-ink hover:underline cursor-pointer"
                            >
                              {temBarbMeta ? "Editar" : "Definir"}
                            </button>
                          </div>
                          {temBarbMeta ? (
                            <div className="space-y-2">
                              <ProgressRow
                                label="Serviços"
                                ritmo={mb.servicos}
                                formatVal={formatBRL}
                              />
                              <ProgressRow
                                label="Produtos (R$)"
                                ritmo={mb.produtos_valor}
                                formatVal={formatBRL}
                              />
                              <ProgressRow
                                label="Produtos (qtd)"
                                ritmo={mb.produtos_qtd}
                                formatVal={(v) => `${v} un`}
                              />
                              {data.clubeAtivo && (
                                <ProgressRow
                                  label="Clubes"
                                  ritmo={mb.clubes}
                                  formatVal={(v) => `${v}`}
                                />
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-ink-muted">
                              Sem meta individual definida.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Evolução por barbeiro — 10 métricas vs. mês anterior */}
          <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden shadow-calm">
            <div className="border-b border-border-subtle px-4 py-3.5 sm:px-5">
              <h3 className="text-sm font-bold text-ink">
                Evolução por barbeiro — {formatMesLabel(mesAno)} vs.{" "}
                {formatMesLabel(data.prevMesAno)}
              </h3>
              <p className="text-[11px] text-ink-muted">
                As 10 métricas comparadas ao mês anterior (incluindo ocupação real da agenda com feriados e aberturas especiais).
              </p>
            </div>

            {data.evolucaoBarbeiros.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-ink-muted">
                Nenhum barbeiro encontrado para o período.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {data.evolucaoBarbeiros.map((row) => (
                  <div key={row.barbeiro.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarBarbeiro
                        nome={row.barbeiro.nome}
                        cor={row.barbeiro.cor_agenda}
                        fotoUrl={row.barbeiro.foto_url}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">
                          {row.barbeiro.nome}
                          {!row.barbeiro.ativo && (
                            <span className="ml-2 rounded bg-surface-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase text-ink-muted">
                              Inativo
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          Ocupação:{" "}
                          <strong className="text-ink">
                            {row.atual.ocupacao_pct}%
                          </strong>{" "}
                          ({row.atual.minutos_ocupados} / {row.atual.minutos_disponiveis} min)
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">1. Faturamento</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {formatBRL(row.atual.faturamento_centavos)}
                        </p>
                        <VariacaoChip pct={row.variacao.faturamento_pct} />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">2. Atendimentos</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.atendimentos_concluidos}
                        </p>
                        <VariacaoChip pct={row.variacao.atendimentos_pct} />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">3. Valor médio</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {formatBRL(row.atual.ticket_medio_centavos)}
                        </p>
                        <VariacaoChip pct={row.variacao.ticket_medio_pct} />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">4. Comissão</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {formatBRL(row.atual.comissao_centavos)}
                        </p>
                        <VariacaoChip pct={row.variacao.comissao_pct} />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">5. Faltas</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.faltas}
                        </p>
                        <VariacaoChip pct={row.variacao.faltas_pct} invertGood />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">6. Cancelamentos</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.cancelamentos}
                        </p>
                        <VariacaoChip pct={row.variacao.cancelamentos_pct} invertGood />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">7. Produtos</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.produtos_qtd} · {formatBRL(row.atual.produtos_centavos)}
                        </p>
                        <VariacaoChip pct={row.variacao.produtos_centavos_pct} />
                      </div>
                      {data.clubeAtivo && (
                        <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                          <p className="text-[10px] font-semibold uppercase text-ink-muted">8. Clubes</p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                            {row.atual.clubes_qtd}
                          </p>
                          <VariacaoChip pct={row.variacao.clubes_qtd_pct} />
                        </div>
                      )}
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">
                          {data.clubeAtivo ? "9." : "8."} Retenção
                        </p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.retencao_pct}%
                        </p>
                        <VariacaoChip pct={row.variacao.retencao_pct} />
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-canvas/55 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-ink-muted">
                          {data.clubeAtivo ? "10." : "9."} Ocupação
                        </p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {row.atual.ocupacao_pct}%
                        </p>
                        <VariacaoChip pct={row.variacao.ocupacao_pct} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* Modal Configurar Metas */}
      {metaModalOpen && data && (
        <div
          onClick={() => setMetaModalOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Configurar metas mensais"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Metas de {formatMesLabel(mesAno)}
                </h3>
                <p className="text-xs text-ink-muted">
                  {metaTargetId === "geral"
                    ? "Meta geral da barbearia"
                    : `Meta individual · ${
                        data.metas.porBarbeiro.find((b) => b.barbeiro_id === metaTargetId)
                          ?.barbeiro_nome ?? "Barbeiro"
                      }`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMetaModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMeta} className="space-y-3">
              {metaError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {metaError}
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-ink">
                  Serviços (R$)
                </label>
                <input
                  inputMode="decimal"
                  value={mServicos}
                  onChange={(e) => setMServicos(e.target.value)}
                  placeholder="Ex.: 15000,00"
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">
                    Produtos (R$)
                  </label>
                  <input
                    inputMode="decimal"
                    value={mProdutosValor}
                    onChange={(e) => setMProdutosValor(e.target.value)}
                    placeholder="Ex.: 1500,00"
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">
                    Produtos (qtd)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={mProdutosQtd}
                    onChange={(e) => setMProdutosQtd(e.target.value)}
                    placeholder="Ex.: 30"
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              {data.clubeAtivo && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">
                    Clubes vendidos (qtd)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={mClubesQtd}
                    onChange={(e) => setMClubesQtd(e.target.value)}
                    placeholder="Ex.: 10"
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums"
                  />
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMetaModalOpen(false)}
                  className="h-10 flex-1 rounded-xl border border-border-subtle text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
                >
                  {savingMeta && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar meta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
