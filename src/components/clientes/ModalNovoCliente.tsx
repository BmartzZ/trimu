"use client";

import { useState } from "react";
import { Loader2, UserPlus, X } from "lucide-react";
import { formatPhoneBR } from "@/lib/phone";
import { ORIGENS_CLIENTE } from "@/lib/constants";
import { Select } from "@/components/ui/Select";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { OrigemCliente } from "@/types/database";

export function ModalNovoCliente({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  useEscapeKey(open, onClose);

  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [semContato, setSemContato] = useState(false);
  const [email, setEmail] = useState("");
  const [origem, setOrigem] = useState<OrigemCliente>("porta");
  const [observacoes, setObservacoes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: nome.trim(),
          telefone_whatsapp: semContato ? "" : telefone,
          sem_contato: semContato,
          email: email.trim(),
          origem_inicial: origem,
          observacoes: observacoes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível cadastrar o cliente.");
        return;
      }
      setNome("");
      setTelefone("");
      setSemContato(false);
      setEmail("");
      setOrigem("porta");
      setObservacoes("");
      onCreated();
      onClose();
    } catch {
      setError("Erro de conexão ao cadastrar cliente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Novo cliente"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">Novo cliente</h3>
            <p className="text-xs text-ink-muted">
              Cadastre manualmente ou marque &ldquo;sem contato&rdquo; para cliente de porta.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="novo-cli-nome" className="block text-xs font-medium text-ink">
              Nome completo
            </label>
            <input
              id="novo-cli-nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Lucas Almeida"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="novo-cli-tel" className="block text-xs font-medium text-ink">
              WhatsApp{" "}
              {semContato ? (
                <span className="font-normal text-ink-muted">(opcional)</span>
              ) : (
                <span className="font-normal text-ink-muted">
                  (BR ou +código do país)
                </span>
              )}
            </label>
            <input
              id="novo-cli-tel"
              type="tel"
              required={!semContato}
              disabled={semContato}
              value={semContato ? "" : telefone}
              onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
              placeholder={
                semContato ? "Cliente sem contato" : "(11) 99999-9999 ou +351912345678"
              }
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none disabled:opacity-55"
            />
            <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={semContato}
                onChange={(e) => {
                  setSemContato(e.target.checked);
                  if (e.target.checked) setTelefone("");
                }}
                className="h-4 w-4 rounded accent-accent"
              />
              <span>
                Cliente sem contato (fora dos futuros envios de mensagem)
              </span>
            </label>
          </div>

          <div className="space-y-1">
            <label htmlFor="novo-cli-email" className="block text-xs font-medium text-ink">
              E-mail <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <input
              id="novo-cli-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cliente@email.com"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-ink">
              Origem
            </label>
            <Select
              value={origem}
              onChange={(v) => setOrigem(v as OrigemCliente)}
              options={ORIGENS_CLIENTE.map((o) => ({
                value: o.value,
                label: o.label,
              }))}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="novo-cli-obs" className="block text-xs font-medium text-ink">
              Observações <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <textarea
              id="novo-cli-obs"
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex.: preferência de corte ou horário"
              className="w-full rounded-xl border border-border-subtle bg-input px-3 py-2 text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              Cadastrar cliente
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
