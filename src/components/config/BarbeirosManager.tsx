"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Mail, Pencil, Plus, Power, Users, X } from "lucide-react";
import { getInitials } from "@/lib/dates";
import { formatPct } from "@/lib/money";
import { formatPhoneBR } from "@/lib/phone";
import { Switch } from "@/components/ui/Switch";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { Barbeiro } from "@/types/database";

export interface BarbeiroComEmail extends Barbeiro {
  email_login: string | null;
}

const CORES_SUGERIDAS = [
  "#8c6b3a",
  "#3e5c8a",
  "#3a6b5c",
  "#5e4d7a",
  "#8a4a55",
  "#3b6970",
  "#475569",
];

export function BarbeirosManager({
  initialBarbeiros,
}: {
  initialBarbeiros: BarbeiroComEmail[];
}) {
  const router = useRouter();
  const [barbeiros, setBarbeiros] = useState<BarbeiroComEmail[]>(initialBarbeiros);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BarbeiroComEmail | null>(null);

  const [nome, setNome] = useState("");
  const [apelido, setApelido] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cor, setCor] = useState(CORES_SUGERIDAS[0]);
  const [comissaoServico, setComissaoServico] = useState("50");
  const [comissaoExtra, setComissaoExtra] = useState("");
  const [aceitaOnline, setAceitaOnline] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  function openNew() {
    setEditing(null);
    setError(null);
    setNome("");
    setApelido("");
    setTelefone("");
    setEmail("");
    setPassword("");
    setCor(CORES_SUGERIDAS[barbeiros.length % CORES_SUGERIDAS.length]);
    setComissaoServico("50");
    setComissaoExtra("");
    setAceitaOnline(true);
    setModalOpen(true);
  }

  function openEdit(b: BarbeiroComEmail) {
    setEditing(b);
    setError(null);
    setNome(b.nome);
    setApelido(b.apelido ?? "");
    setTelefone(formatPhoneBR(b.telefone_whatsapp));
    setEmail(b.email_login ?? "");
    setPassword("");
    setCor(b.cor_agenda);
    setComissaoServico(String(b.comissao_servico_pct));
    setComissaoExtra(b.comissao_extra_pct === null ? "" : String(b.comissao_extra_pct));
    setAceitaOnline(b.aceita_agendamento_online);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      if (!editing) {
        const res = await fetch("/api/admin/barbeiros", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome,
            apelido,
            telefone_whatsapp: telefone,
            email,
            password,
            cor_agenda: cor,
            comissao_servico_pct: Number(comissaoServico),
            comissao_extra_pct: comissaoExtra === "" ? null : Number(comissaoExtra),
            aceita_agendamento_online: aceitaOnline,
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          setError(payload.error ?? "Não foi possível cadastrar o barbeiro.");
          return;
        }
        setBarbeiros((prev) => [...prev, payload.barbeiro as BarbeiroComEmail]);
      } else {
        const res = await fetch(`/api/admin/barbeiros/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome,
            apelido: apelido || null,
            telefone_whatsapp: telefone || null,
            email: email.trim().toLowerCase() || undefined,
            cor_agenda: cor,
            comissao_servico_pct: Number(comissaoServico),
            comissao_extra_pct: comissaoExtra === "" ? null : Number(comissaoExtra),
            aceita_agendamento_online: aceitaOnline,
            ativo: editing.ativo,
            nova_senha: password || undefined,
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          setError(payload.error ?? "Não foi possível atualizar o barbeiro.");
          return;
        }
        setBarbeiros((prev) =>
          prev.map((item) =>
            item.id === editing.id
              ? {
                  ...(payload.barbeiro as Barbeiro),
                  email_login:
                    (payload.email_login as string | undefined) ??
                    (email.trim().toLowerCase() || editing.email_login),
                }
              : item
          )
        );
      }

      setModalOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAtivo(b: BarbeiroComEmail) {
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/barbeiros/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: b.nome,
          apelido: b.apelido,
          telefone_whatsapp: b.telefone_whatsapp,
          cor_agenda: b.cor_agenda,
          comissao_servico_pct: b.comissao_servico_pct,
          comissao_extra_pct: b.comissao_extra_pct,
          aceita_agendamento_online: b.aceita_agendamento_online,
          ativo: !b.ativo,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setActionError(
          payload.error ?? "Não foi possível alterar o status do barbeiro."
        );
        return;
      }
      setBarbeiros((prev) =>
        prev.map((item) =>
          item.id === b.id
            ? { ...(payload.barbeiro as Barbeiro), email_login: b.email_login }
            : item
        )
      );
      router.refresh();
    } catch {
      setActionError("Erro de conexão ao atualizar status do barbeiro.");
    }
  }

  const barbeirosAtivosCount = barbeiros.filter((b) => b.ativo).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <Users className="h-4 w-4 text-accent" />
            Equipe de barbeiros
          </h2>
          <p className="text-xs text-ink-muted">
            Cada barbeiro recebe um login próprio (e-mail/senha) e enxerga somente a própria agenda e comissão. Sua conta de dono é apenas gestão.{" "}
            <strong className="font-medium text-ink">
              Desativar remove o barbeiro do link de agendamento, mas preserva todo o histórico e comissões.
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-solid px-4 text-sm font-medium text-on-solid hover:bg-solid-hover cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Adicionar barbeiro
        </button>
      </div>

      {barbeirosAtivosCount === 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-bg/75 px-4 py-3 text-sm text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            É preciso ter pelo menos <strong>1 barbeiro ativo</strong> para liberar horários no link público de agendamento.
          </p>
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          {actionError}
        </div>
      )}

      {barbeiros.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface px-4 py-12 text-center text-sm text-ink-muted space-y-2">
          <p>
            Nenhum barbeiro cadastrado ainda. Clique em <strong>Adicionar barbeiro</strong> para criar o primeiro acesso da equipe.
          </p>
          <p className="text-xs">
            É preciso ter pelo menos 1 barbeiro ativo para liberar horários no link público de agendamento.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {barbeiros.map((b) => (
            <div
              key={b.id}
              className={`rounded-2xl border border-border-subtle bg-surface p-5 space-y-4 ${
                b.ativo ? "" : "opacity-60"
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className="barber-avatar flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                  style={{ backgroundColor: b.cor_agenda }}
                >
                  {getInitials(b.nome)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-ink">{b.nome}</p>
                    {!b.ativo && (
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                        Inativo
                      </span>
                    )}
                  </div>
                  {b.email_login && (
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-muted">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      {b.email_login}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-canvas p-3 text-xs">
                <div>
                  <p className="text-ink-muted">Comissão serviço</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                    {formatPct(b.comissao_servico_pct)}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted">Extras / produtos</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                    {b.comissao_extra_pct === null
                      ? `${formatPct(b.comissao_servico_pct)} (igual)`
                      : formatPct(b.comissao_extra_pct)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(b)}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-subtle text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar / Comissão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (b.ativo) {
                      setConfirmDeactivateId(b.id);
                    } else {
                      void toggleAtivo(b);
                    }
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  {b.ativo ? "Desativar" : "Reativar"}
                </button>
              </div>
              {b.ativo && confirmDeactivateId === b.id && (
                <div className="rounded-xl border border-warning-border bg-warning-bg/70 p-3 text-xs space-y-2.5">
                  <p className="leading-relaxed text-warning-ink">
                    Desativar remove o barbeiro do link de agendamento, mas preserva todo o histórico e comissões. Deseja desativar <strong>{b.apelido || b.nome}</strong>?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeactivateId(null)}
                      className="h-8 flex-1 rounded-lg border border-border-subtle bg-surface font-medium text-ink cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeactivateId(null);
                        void toggleAtivo(b);
                      }}
                      className="h-8 flex-1 rounded-lg bg-warning-ink font-bold text-canvas cursor-pointer"
                    >
                      Confirmar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing ? "Editar barbeiro" : "Novo barbeiro"}
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {editing ? "Editar barbeiro" : "Novo barbeiro"}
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

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">Nome completo</label>
                  <input
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex.: Rafael Souza"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    Apelido na agenda <span className="font-normal text-ink-muted">(opc.)</span>
                  </label>
                  <input
                    value={apelido}
                    onChange={(e) => setApelido(e.target.value)}
                    placeholder="Ex.: Rafa"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">E-mail de login</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="barbeiro@barbearia.com"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    {editing ? "Nova senha (opcional)" : "Senha inicial"}
                  </label>
                  <input
                    required={!editing}
                    minLength={6}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editing ? "Deixe em branco p/ manter" : "Mínimo 6 caracteres"}
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    Comissão serviços (%)
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={comissaoServico}
                    onChange={(e) => setComissaoServico(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    Comissão extras/prod. (%){" "}
                    <span className="font-normal text-ink-muted">(opc.)</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={comissaoExtra}
                    onChange={(e) => setComissaoExtra(e.target.value)}
                    placeholder="Vazio = igual serviço"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                  <p className="text-[11px] leading-snug text-ink-muted">
                    Deixe em branco para usar a mesma % dos serviços.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">
                    WhatsApp <span className="font-normal text-ink-muted">(opcional)</span>
                  </label>
                  <input
                    type="tel"
                    value={telefone}
                    onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="h-11 w-full rounded-xl border border-border-subtle px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-ink">Cor na agenda</label>
                  <div className="flex h-11 items-center gap-2">
                    {CORES_SUGERIDAS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCor(c)}
                        aria-label={`Selecionar cor ${c}`}
                        className={`h-7 w-7 rounded-full border-2 transition cursor-pointer ${
                          cor === c ? "scale-110 border-ink" : "border-transparent"
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5">
                <span className="text-sm text-ink">
                  Aceita marcações pelo link de agendamento
                </span>
                <Switch
                  checked={aceitaOnline}
                  onChange={setAceitaOnline}
                  label="Aceita marcações pelo link de agendamento"
                />
              </div>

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
                  {editing ? "Salvar alterações" : "Criar barbeiro"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
