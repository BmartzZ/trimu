"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Power, Scissors, Sparkles, X } from "lucide-react";
import { centavosToInput, formatBRL, parseBRLToCentavos } from "@/lib/money";
import { buildPartialPatch } from "@/lib/patch-diff";
import { Switch } from "@/components/ui/Switch";
import { ModalConfirmarExclusao } from "@/components/ui/ModalConfirmarExclusao";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { Servico, TipoServico } from "@/types/database";

interface FormState {
  id: string | null;
  nome: string;
  descricao: string;
  tipo: TipoServico;
  duracao_min: string;
  preco: string;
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
  disponivel_online: true,
  ativo: true,
};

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
  const extras = servicos.filter((s) => s.tipo === "extra_produto");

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
        {items.map((s) => (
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
              </div>
              {s.descricao && (
                <p className="mt-0.5 text-xs text-ink-muted">{s.descricao}</p>
              )}
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                <span className="font-semibold text-ink">
                  {formatBRL(s.preco_centavos)}
                </span>
                {s.duracao_min > 0 ? ` · ${s.duracao_min} min` : " · Produto / sem tempo extra"}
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
        ))}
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

      {/* Catálogo rápido de extras e produtos */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Sparkles className="h-4 w-4 text-success-ink" />
              Extras e produtos rápidos
            </h2>
            <p className="text-xs text-ink-muted">
              Atalhos de 1 toque no fechamento do atendimento. Também é possível digitar valor livre.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openNew("extra_produto")}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo extra/produto
          </button>
        </div>
        {renderLista(extras, "Nenhum extra ou produto cadastrado ainda.")}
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
            aria-label={
              form.id
                ? "Editar item"
                : form.tipo === "servico"
                  ? "Novo serviço"
                  : "Novo extra ou produto"
            }
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {form.id
                  ? "Editar item"
                  : form.tipo === "servico"
                    ? "Novo serviço"
                    : "Novo extra / produto"}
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

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">Nome</label>
                <input
                  required
                  value={form.nome}
                  onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                  placeholder={form.tipo === "servico" ? "Ex.: Corte degradê" : "Ex.: Pomada matte"}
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
                  <label className="block text-sm font-medium text-ink">Preço (R$)</label>
                  <input
                    required
                    inputMode="decimal"
                    value={form.preco}
                    onChange={(e) => setForm((f) => ({ ...f, preco: e.target.value }))}
                    placeholder="50,00"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">Duração (min)</label>
                  <input
                    required
                    type="number"
                    min={form.tipo === "servico" ? 5 : 0}
                    max={480}
                    value={form.duracao_min}
                    onChange={(e) => setForm((f) => ({ ...f, duracao_min: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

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
