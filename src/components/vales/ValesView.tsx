"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Gift,
  History,
  Loader2,
  Plus,
  Search,
  X,
} from "lucide-react";
import { formatBRL, parseBRLToCentavos } from "@/lib/money";
import { FORMAS_PAGAMENTO_VALE, type FormaPagamentoVale } from "@/lib/vales-presente";
import { Select } from "@/components/ui/Select";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface ValeItem {
  id: string;
  codigo: string;
  destinatario_nome: string;
  comprador_nome: string | null;
  valor_inicial_centavos: number;
  saldo_atual_centavos: number;
  data_venda: string;
  data_validade: string;
  status: "ativo" | "esgotado" | "expirado" | "cancelado";
  forma_pagamento: string;
  observacoes: string | null;
}

interface ValeMov {
  id: string;
  tipo: "venda" | "uso" | "estorno" | "expiracao";
  valor_centavos: number;
  observacao: string | null;
  created_at: string;
}

const STATUS_BADGE: Record<ValeItem["status"], { label: string; cls: string }> = {
  ativo: { label: "Ativo", cls: "border-success-border bg-success-bg text-success-ink" },
  esgotado: { label: "Esgotado", cls: "border-border-subtle bg-surface-muted text-ink-muted" },
  expirado: { label: "Expirado", cls: "border-warning-border bg-warning-bg text-warning-ink" },
  cancelado: { label: "Cancelado", cls: "border-danger-border bg-danger-bg text-danger-ink" },
};

const MOV_LABEL: Record<ValeMov["tipo"], string> = {
  venda: "Venda paga",
  uso: "Uso em comanda",
  estorno: "Estorno",
  expiracao: "Expiração",
};

function fmtDateBr(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return d && m && y ? `${d}/${m}/${y}` : ymd;
}

