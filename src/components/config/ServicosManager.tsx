"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Coffee,
  Loader2,
  Package,
  Pencil,
  Plus,
  Power,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import { centavosToInput, formatBRL, parseBRLToCentavos } from "@/lib/money";
import { buildPartialPatch } from "@/lib/patch-diff";
import { Switch } from "@/components/ui/Switch";
import { ModalConfirmarExclusao } from "@/components/ui/ModalConfirmarExclusao";
import { ServicoFotoField } from "@/components/config/ServicoFotoField";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { Servico, TipoServico } from "@/types/database";

interface FormState {
  id: string | null;
  nome: string;
  descricao: string;
  tipo: TipoServico;
  duracao_min: string;
  preco: string;
  preco_custo: string;
  comissao_valor_fixo: string;
  estoque_minimo: string;
  controlar_estoque: boolean;
  disponivel_online: boolean;
  ativo: boolean;
}

const EMPTY_FORM: FormState = {
  id: null,
  nome: "",
  descricao: "",
  tipo: "servico",
  duracao_min: "30",
  preco: "",
  preco_custo: "0,00",
  comissao_valor_fixo: "",
  estoque_minimo: "0",
  controlar_estoque: false,
  disponivel_online: true,
  ativo: true,
};

function custoToInput(valor?: number | null): string {
  const num = Number(valor ?? 0);
  return (Number.isFinite(num) ? Math.max(0, num) : 0).toFixed(2).replace(".", ",");
}

