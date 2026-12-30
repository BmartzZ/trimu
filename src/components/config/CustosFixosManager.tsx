"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatBRL, parseBRLToCentavos } from "@/lib/money";
import {
  CATEGORIAS_CUSTO_FIXO,
  getCategoriaCustoLabel,
  SUGESTOES_CUSTO_FIXO,
} from "@/lib/constants";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ModalConfirmarExclusao } from "@/components/ui/ModalConfirmarExclusao";
import { TaxasImpostosCard } from "@/components/config/TaxasImpostosCard";
import type { CategoriaCustoFixo, CustoFixo } from "@/types/database";

export function CustosFixosManager() {
  const [custos, setCustos] = useState<CustoFixo[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const custoParaExcluir = confirmDeleteId
    ? custos.find((c) => c.id === confirmDeleteId) ?? null
    : null;

  // Formulário (novo ou edição)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState<CategoriaCustoFixo>("aluguel");
  const [valor, setValor] = useState("");
  const [observacao, setObservacao] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config/custos", { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar custos.");
        return json;
      })
      .then((json) => {
        setCustos((json.custos ?? []) as CustoFixo[]);
        setMigrationPendente(Boolean(json.migrationPendente));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [refreshTick]);

  const totalMensalCentavos = custos
    .filter((c) => c.ativo)
    .reduce((s, c) => s + c.valor_mensal_centavos, 0);
  const equivalenteSemanalCentavos = Math.round((totalMensalCentavos * 7) / 30);
  const equivalenteDiarioCentavos = Math.round(totalMensalCentavos / 30);

  function limparFormulario() {
    setEditingId(null);
    setNome("");
    setCategoria("aluguel");
    setValor("");
    setObservacao("");
    setError(null);
  }

  function preencherSugestao(sugNome: string, sugCat: CategoriaCustoFixo) {
    setEditingId(null);
    setNome(sugNome);
    setCategoria(sugCat);
    setObservacao("");
    setError(null);
    const input = document.getElementById("custo-valor");
    if (input) input.focus();
  }

  function iniciarEdicao(c: CustoFixo) {
    setEditingId(c.id);
    setNome(c.nome);
    setCategoria(c.categoria);
    setValor((c.valor_mensal_centavos / 100).toFixed(2).replace(".", ","));
    setObservacao(c.observacao ?? "");
    setError(null);
    const input = document.getElementById("custo-nome");
    if (input) input.focus();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const centavos = parseBRLToCentavos(valor);
    if (Number.isNaN(centavos) || centavos <= 0) {
      setError("Informe um valor mensal válido maior que zero.");
      return;
    }

    setSaving(true);
    try {
      const url = editingId
        ? `/api/config/custos/${editingId}`
        : "/api/config/custos";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: nome.trim(),
          categoria,
          valor_mensal_centavos: centavos,
          observacao: observacao.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar.");
        return;
      }
      limparFormulario();
      setRefreshTick((t) => t + 1);
    } catch {
      setError("Erro ao salvar custo fixo.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAtivo(c: CustoFixo) {
    setBusyId(c.id);
    setError(null);
    try {
      const res = await fetch(`/api/config/custos/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: !c.ativo }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível atualizar.");
        return;
      }
      setRefreshTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function excluirCusto(c: CustoFixo) {
    setBusyId(c.id);
    setError(null);
    try {
      const res = await fetch(`/api/config/custos/${c.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json.error ?? "Não foi possível excluir.");
        return;
      }
      if (editingId === c.id) limparFormulario();
      setConfirmDeleteId(null);
      setRefreshTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  const nomesExistentes = new Set(custos.map((c) => c.nome.toLowerCase()));
  const sugestoesDisponiveis = SUGESTOES_CUSTO_FIXO.filter(
    (s) => !nomesExistentes.has(s.nome.toLowerCase())
  );

  return (
    <div className="space-y-5">
      {migrationPendente && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-warning-border bg-warning-bg px-4 py-3 text-xs text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Falta executar a migration{" "}
            <strong className="font-mono">0009_custos_fixos.sql</strong> no SQL
            Editor do Supabase para ativar o cadastro de custos fixos.
          </p>
        </div>
      )}

      {/* Resumo visual (F6: nunca pisca R$ 0,00 enquanto carrega) */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-accent/35 bg-accent-soft/55 p-4 shadow-calm">
          <p className="text-xs font-medium text-accent-ink">
            Total mensal (ativos)
          </p>
          {loading ? (
            <div className="mt-2 h-7 w-28 animate-pulse rounded-lg bg-accent/20" />
          ) : (
            <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-accent-ink">
              {formatBRL(totalMensalCentavos)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-ink-muted">
            {loading
              ? "Carregando..."
              : "Descontado inteiro no filtro \"Este mês\""}
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
          <p className="text-xs font-medium text-ink-muted">
            Fatia semanal (7 dias)
          </p>
          {loading ? (
            <div className="mt-2 h-7 w-24 animate-pulse rounded-lg bg-surface-muted" />
          ) : (
            <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
              {formatBRL(equivalenteSemanalCentavos)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-ink-muted">
            {loading ? "Carregando..." : "Descontado automaticamente na semana"}
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm">
          <p className="text-xs font-medium text-ink-muted">
            Custo por dia (÷ 30)
          </p>
          {loading ? (
            <div className="mt-2 h-7 w-20 animate-pulse rounded-lg bg-surface-muted" />
          ) : (
            <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink">
              {formatBRL(equivalenteDiarioCentavos)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-ink-muted">
            {loading ? "Carregando..." : "Usado em períodos personalizados"}
          </p>
        </div>
      </div>

      {/* Formulário rápido */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              {editingId ? "Editar custo fixo" : "Adicionar custo fixo mensal"}
            </h2>
            <p className="text-xs text-ink-muted">
              Apenas você (dono) vê esses valores. O Trimmu usa essa lista para
              calcular o <strong>Lucro líquido real</strong> no Painel de Controle.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={limparFormulario}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle px-2.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Cancelar edição
            </button>
          )}
        </div>

        {!editingId && sugestoesDisponiveis.length > 0 && (
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Sparkles className="h-3 w-3 text-accent" />
              Atalhos comuns de barbearia:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {sugestoesDisponiveis.map((s) => (
                <button
                  key={s.nome}
                  type="button"
                  onClick={() => preencherSugestao(s.nome, s.categoria)}
                  className="h-8 rounded-lg border border-border-subtle bg-canvas/70 px-2.5 text-xs font-medium text-ink-muted transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-ink cursor-pointer"
                >
                  + {s.nome}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_150px]">
          <div className="space-y-1.5">
            <label htmlFor="custo-nome" className="block text-xs font-medium text-ink">
              Nome do custo
            </label>
            <input
              id="custo-nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Aluguel da sala"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="custo-cat" className="block text-xs font-medium text-ink">
              Categoria
            </label>
            <Select
              id="custo-cat"
              value={categoria}
              onChange={(v) => setCategoria(v as CategoriaCustoFixo)}
              options={CATEGORIAS_CUSTO_FIXO.map((c) => ({
                value: c.value,
                label: c.label,
              }))}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="custo-valor" className="block text-xs font-medium text-ink">
              Valor / mês (R$)
            </label>
            <input
              id="custo-valor"
              required
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="1.800,00"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="custo-obs" className="block text-xs font-medium text-ink">
              Observação <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <input
              id="custo-obs"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: vence todo dia 10"
              className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {editingId ? "Salvar alterações" : "Adicionar custo"}
          </button>
        </div>
      </form>

      {/* Lista de custos */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-ink">
            Custos cadastrados ({custos.length})
          </h2>
          {totalMensalCentavos > 0 && (
            <span className="text-xs font-semibold tabular-nums text-accent-ink">
              {formatBRL(totalMensalCentavos)}/mês
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Carregando custos...
          </div>
        ) : custos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 p-8 text-center">
            <Receipt className="mx-auto h-6 w-6 text-ink-muted/70" />
            <p className="mt-2 text-sm font-medium text-ink">
              Nenhum custo fixo cadastrado ainda
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Use os atalhos acima (Aluguel, Energia, Internet...) para ver seu
              lucro líquido real no Painel de Controle.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border-subtle/70">
            {custos.map((c) => {
              const pct =
                c.ativo && totalMensalCentavos > 0
                  ? Math.round((c.valor_mensal_centavos / totalMensalCentavos) * 100)
                  : 0;
              return (
                <div
                  key={c.id}
                  className={`flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    c.ativo ? "" : "opacity-55"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-ink">
                        {c.nome}
                      </p>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        {getCategoriaCustoLabel(c.categoria)}
                      </span>
                      {c.ativo && pct > 0 && (
                        <span className="text-[10px] font-semibold tabular-nums text-accent-ink">
                          {pct}% do total
                        </span>
                      )}
                    </div>
                    {c.observacao && (
                      <p className="truncate text-xs text-ink-muted">
                        {c.observacao}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-bold tabular-nums text-ink">
                        {formatBRL(c.valor_mensal_centavos)}
                        <span className="text-[11px] font-normal text-ink-muted">
                          /mês
                        </span>
                      </p>
                    </div>
                    <Switch
                      checked={c.ativo}
                      disabled={busyId === c.id}
                      onChange={() => toggleAtivo(c)}
                      label={c.ativo ? `Desativar ${c.nome}` : `Ativar ${c.nome}`}
                    />
                    <button
                      type="button"
                      onClick={() => iniciarEdicao(c)}
                      title="Editar custo"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => setConfirmDeleteId(c.id)}
                      title="Excluir custo"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle text-ink-muted hover:border-danger-border hover:bg-danger-bg hover:text-danger-ink cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* B9: Taxas percentuais e impostos */}
      <TaxasImpostosCard />

      {/* S4: Confirmação explícita contra exclusão acidental */}
      <ModalConfirmarExclusao
        open={Boolean(custoParaExcluir)}
        titulo="Excluir custo fixo"
        descricao="Este custo deixará de ser descontado no cálculo do Lucro líquido no Painel de Controle."
        itens={
          custoParaExcluir
            ? [
                `${custoParaExcluir.nome} (${formatBRL(custoParaExcluir.valor_mensal_centavos)}/mês)`,
              ]
            : []
        }
        modoConfirmacao="checkbox"
        textoBotaoConfirmar="Excluir custo"
        busy={Boolean(custoParaExcluir && busyId === custoParaExcluir.id)}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (custoParaExcluir) void excluirCusto(custoParaExcluir);
        }}
      />
    </div>
  );
}