export function ValesView() {
  const [vales, setVales] = useState<ValeItem[]>([]);
  const [resumo, setResumo] = useState({
    ativos_qtd: 0,
    saldo_aberto_centavos: 0,
    vendidos_total_centavos: 0,
    resgatados_total_centavos: 0,
  });
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFiltro, setStatusFiltro] = useState("todos");
  const [busca, setBusca] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Modal emitir
  const [emitirOpen, setEmitirOpen] = useState(false);
  const [destinatario, setDestinatario] = useState("");
  const [valorInput, setValorInput] = useState("");
  const [validadeDias, setValidadeDias] = useState("90");
  const [forma, setForma] = useState<FormaPagamentoVale>("pix");
  const [obs, setObs] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState<string | null>(null);

  // Consulta rápida
  const [consultaCodigo, setConsultaCodigo] = useState("");
  const [consultaRes, setConsultaRes] = useState<{
    codigo: string;
    destinatario_nome: string;
    saldo_atual_centavos: number;
    data_validade: string;
    status: string;
    pode_usar: boolean;
  } | null>(null);
  const [consultaErr, setConsultaErr] = useState<string | null>(null);
  const [consultando, setConsultando] = useState(false);

  // Modal detalhe/movimentações
  const [detalheVale, setDetalheVale] = useState<ValeItem | null>(null);
  const [movs, setMovs] = useState<ValeMov[]>([]);
  const [loadingMovs, setLoadingMovs] = useState(false);
  const [cancelMotivo, setCancelMotivo] = useState("");

  useEscapeKey(emitirOpen, () => setEmitirOpen(false));
  useEscapeKey(Boolean(detalheVale), () => setDetalheVale(null));

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({ status: statusFiltro, q: busca.trim() });
    fetch(`/api/vales?${qs.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "Erro ao carregar vales.");
        return json;
      })
      .then((json) => {
        setMigrationPendente(Boolean(json.migrationPendente));
        setVales((json.vales ?? []) as ValeItem[]);
        setResumo(
          json.resumo ?? {
            ativos_qtd: 0,
            saldo_aberto_centavos: 0,
            vendidos_total_centavos: 0,
            resgatados_total_centavos: 0,
          }
        );
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar vales.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [statusFiltro, busca, refreshTick]);

  async function handleEmitir(e: React.FormEvent) {
    e.preventDefault();
    setModalErr(null);
    const valCent = parseBRLToCentavos(valorInput);
    if (Number.isNaN(valCent) || valCent <= 0) {
      setModalErr("Informe um valor maior que R$ 0,00.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/vales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinatario_nome: destinatario.trim(),
          valor_centavos: valCent,
          validade_dias: Math.max(1, Number(validadeDias) || 90),
          forma_pagamento: forma,
          observacoes: obs.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalErr(json.error ?? "Não foi possível emitir o vale.");
        return;
      }
      setEmitirOpen(false);
      setDestinatario("");
      setValorInput("");
      setObs("");
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } catch {
      setModalErr("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConsultar(e: React.FormEvent) {
    e.preventDefault();
    if (!consultaCodigo.trim()) return;
    setConsultando(true);
    setConsultaErr(null);
    setConsultaRes(null);
    try {
      const res = await fetch(
        `/api/vales/consultar?codigo=${encodeURIComponent(consultaCodigo.trim())}`
      );
      const json = await res.json();
      if (!res.ok) {
        setConsultaErr(json.error ?? "Vale não encontrado.");
        return;
      }
      setConsultaRes(json.vale);
    } catch {
      setConsultaErr("Erro de conexão.");
    } finally {
      setConsultando(false);
    }
  }

  async function abrirDetalhe(v: ValeItem) {
    setDetalheVale(v);
    setCancelMotivo("");
    setLoadingMovs(true);
    try {
      const res = await fetch(`/api/vales/${v.id}`);
      const json = await res.json();
      if (res.ok) setMovs((json.movimentacoes ?? []) as ValeMov[]);
    } finally {
      setLoadingMovs(false);
    }
  }

  async function handleCancelarVale() {
    if (!detalheVale || cancelMotivo.trim().length < 2) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/vales/${detalheVale.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "cancelar", motivo: cancelMotivo.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível cancelar.");
        return;
      }
      setDetalheVale(null);
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } finally {
      setSaving(false);
    }
  }

  async function copiarCodigo(v: ValeItem) {
    try {
      await navigator.clipboard.writeText(v.codigo);
      setCopiedId(v.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignora
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink">
            <Gift className="h-6 w-6 text-accent" />
            Vales-presente pagos
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            A venda entra uma vez no faturamento na data da compra. No uso, abate o saldo sem duplicar receita e gera comissão normal ao barbeiro.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setModalErr(null);
            setEmitirOpen(true);
          }}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm hover:bg-accent-hover cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Emitir vale-presente
        </button>
      </header>

      {migrationPendente && (
        <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-xs text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Execute a migration{" "}
            <strong className="font-mono">0027_prompt12_historico_e_vales.sql</strong>{" "}
            no SQL Editor do Supabase para ativar vales-presente.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs text-danger-ink">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Vales ativos
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">{resumo.ativos_qtd}</p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Saldo em aberto
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-warning-ink">
            {formatBRL(resumo.saldo_aberto_centavos)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Total vendido
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-success-ink">
            {formatBRL(resumo.vendidos_total_centavos)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Já resgatado
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-ink">
            {formatBRL(resumo.resgatados_total_centavos)}
          </p>
        </div>
      </div>

      {/* Consulta rápida de código/saldo */}
      <form
        onSubmit={handleConsultar}
        className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-4 sm:flex-row sm:items-end"
      >
        <div className="flex-1 space-y-1">
          <label className="block text-xs font-semibold text-ink">
            Consultar código / validar saldo
          </label>
          <input
            value={consultaCodigo}
            onChange={(e) => setConsultaCodigo(e.target.value.toUpperCase())}
            placeholder="Ex.: VP-ABCD-2345"
            className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 font-mono text-sm uppercase tracking-wider focus:border-accent focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={consultando}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-accent/50 bg-accent-soft px-4 text-xs font-bold text-accent-ink hover:bg-accent hover:text-on-accent cursor-pointer"
        >
          {consultando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Validar vale
        </button>
      </form>

      {consultaErr && (
        <p className="rounded-xl border border-danger-border bg-danger-bg px-4 py-2.5 text-xs text-danger-ink">
          {consultaErr}
        </p>
      )}
      {consultaRes && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/45 bg-accent-soft/45 px-4 py-3 text-xs">
          <div>
            <p className="font-mono font-bold text-ink">{consultaRes.codigo}</p>
            <p className="text-ink-muted">
              Para: <strong className="text-ink">{consultaRes.destinatario_nome}</strong> ·
              Validade: {fmtDateBr(consultaRes.data_validade)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold tabular-nums text-ink">
              Saldo: {formatBRL(consultaRes.saldo_atual_centavos)}
            </p>
            <p className={consultaRes.pode_usar ? "font-semibold text-success-ink" : "font-semibold text-danger-ink"}>
              {consultaRes.pode_usar ? "Pronto para uso na comanda" : `Status: ${consultaRes.status}`}
            </p>
          </div>
        </div>
      )}

      {/* Filtros e lista */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {([
            ["todos", "Todos"],
            ["ativo", "Ativos"],
            ["esgotado", "Esgotados"],
            ["expirado", "Expirados"],
            ["cancelado", "Cancelados"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setStatusFiltro(key);
                setLoading(true);
              }}
              className={`h-8 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer ${
                statusFiltro === key
                  ? "border-accent/50 bg-accent-soft text-accent-ink"
                  : "border-border-subtle bg-input text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setLoading(true);
          }}
          placeholder="Buscar por código ou destinatário..."
          className="h-9 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs focus:border-accent focus:outline-none sm:w-64"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-12 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando vales-presente...
        </div>
      ) : vales.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-10 text-center text-sm text-ink-muted">
          Nenhum vale-presente encontrado.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {vales.map((v) => {
            const b = STATUS_BADGE[v.status];
            return (
              <div
                key={v.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {v.codigo}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${b.cls}`}>
                        {b.label}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-ink">
                      {v.destinatario_nome}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Vendido em {fmtDateBr(v.data_venda)} · Válido até {fmtDateBr(v.data_validade)}
                    </p>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="text-base font-bold text-ink">
                      {formatBRL(v.saldo_atual_centavos)}
                    </p>
                    <p className="text-[10px] text-ink-muted">
                      de {formatBRL(v.valor_inicial_centavos)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t border-border-subtle/70 pt-2.5">
                  <button
                    type="button"
                    onClick={() => void copiarCodigo(v)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink hover:border-accent/50 cursor-pointer"
                  >
                    {copiedId === v.id ? (
                      <Check className="h-3.5 w-3.5 text-success-ink" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedId === v.id ? "Copiado" : "Copiar código"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void abrirDetalhe(v)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <History className="h-3.5 w-3.5" />
                    Movimentações
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Emitir */}
      {emitirOpen && (
        <div
          onClick={() => setEmitirOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Emitir vale-presente</h2>
              <button
                type="button"
                onClick={() => setEmitirOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleEmitir} className="space-y-3">
              {modalErr && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {modalErr}
                </div>
              )}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-ink">Destinatário</label>
                <input
                  required
                  value={destinatario}
                  onChange={(e) => setDestinatario(e.target.value)}
                  placeholder="Nome de quem vai ganhar o vale"
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">Valor (R$)</label>
                  <input
                    required
                    inputMode="decimal"
                    value={valorInput}
                    onChange={(e) => setValorInput(e.target.value)}
                    placeholder="100,00"
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm font-bold tabular-nums focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">Validade (dias)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={730}
                    value={validadeDias}
                    onChange={(e) => setValidadeDias(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-ink">Forma de pagamento</label>
                <Select
                  value={forma}
                  onChange={(v) => setForma(v as FormaPagamentoVale)}
                  options={FORMAS_PAGAMENTO_VALE.map((f) => ({ value: f.value, label: f.label }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-ink">Observações (opc.)</label>
                <input
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  placeholder="Ex.: Presente de aniversário"
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
                />
              </div>
              <p className="rounded-xl border border-info-border bg-info-bg/50 px-3 py-2 text-[11px] text-info-ink">
                O valor entra hoje no caixa e no faturamento (sem comissão ainda). Quando o
                cliente usar o código, a receita não duplica e o barbeiro recebe comissão normal.
              </p>
              <button
                type="submit"
                disabled={saving}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Gerar código e salvar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalhes / Movimentações */}
      {detalheVale && (
        <div
          onClick={() => setDetalheVale(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-sm font-bold text-ink">{detalheVale.codigo}</p>
                <p className="text-xs text-ink-muted">{detalheVale.destinatario_nome}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetalheVale(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-ink">Histórico de movimentações</p>
              {loadingMovs ? (
                <p className="text-xs text-ink-muted">Carregando...</p>
              ) : movs.length === 0 ? (
                <p className="text-xs text-ink-muted">Nenhuma movimentação encontrada.</p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {movs.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink">{MOV_LABEL[m.tipo] ?? m.tipo}</p>
                        {m.observacao && <p className="text-[11px] text-ink-muted">{m.observacao}</p>}
                      </div>
                      <span className="font-bold tabular-nums text-ink">
                        {formatBRL(m.valor_centavos)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {detalheVale.status !== "cancelado" &&
              detalheVale.saldo_atual_centavos === detalheVale.valor_inicial_centavos && (
                <div className="space-y-2 border-t border-border-subtle pt-3">
                  <input
                    value={cancelMotivo}
                    onChange={(e) => setCancelMotivo(e.target.value)}
                    placeholder="Motivo para cancelar este vale..."
                    className="h-9 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs focus:border-danger-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={saving || cancelMotivo.trim().length < 2}
                    onClick={() => void handleCancelarVale()}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-danger-border bg-danger-bg text-xs font-bold text-danger-ink disabled:opacity-45 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Cancelar vale não utilizado
                  </button>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