export function ServicosManager({ initialServicos }: { initialServicos: Servico[] }) {
  const router = useRouter();
  const [servicos, setServicos] = useState<Servico[]>(initialServicos);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<Servico | null>(null);
  const [desativandoServico, setDesativandoServico] = useState<Servico | null>(null);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  function openNew(tipo: TipoServico) {
    setError(null);
    setEditingOriginal(null);
    setForm({
      ...EMPTY_FORM,
      tipo,
      duracao_min: tipo === "servico" ? "30" : "0",
      preco_custo: "0,00",
      comissao_valor_fixo: "",
      estoque_minimo: "0",
      controlar_estoque: false,
      disponivel_online: tipo === "servico",
    });
    setModalOpen(true);
  }

  function openEdit(s: Servico) {
    setError(null);
    setEditingOriginal(s);
    setForm({
      id: s.id,
      nome: s.nome,
      descricao: s.descricao ?? "",
      tipo: s.tipo,
      duracao_min: String(s.duracao_min),
      preco: centavosToInput(s.preco_centavos),
      preco_custo: custoToInput(s.preco_custo),
      comissao_valor_fixo:
        s.comissao_valor_fixo !== null && s.comissao_valor_fixo !== undefined
          ? custoToInput(s.comissao_valor_fixo)
          : "",
      estoque_minimo: String(s.estoque_minimo ?? 0),
      controlar_estoque: Boolean(s.controlar_estoque),
      disponivel_online: s.disponivel_online,
      ativo: s.ativo,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const precoCentavos = parseBRLToCentavos(form.preco);
    if (Number.isNaN(precoCentavos)) {
      setError("Informe um preço válido (ex.: 50,00).");
      return;
    }

    const custoCentavos =
      form.tipo === "servico" ? 0 : parseBRLToCentavos(form.preco_custo || "0");
    if (Number.isNaN(custoCentavos) || custoCentavos < 0) {
      setError("Informe um preço de custo válido (ex.: 17,90).");
      return;
    }
    const custoReais = Number((custoCentavos / 100).toFixed(2));
    let comFixaReais: number | null = null;
    if (form.tipo === "produto" && form.comissao_valor_fixo.trim() !== "") {
      const comFixaCent = parseBRLToCentavos(form.comissao_valor_fixo);
      if (Number.isNaN(comFixaCent) || comFixaCent < 0) {
        setError("Informe uma comissão fixa válida em R$ (ex.: 13,55) ou deixe em branco.");
        return;
      }
      comFixaReais = Number((comFixaCent / 100).toFixed(2));
    }
    const estoqueMin =
      form.tipo === "servico"
        ? 0
        : Math.max(0, Math.trunc(Number(form.estoque_minimo || 0)));

    setSaving(true);
    try {
      const url = form.id ? `/api/config/servicos/${form.id}` : "/api/config/servicos";
      const method = form.id ? "PATCH" : "POST";

      let bodyObj: Record<string, unknown>;
      if (form.id && editingOriginal) {
        const baseline = {
          nome: editingOriginal.nome,
          descricao: editingOriginal.descricao || null,
          tipo: editingOriginal.tipo,
          duracao_min: editingOriginal.duracao_min,
          preco_centavos: editingOriginal.preco_centavos,
          preco_custo: Number(Number(editingOriginal.preco_custo ?? 0).toFixed(2)),
          comissao_valor_fixo:
            editingOriginal.comissao_valor_fixo !== null &&
            editingOriginal.comissao_valor_fixo !== undefined
              ? Number(Number(editingOriginal.comissao_valor_fixo).toFixed(2))
              : null,
          estoque_minimo: editingOriginal.estoque_minimo ?? 0,
          controlar_estoque: Boolean(editingOriginal.controlar_estoque),
          disponivel_online:
            editingOriginal.tipo === "servico"
              ? editingOriginal.disponivel_online
              : false,
          ativo: editingOriginal.ativo,
        };
        const current = {
          nome: form.nome,
          descricao: form.descricao || null,
          tipo: form.tipo,
          duracao_min: Number(form.duracao_min),
          preco_centavos: precoCentavos,
          preco_custo: custoReais,
          comissao_valor_fixo: form.tipo === "produto" ? comFixaReais : null,
          estoque_minimo: estoqueMin,
          controlar_estoque: form.tipo === "servico" ? false : form.controlar_estoque,
          disponivel_online:
            form.tipo === "servico" ? form.disponivel_online : false,
          ativo: form.ativo,
        };
        const { patch, hasChanges } = buildPartialPatch(
          baseline as unknown as Record<string, unknown>,
          current as unknown as Record<string, unknown>
        );
        if (!hasChanges) {
          setModalOpen(false);
          return;
        }
        bodyObj = {
          ...patch,
          expected_updated_at: editingOriginal.updated_at,
        };
      } else {
        bodyObj = {
          nome: form.nome,
          descricao: form.descricao || null,
          tipo: form.tipo,
          duracao_min: Number(form.duracao_min),
          preco_centavos: precoCentavos,
          preco_custo: custoReais,
          comissao_valor_fixo: form.tipo === "produto" ? comFixaReais : null,
          estoque_minimo: estoqueMin,
          controlar_estoque: form.tipo === "servico" ? false : form.controlar_estoque,
          disponivel_online:
            form.tipo === "servico" ? form.disponivel_online : false,
          ativo: form.ativo,
        };
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
      });

      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Não foi possível salvar.");
        return;
      }

      const savedItem = payload.servico as Servico;
      setServicos((prev) =>
        form.id
          ? prev.map((item) => (item.id === savedItem.id ? savedItem : item))
          : [...prev, savedItem]
      );
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAtivo(s: Servico) {
    setActionError(null);
    try {
      const res = await fetch(`/api/config/servicos/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ativo: !s.ativo,
          expected_updated_at: s.updated_at,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setActionError(
          payload.error ?? "Não foi possível atualizar o status do item."
        );
        return;
      }
      const updated = payload.servico as Servico;
      setServicos((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      router.refresh();
    } catch {
      setActionError("Erro de conexão ao atualizar status.");
    }
  }

  const principais = servicos.filter((s) => s.tipo === "servico");
  const produtos = servicos.filter((s) => s.tipo === "produto");
  const bebidas = servicos.filter((s) => s.tipo === "bebida");

  const previewPrecoCent = parseBRLToCentavos(form.preco || "0");
  const previewCustoCent = parseBRLToCentavos(form.preco_custo || "0");
  const previewMargemCent =
    !Number.isNaN(previewPrecoCent) && !Number.isNaN(previewCustoCent)
      ? Math.max(0, previewPrecoCent - previewCustoCent)
      : 0;

  function renderLista(items: Servico[], vazio: string) {
    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-border-subtle px-4 py-8 text-center text-sm text-ink-muted">
          {vazio}
        </div>
      );
    }
    return (
      <div className="divide-y divide-border-subtle">
        {items.map((s) => {
          const custoCent = Math.round(Number(s.preco_custo ?? 0) * 100);
          const margemCent = Math.max(0, s.preco_centavos - custoCent);
          const estoqueBaixo =
            Boolean(s.controlar_estoque) &&
            (s.estoque_atual ?? 0) <= (s.estoque_minimo ?? 0);

          return (
            <div
              key={s.id}
              className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                s.ativo ? "" : "opacity-55"
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-ink">{s.nome}</p>
                  {!s.ativo && (
                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      Inativo
                    </span>
                  )}
                  {s.tipo === "servico" && s.ativo && !s.disponivel_online && (
                    <span className="rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-ink">
                      Só interno
                    </span>
                  )}
                  {s.tipo === "bebida" && (
                    <span className="rounded-md border border-border-subtle bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      Comissão 0%
                    </span>
                  )}
                  {s.tipo === "produto" && custoCent === 0 && (
                    <span className="rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[11px] font-semibold text-warning-ink">
                      Sem custo
                    </span>
                  )}
                  {s.tipo !== "servico" && s.controlar_estoque && (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                        estoqueBaixo
                          ? "border-danger-border bg-danger-bg text-danger-ink"
                          : "border-success-border bg-success-bg text-success-ink"
                      }`}
                    >
                      Estoque: {s.estoque_atual ?? 0}
                    </span>
                  )}
                </div>
                {s.descricao && (
                  <p className="mt-0.5 text-xs text-ink-muted">{s.descricao}</p>
                )}
                <p className="mt-1 text-xs tabular-nums text-ink-muted">
                  <span className="font-semibold text-ink">
                    {formatBRL(s.preco_centavos)}
                  </span>
                  {s.tipo === "servico" ? (
                    ` · ${s.duracao_min} min`
                  ) : s.tipo === "produto" ? (
                    <>
                      {` · Custo: ${formatBRL(custoCent)}`}
                      {` · Margem: ${formatBRL(margemCent)}`}
                      {s.comissao_valor_fixo !== null &&
                      s.comissao_valor_fixo !== undefined
                        ? ` · Comissão fixa: ${formatBRL(Math.round(Number(s.comissao_valor_fixo) * 100))}/un`
                        : " · Comissão: % do barbeiro"}
                      {s.duracao_min > 0 ? ` · ${s.duracao_min} min` : ""}
                    </>
                  ) : (
                    <>
                      {custoCent > 0 ? ` · Custo: ${formatBRL(custoCent)}` : ""}
                      {" · Sem comissão ao barbeiro"}
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(s)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (s.ativo) {
                      setDesativandoServico(s);
                    } else {
                      void toggleAtivo(s);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  {s.ativo ? "Desativar" : "Reativar"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {actionError && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          {actionError}
        </div>
      )}

      {/* Aviso discreto para reclassificação + atalho para Estoque */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface/80 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-muted">
          <strong className="text-ink">Regra de comissão:</strong>{" "}
          <strong>Produtos</strong> calculam comissão sobre o lucro{" "}
          <span className="font-mono">(preço − custo) × %</span> ou por valor fixo em{" "}
          <strong>R$/unidade</strong>.{" "}
          <strong>Bebidas</strong> têm comissão sempre <strong>R$ 0,00</strong>.
          Se algum item antigo era bebida, clique em <em>Editar</em> e altere o tipo.
        </p>
        <Link
          href="/app/estoque"
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-3.5 text-xs font-semibold text-accent-ink hover:opacity-90"
        >
          <Package className="h-3.5 w-3.5" />
          Gerenciar estoque
        </Link>
      </div>

      {/* Serviços principais */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Scissors className="h-4 w-4 text-accent" />
              Serviços agendáveis
            </h2>
            <p className="text-xs text-ink-muted">
              Aparecem no link de agendamento e definem a duração ocupada na agenda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openNew("servico")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-solid px-4 text-sm font-medium text-on-solid hover:bg-solid-hover cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo serviço
          </button>
        </div>
        {renderLista(principais, "Nenhum serviço cadastrado ainda.")}
      </section>

      {/* Produtos com preço de custo e margem */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Sparkles className="h-4 w-4 text-success-ink" />
              Produtos
            </h2>
            <p className="text-xs text-ink-muted">
              Comissão calculada sobre <strong className="text-ink">preço − custo</strong> com arredondamento contábil (half-up).
            </p>
          </div>
          <button
            type="button"
            onClick={() => openNew("produto")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo produto
          </button>
        </div>
        {renderLista(produtos, "Nenhum produto cadastrado ainda.")}
      </section>

      {/* Bebidas (0% de comissão) */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Coffee className="h-4 w-4 text-info-ink" />
              Bebidas
            </h2>
            <p className="text-xs text-ink-muted">
              Água, café, cerveja, refrigerante etc. Comissão sempre <strong className="text-ink">R$ 0,00</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openNew("bebida")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Nova bebida
          </button>
        </div>
        {renderLista(bebidas, "Nenhuma bebida cadastrada ainda.")}
      </section>

      {/* Modal */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={form.id ? "Editar item" : "Novo item"}
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {form.id
                  ? "Editar item"
                  : form.tipo === "servico"
                    ? "Novo serviço"
                    : form.tipo === "bebida"
                      ? "Nova bebida"
                      : "Novo produto"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-ink">
                  {error}
                </div>
              )}

              {/* Seletor de tipo: permite migrar produto <-> bebida facilmente */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Tipo do item
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: "servico", label: "Serviço" },
                      { value: "produto", label: "Produto" },
                      { value: "bebida", label: "Bebida" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          tipo: opt.value,
                          duracao_min:
                            opt.value === "servico"
                              ? Number(f.duracao_min) < 5
                                ? "30"
                                : f.duracao_min
                              : "0",
                          disponivel_online:
                            opt.value === "servico" ? f.disponivel_online : false,
                        }))
                      }
                      className={`h-10 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        form.tipo === opt.value
                          ? "border-accent bg-accent text-on-accent"
                          : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">Nome</label>
                <input
                  required
                  value={form.nome}
                  onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                  placeholder={
                    form.tipo === "servico"
                      ? "Ex.: Corte degradê"
                      : form.tipo === "bebida"
                        ? "Ex.: Água com gás"
                        : "Ex.: Pomada matte"
                  }
                  className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  Descrição curta <span className="font-normal text-ink-muted">(opcional)</span>
                </label>
                <input
                  value={form.descricao}
                  onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
                  placeholder="Detalhe visível para o cliente ou equipe"
                  className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    Preço de venda (R$)
                  </label>
                  <input
                    required
                    inputMode="decimal"
                    value={form.preco}
                    onChange={(e) => setForm((f) => ({ ...f, preco: e.target.value }))}
                    placeholder="45,00"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                {form.tipo === "servico" ? (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-ink">
                      Duração (min)
                    </label>
                    <input
                      required
                      type="number"
                      min={5}
                      max={480}
                      value={form.duracao_min}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, duracao_min: e.target.value }))
                      }
                      className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-ink">
                      Custo (R$)
                    </label>
                    <input
                      inputMode="decimal"
                      value={form.preco_custo}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, preco_custo: e.target.value }))
                      }
                      placeholder="17,90"
                      className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                    />
                  </div>
                )}
              </div>

              {form.tipo === "produto" && (
                <div className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
                  <div className="text-xs text-ink-muted flex items-center justify-between">
                    <span>Lucro unitário (venda − custo)</span>
                    <strong className="tabular-nums text-success-ink">
                      {formatBRL(previewMargemCent)}
                    </strong>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-ink">
                        Comissão do barbeiro por unidade (R$){" "}
                        <span className="font-normal text-ink-muted">(opcional)</span>
                      </label>
                      {previewMargemCent > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              comissao_valor_fixo: centavosToInput(
                                Math.floor((previewMargemCent * 50) / 100 + 0.5)
                              ),
                            }))
                          }
                          className="text-[11px] font-semibold text-accent-ink hover:underline cursor-pointer"
                        >
                          Sugerir 50% ({formatBRL(Math.floor((previewMargemCent * 50) / 100 + 0.5))})
                        </button>
                      )}
                    </div>
                    <input
                      inputMode="decimal"
                      value={form.comissao_valor_fixo}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, comissao_valor_fixo: e.target.value }))
                      }
                      placeholder="Deixe vazio para usar o % do barbeiro"
                      className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {form.tipo === "bebida" && (
                <div className="rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5 text-xs text-ink-muted">
                  Bebidas sempre geram <strong>R$ 0,00</strong> de comissão automática.
                </div>
              )}

              {form.tipo !== "servico" && (
                <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-ink">Controlar estoque deste item</span>
                    <Switch
                      checked={form.controlar_estoque}
                      onChange={(checked) =>
                        setForm((f) => ({ ...f, controlar_estoque: checked }))
                      }
                      label="Controlar estoque"
                    />
                  </div>
                  {form.controlar_estoque && (
                    <div className="flex items-center justify-between gap-3">
                      <label className="text-xs text-ink-muted">
                        Estoque mínimo para alerta
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={form.estoque_minimo}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, estoque_minimo: e.target.value }))
                        }
                        className="h-9 w-24 rounded-lg border border-border-subtle bg-input px-2.5 text-right text-xs tabular-nums focus:border-accent focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {form.tipo === "servico" && form.id && (
                <ServicoFotoField
                  servicoId={form.id}
                  fotoUrl={
                    ((servicos.find((s) => s.id === form.id) as Servico & { foto_url?: string | null })
                      ?.foto_url) ?? null
                  }
                  onChange={(novaUrl) => {
                    setServicos((prev) =>
                      prev.map((s) =>
                        s.id === form.id
                          ? ({ ...s, foto_url: novaUrl } as Servico)
                          : s
                      )
                    );
                    router.refresh();
                  }}
                />
              )}

              {form.tipo === "servico" && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5">
                  <span className="text-sm text-ink">
                    Disponível no link de agendamento
                  </span>
                  <Switch
                    checked={form.disponivel_online}
                    onChange={(checked) =>
                      setForm((f) => ({ ...f, disponivel_online: checked }))
                    }
                    label="Disponível no link de agendamento"
                  />
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ModalConfirmarExclusao
        open={Boolean(desativandoServico)}
        titulo="Desativar serviço / item"
        descricao="Este item deixará de aparecer para novos agendamentos. Atendimentos passados permanecem intactos."
        itens={
          desativandoServico
            ? [
                `${desativandoServico.nome} (${formatBRL(desativandoServico.preco_centavos)})`,
              ]
            : []
        }
        modoConfirmacao="checkbox"
        textoBotaoConfirmar="Desativar item"
        onClose={() => setDesativandoServico(null)}
        onConfirm={() => {
          const target = desativandoServico;
          setDesativandoServico(null);
          if (target) void toggleAtivo(target);
        }}
      />
    </div>
  );
}
