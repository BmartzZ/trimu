"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  ClipboardCheck,
  Coffee,
  History,
  Loader2,
  Package,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { formatBRL } from "@/lib/money";
import { Switch } from "@/components/ui/Switch";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { MovimentacaoEstoque, Servico } from "@/types/database";

interface EstoqueResumo {
  total_itens: number;
  controlados: number;
  estoque_baixo: number;
  valor_custo_centavos: number;
}

type FiltroEstoque = "todos" | "baixo" | "produto" | "bebida" | "sem_controle";

const MOV_LABEL: Record<MovimentacaoEstoque["tipo"], string> = {
  entrada: "Entrada",
  venda: "Venda (baixa)",
  estorno: "Estorno",
  ajuste_contagem: "Contagem / ajuste",
  reserva: "Reserva",
  liberacao_reserva: "Liberação reserva",
};

export function EstoqueView() {
  const [estoqueAtivo, setEstoqueAtivo] = useState(false);
  const [itens, setItens] = useState<Servico[]>([]);
  const [resumo, setResumo] = useState<EstoqueResumo>({
    total_itens: 0,
    controlados: 0,
    estoque_baixo: 0,
    valor_custo_centavos: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroEstoque>("todos");
  const [togglingModulo, setTogglingModulo] = useState(false);

  // Modal movimentação / ajuste
  const [movModal, setMovModal] = useState<{
    item: Servico;
    tipo: "entrada" | "ajuste_contagem";
  } | null>(null);
  const [movQtd, setMovQtd] = useState("1");
  const [movObs, setMovObs] = useState("");
  const [movSaving, setMovSaving] = useState(false);
  const [movError, setMovError] = useState<string | null>(null);

  // Modal mínimo / ativar controle por item
  const [cfgModal, setCfgModal] = useState<Servico | null>(null);
  const [cfgControlar, setCfgControlar] = useState(true);
  const [cfgMinimo, setCfgMinimo] = useState("2");
  const [cfgSaving, setCfgSaving] = useState(false);

  // Histórico
  const [showHistorico, setShowHistorico] = useState(false);
  const [historico, setHistorico] = useState<MovimentacaoEstoque[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);

  useEscapeKey(Boolean(movModal), () => setMovModal(null));
  useEscapeKey(Boolean(cfgModal), () => setCfgModal(null));
  useEscapeKey(showHistorico, () => setShowHistorico(false));

  async function loadEstoque() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/estoque", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao carregar estoque.");
        return;
      }
      setEstoqueAtivo(Boolean(json.estoqueAtivo));
      setItens((json.itens ?? []) as Servico[]);
      setResumo(json.resumo as EstoqueResumo);
    } catch {
      setError("Erro de conexão ao carregar estoque.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/estoque", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error ?? "Erro ao carregar estoque.");
          return;
        }
        setEstoqueAtivo(Boolean(json.estoqueAtivo));
        setItens((json.itens ?? []) as Servico[]);
        setResumo(json.resumo as EstoqueResumo);
        setError(null);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setError("Erro de conexão ao carregar estoque.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  async function handleToggleModulo(nextVal: boolean) {
    setTogglingModulo(true);
    setError(null);
    try {
      const res = await fetch("/api/estoque", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo: "toggle_modulo", estoque_ativo: nextVal }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível alterar a opção.");
        return;
      }
      setEstoqueAtivo(nextVal);
    } catch {
      setError("Erro de conexão ao atualizar módulo de estoque.");
    } finally {
      setTogglingModulo(false);
    }
  }

  function openMov(item: Servico, tipo: "entrada" | "ajuste_contagem") {
    setMovError(null);
    setMovQtd(tipo === "entrada" ? "5" : String(Math.max(0, item.estoque_atual ?? 0)));
    setMovObs("");
    setMovModal({ item, tipo });
  }

  async function handleSaveMov(e: React.FormEvent) {
    e.preventDefault();
    if (!movModal) return;
    setMovSaving(true);
    setMovError(null);
    try {
      const qtdNum = Math.trunc(Number(movQtd));
      const res = await fetch("/api/estoque", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: movModal.item.id,
          tipo: movModal.tipo,
          quantidade: qtdNum,
          observacao: movObs.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMovError(json.error ?? "Não foi possível registrar.");
        return;
      }
      setMovModal(null);
      await loadEstoque();
      if (showHistorico) void loadHistorico();
    } catch {
      setMovError("Erro de conexão ao salvar movimentação.");
    } finally {
      setMovSaving(false);
    }
  }

  function openCfg(item: Servico) {
    setCfgControlar(Boolean(item.controlar_estoque));
    setCfgMinimo(String(item.estoque_minimo ?? 0));
    setCfgModal(item);
  }

  async function handleSaveCfg(e: React.FormEvent) {
    e.preventDefault();
    if (!cfgModal) return;
    setCfgSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/estoque", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modo: "config_item",
          item_id: cfgModal.id,
          controlar_estoque: cfgControlar,
          estoque_minimo: Math.max(0, Math.trunc(Number(cfgMinimo || 0))),
          expected_updated_at: cfgModal.updated_at,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar configuração do item.");
        return;
      }
      setCfgModal(null);
      await loadEstoque();
    } catch {
      setError("Erro de conexão ao salvar.");
    } finally {
      setCfgSaving(false);
    }
  }

  async function loadHistorico() {
    setLoadingHist(true);
    try {
      const res = await fetch("/api/estoque/movimentacoes", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setHistorico((json.movimentacoes ?? []) as MovimentacaoEstoque[]);
      }
    } finally {
      setLoadingHist(false);
    }
  }

  const filtrados = useMemo(() => {
    return itens.filter((i) => {
      if (!i.ativo) return false;
      if (filtro === "baixo") {
        return (
          Boolean(i.controlar_estoque) &&
          (i.estoque_atual ?? 0) <= (i.estoque_minimo ?? 0)
        );
      }
      if (filtro === "produto") return i.tipo === "produto";
      if (filtro === "bebida") return i.tipo === "bebida";
      if (filtro === "sem_controle") return !i.controlar_estoque;
      return true;
    });
  }, [itens, filtro]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink flex items-center gap-2.5">
            <Package className="h-6 w-6 text-accent" />
            Estoque
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Entrada de mercadoria, contagem física e alertas de estoque mínimo (opcional).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowHistorico(true);
              void loadHistorico();
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            <History className="h-4 w-4 text-accent" />
            Movimentações
          </button>
          <Link
            href="/app/config/servicos"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted"
          >
            <Scissors className="h-4 w-4 text-accent" />
            Catálogo
          </Link>
        </div>
      </header>

      {/* Switch geral do módulo */}
      <section className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-bold text-ink">
              Baixa automática de estoque nas comandas
            </p>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                estoqueAtivo
                  ? "border-success-border bg-success-bg text-success-ink"
                  : "border-border-subtle bg-surface-muted text-ink-muted"
              }`}
            >
              {estoqueAtivo ? "Ativo" : "Desligado"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Quando ativo, fechar uma comanda desconta automaticamente os itens marcados com controle de estoque. Se a comanda for reaberta, a unidade volta sozinha (estorno).
          </p>
        </div>
        <div className="shrink-0">
          <Switch
            checked={estoqueAtivo}
            disabled={togglingModulo || loading}
            onChange={(checked) => void handleToggleModulo(checked)}
            label="Ativar controle de estoque"
          />
        </div>
      </section>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadEstoque()}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-danger-border bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Itens ativos
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
            {loading ? "—" : resumo.total_itens}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Controlados
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
            {loading ? "—" : resumo.controlados}
          </p>
        </div>
        <div
          className={`rounded-2xl border p-4 ${
            resumo.estoque_baixo > 0
              ? "border-danger-border bg-danger-bg/50"
              : "border-border-subtle bg-surface"
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Estoque baixo
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              resumo.estoque_baixo > 0 ? "text-danger-ink" : "text-ink"
            }`}
          >
            {loading ? "—" : resumo.estoque_baixo}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Valor a custo
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
            {loading ? "—" : formatBRL(resumo.valor_custo_centavos)}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { key: "todos", label: "Todos" },
            {
              key: "baixo",
              label:
                resumo.estoque_baixo > 0
                  ? `Estoque baixo (${resumo.estoque_baixo})`
                  : "Estoque baixo",
            },
            { key: "produto", label: "Produtos" },
            { key: "bebida", label: "Bebidas" },
            { key: "sem_controle", label: "Sem controle" },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFiltro(f.key)}
            className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
              filtro === f.key
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Lista de itens */}
      <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Carregando estoque...
          </div>
        ) : filtrados.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <p className="text-sm font-semibold text-ink">
              Nenhum item encontrado para este filtro
            </p>
            <p className="text-xs text-ink-muted">
              Cadastre produtos e bebidas em{" "}
              <Link href="/app/config/servicos" className="font-semibold text-accent-ink underline">
                Serviços
              </Link>{" "}
              para controlar o estoque aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filtrados.map((item) => {
              const saldo = item.estoque_atual ?? 0;
              const min = item.estoque_minimo ?? 0;
              const controlado = Boolean(item.controlar_estoque);
              const baixo = controlado && saldo <= min;
              const semEstoque = controlado && saldo <= 0;
              const custoCent = Math.round(Number(item.preco_custo ?? 0) * 100);

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-canvas text-ink-muted">
                        {item.tipo === "bebida" ? (
                          <Coffee className="h-3.5 w-3.5 text-info-ink" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-accent" />
                        )}
                      </span>
                      <p className="font-semibold text-ink">{item.nome}</p>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                        {item.tipo === "bebida" ? "Bebida" : "Produto"}
                      </span>
                      {item.tipo === "produto" && custoCent === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-ink">
                          <AlertTriangle className="h-3 w-3" />
                          Sem custo
                        </span>
                      )}
                      {semEstoque ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-danger-border bg-danger-bg px-2 py-0.5 text-[10px] font-bold text-danger-ink">
                          <AlertTriangle className="h-3 w-3" />
                          {saldo < 0 ? "Saldo negativo" : "Sem estoque"}
                        </span>
                      ) : baixo ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-ink">
                          <AlertTriangle className="h-3 w-3" />
                          Estoque baixo
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs tabular-nums text-ink-muted">
                      Venda: <strong className="text-ink">{formatBRL(item.preco_centavos)}</strong>
                      {" · "}Custo: <strong className="text-ink">{formatBRL(custoCent)}</strong>
                      {controlado ? (
                        <>
                          {" · "}Mínimo: <strong className="text-ink">{min}</strong>
                        </>
                      ) : (
                        " · Controle individual desligado"
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <div className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-center min-w-[68px]">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                        Atual
                      </p>
                      <p
                        className={`text-base font-bold tabular-nums leading-tight ${
                          semEstoque
                            ? "text-danger-ink"
                            : baixo
                              ? "text-warning-ink"
                              : "text-ink"
                        }`}
                      >
                        {controlado ? saldo : "—"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openMov(item, "entrada")}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      Entrada
                    </button>
                    <button
                      type="button"
                      onClick={() => openMov(item, "ajuste_contagem")}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-input px-3 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Contagem
                    </button>
                    <button
                      type="button"
                      onClick={() => openCfg(item)}
                      title="Configurar estoque mínimo"
                      aria-label="Configurar estoque mínimo"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-input text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Entrada / Contagem */}
      {movModal && (
        <div
          onClick={() => setMovModal(null)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Movimentar estoque"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">
                  {movModal.tipo === "entrada"
                    ? "Entrada de mercadoria"
                    : "Ajuste / contagem física"}
                </h3>
                <p className="text-xs text-ink-muted">
                  {movModal.item.nome} · Saldo atual: <strong>{movModal.item.estoque_atual ?? 0}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovModal(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMov} className="space-y-4">
              {movError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {movError}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  {movModal.tipo === "entrada"
                    ? "Quantidade que chegou (+)"
                    : "Novo saldo contado na prateleira"}
                </label>
                <input
                  required
                  type="number"
                  min={movModal.tipo === "entrada" ? 1 : 0}
                  value={movQtd}
                  onChange={(e) => setMovQtd(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm font-bold tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  Observação <span className="font-normal text-ink-muted">(opcional)</span>
                </label>
                <input
                  value={movObs}
                  onChange={(e) => setMovObs(e.target.value)}
                  placeholder="Ex.: NF 123, reposição fornecedor..."
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMovModal(null)}
                  className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={movSaving}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
                >
                  {movSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Configuração mínima */}
      {cfgModal && (
        <div
          onClick={() => setCfgModal(null)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Configurar item no estoque"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">{cfgModal.nome}</h3>
              <button
                type="button"
                onClick={() => setCfgModal(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCfg} className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-3">
                <span className="text-sm text-ink">Controlar estoque deste item</span>
                <Switch
                  checked={cfgControlar}
                  onChange={setCfgControlar}
                  label="Controlar estoque"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  Estoque mínimo (alerta)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cfgMinimo}
                  onChange={(e) => setCfgMinimo(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCfgModal(null)}
                  className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={cfgSaving}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
                >
                  {cfgSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer / Modal de Histórico */}
      {showHistorico && (
        <div
          onClick={() => setShowHistorico(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Histórico de movimentações"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h3 className="text-base font-bold text-ink">
                Últimas movimentações de estoque
              </h3>
              <button
                type="button"
                onClick={() => setShowHistorico(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {loadingHist ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  Carregando histórico...
                </div>
              ) : historico.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink-muted">
                  Nenhuma movimentação registrada ainda.
                </p>
              ) : (
                <div className="divide-y divide-border-subtle">
                  {historico.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.quantidade > 0 ? (
                            <ArrowUpCircle className="h-3.5 w-3.5 text-success-ink shrink-0" />
                          ) : (
                            <ArrowDownCircle className="h-3.5 w-3.5 text-danger-ink shrink-0" />
                          )}
                          <span className="font-semibold text-ink">{m.item_nome}</span>
                          <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                            {MOV_LABEL[m.tipo] ?? m.tipo}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          {m.observacao ?? "—"} · {m.usuario_nome ?? "Sistema"} ·{" "}
                          {new Date(m.created_at).toLocaleString("pt-BR")}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p
                          className={`font-bold ${
                            m.quantidade > 0 ? "text-success-ink" : "text-danger-ink"
                          }`}
                        >
                          {m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}
                        </p>
                        <p className="text-[10px] text-ink-muted">
                          {m.estoque_antes} → {m.estoque_depois}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
