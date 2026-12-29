"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, Loader2, Mail, Pencil, Plus, Power, Shield, Trash2, Users, X } from "lucide-react";
import { getInitials } from "@/lib/dates";
import { compressImageFile, validateImageFile } from "@/lib/image-client";
import { ImageCropperModal } from "@/components/ui/ImageCropperModal";
import { centavosToInput, formatBRL, formatPct, parseBRLToCentavos } from "@/lib/money";
import { formatPhoneBR } from "@/lib/phone";
import { Switch } from "@/components/ui/Switch";
import { DesligarBarbeiroModal } from "@/components/config/DesligarBarbeiroModal";
import { BarbeirosRodizioCard } from "@/components/config/BarbeirosRodizioCard";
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
  const [minimoBarbAtivo, setMinimoBarbAtivo] = useState(false);
  const [minimoBarbValor, setMinimoBarbValor] = useState("0,00");
  const [minimoBarbPct, setMinimoBarbPct] = useState("");
  const [aceitaOnline, setAceitaOnline] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fotoUploading, setFotoUploading] = useState(false);
  const [fotoError, setFotoError] = useState<string | null>(null);
  const [fotoCropFile, setFotoCropFile] = useState<File | null>(null);
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [desligandoBarb, setDesligandoBarb] = useState<BarbeiroComEmail | null>(null);

  // Configuração global da barbearia p/ Mínimo garantido (B4)
  const [minimoModuloAtivo, setMinimoModuloAtivo] = useState(false);
  const [minimoBase, setMinimoBase] = useState<"so_servicos" | "servicos_produtos_clube">(
    "servicos_produtos_clube"
  );
  const [savingMinimoCfg, setSavingMinimoCfg] = useState(false);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  useEffect(() => {
    let active = true;
    fetch("/api/config/minimo", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = await res.json();
        if (!active) return;
        setMinimoModuloAtivo(Boolean(json.minimo_garantido_ativo));
        setMinimoBase(
          json.minimo_garantido_base === "so_servicos"
            ? "so_servicos"
            : "servicos_produtos_clube"
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function updateMinimoConfig(patch: {
    minimo_garantido_ativo?: boolean;
    minimo_garantido_base?: "so_servicos" | "servicos_produtos_clube";
  }) {
    setSavingMinimoCfg(true);
    setActionError(null);
    try {
      const res = await fetch("/api/config/minimo", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "Não foi possível atualizar mínimo garantido.");
        return;
      }
      setMinimoModuloAtivo(Boolean(json.minimo_garantido_ativo));
      setMinimoBase(
        json.minimo_garantido_base === "so_servicos"
          ? "so_servicos"
          : "servicos_produtos_clube"
      );
    } catch {
      setActionError("Erro de conexão ao salvar mínimo garantido.");
    } finally {
      setSavingMinimoCfg(false);
    }
  }

  function handleBarberFotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editing) return;
    setFotoError(null);
    try {
      validateImageFile(file, 2 * 1024 * 1024, "2 MB");
      setFotoCropFile(file);
    } catch (err) {
      setFotoError(err instanceof Error ? err.message : "Imagem inválida.");
    }
  }

  async function handleConfirmBarberFotoCrop(croppedFile: File) {
    setFotoCropFile(null);
    if (!editing) return;
    setFotoError(null);
    setFotoUploading(true);
    try {
      const optimized =
        croppedFile.size > 900 * 1024
          ? await compressImageFile(croppedFile, {
              maxWidth: 400,
              maxHeight: 400,
              quality: 0.74,
              mode: "cover",
            })
          : croppedFile;
      const fd = new FormData();
      fd.append("file", optimized);
      const res = await fetch(`/api/admin/barbeiros/${editing.id}/foto`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setFotoError(json.error ?? "Não foi possível enviar a foto.");
        return;
      }
      const novaUrl = json.foto_url as string;
      setEditing((prev) => (prev ? { ...prev, foto_url: novaUrl } : prev));
      setBarbeiros((prev) =>
        prev.map((item) =>
          item.id === editing.id ? { ...item, foto_url: novaUrl } : item
        )
      );
      router.refresh();
    } catch (err) {
      setFotoError(err instanceof Error ? err.message : "Erro ao enviar foto.");
    } finally {
      setFotoUploading(false);
    }
  }

  async function handleRemoveBarberFoto() {
    if (!editing) return;
    setFotoError(null);
    setFotoUploading(true);
    try {
      const res = await fetch(`/api/admin/barbeiros/${editing.id}/foto`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setFotoError(json.error ?? "Não foi possível remover a foto.");
        return;
      }
      setEditing((prev) => (prev ? { ...prev, foto_url: null } : prev));
      setBarbeiros((prev) =>
        prev.map((item) =>
          item.id === editing.id ? { ...item, foto_url: null } : item
        )
      );
      router.refresh();
    } catch {
      setFotoError("Erro de conexão ao remover foto.");
    } finally {
      setFotoUploading(false);
    }
  }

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
    setMinimoBarbAtivo(false);
    setMinimoBarbValor("0,00");
    setMinimoBarbPct("");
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
    setMinimoBarbAtivo(Boolean(b.minimo_garantido_ativo));
    setMinimoBarbValor(
      centavosToInput(Math.round(Number(b.minimo_garantido_valor ?? 0) * 100))
    );
    setMinimoBarbPct(
      b.minimo_garantido_percentual === null ||
        b.minimo_garantido_percentual === undefined
        ? ""
        : String(b.minimo_garantido_percentual)
    );
    setAceitaOnline(b.aceita_agendamento_online);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const minValorCent = parseBRLToCentavos(minimoBarbValor || "0");
    if (Number.isNaN(minValorCent) || minValorCent < 0) {
      setError("Informe um valor válido para o mínimo garantido.");
      return;
    }
    const minValorReais = Number((minValorCent / 100).toFixed(2));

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
            minimo_garantido_ativo: minimoBarbAtivo,
            minimo_garantido_valor: minValorReais,
            minimo_garantido_percentual:
              minimoBarbPct === "" ? null : Number(minimoBarbPct),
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
            minimo_garantido_ativo: minimoBarbAtivo,
            minimo_garantido_valor: minValorReais,
            minimo_garantido_percentual:
              minimoBarbPct === "" ? null : Number(minimoBarbPct),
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

      {/* B4 + 5.3: Configuração global do Mínimo Garantido Mensal */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Shield className="h-4 w-4 text-accent" />
              Mínimo garantido mensal (opcional)
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              No fechamento do mês, o barbeiro recebe <strong className="text-ink">o maior valor</strong> entre o mínimo combinado e a comissão — descontado uma única vez do lucro.
            </p>
          </div>
          <Switch
            checked={minimoModuloAtivo}
            disabled={savingMinimoCfg}
            onChange={(checked) =>
              void updateMinimoConfig({ minimo_garantido_ativo: checked })
            }
            label="Ativar mínimo garantido mensal"
          />
        </div>
        {minimoModuloAtivo && (
          <div className="flex flex-col gap-2 border-t border-border-subtle pt-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-medium text-ink-muted">
              Base de comparação do mínimo:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    value: "servicos_produtos_clube",
                    label: "Serviços + Produtos + Clube (padrão)",
                  },
                  { value: "so_servicos", label: "Somente serviços" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={savingMinimoCfg}
                  onClick={() =>
                    void updateMinimoConfig({ minimo_garantido_base: opt.value })
                  }
                  className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                    minimoBase === opt.value
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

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
                {b.foto_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={b.foto_url}
                    alt={b.nome}
                    className="h-11 w-11 shrink-0 rounded-xl border border-border-subtle object-cover"
                  />
                ) : (
                  <span
                    className="barber-avatar flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                    style={{ backgroundColor: b.cor_agenda }}
                  >
                    {getInitials(b.nome)}
                  </span>
                )}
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

              {minimoModuloAtivo && b.minimo_garantido_ativo && (
                <div className="flex items-center justify-between rounded-xl border border-accent/30 bg-accent-soft/35 px-3 py-2 text-xs">
                  <span className="font-medium text-ink">Mínimo garantido/mês</span>
                  <strong className="tabular-nums text-accent-ink">
                    {formatBRL(Math.round(Number(b.minimo_garantido_valor ?? 0) * 100))}
                  </strong>
                </div>
              )}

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
                      setDesligandoBarb(b);
                    } else {
                      void toggleAtivo(b);
                    }
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" />
                  {b.ativo ? "Desligar / Desativar" : "Reativar"}
                </button>
              </div>
              {!b.ativo && b.data_saida && (
                <p className="text-[11px] text-ink-muted">
                  Data de saída registrada:{" "}
                  <strong className="font-mono text-ink">
                    {b.data_saida.split("-").reverse().join("/")}
                  </strong>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* B8, C2, C3: Serviços, Duração por Barbeiro e Rodízio Justo */}
      <BarbeirosRodizioCard />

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

              {editing && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-subtle bg-canvas/55 p-3">
                  {editing.foto_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={editing.foto_url}
                      alt={editing.nome}
                      className="h-12 w-12 shrink-0 rounded-xl border border-border-subtle object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                      style={{ backgroundColor: cor }}
                    >
                      {getInitials(nome || editing.nome)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold text-ink">Foto do profissional</p>
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        ref={fotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleBarberFotoFile(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={fotoUploading}
                        onClick={() => fotoInputRef.current?.click()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
                      >
                        {fotoUploading ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Camera className="h-3 w-3 text-accent" />
                        )}
                        {editing.foto_url ? "Trocar foto" : "Enviar foto"}
                      </button>
                      {editing.foto_url && (
                        <button
                          type="button"
                          disabled={fotoUploading}
                          onClick={() => void handleRemoveBarberFoto()}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-danger-border bg-danger-bg px-2.5 text-[11px] font-semibold text-danger-ink disabled:opacity-60 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remover
                        </button>
                      )}
                    </div>
                    {fotoError && (
                      <p className="text-[11px] text-danger-ink">{fotoError}</p>
                    )}
                    <p className="text-[10px] text-ink-muted">
                      JPG, PNG ou WebP · até 2 MB · recorte quadrado com guia circular (400×400 px).
                    </p>
                  </div>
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

              {minimoModuloAtivo && (
                <div className="space-y-3 rounded-xl border border-accent/30 bg-accent-soft/25 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-ink">
                      Mínimo garantido mensal para este barbeiro
                    </span>
                    <Switch
                      checked={minimoBarbAtivo}
                      onChange={setMinimoBarbAtivo}
                      label="Mínimo garantido mensal"
                    />
                  </div>
                  {minimoBarbAtivo && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-ink-muted">
                          Valor mínimo mensal (R$)
                        </label>
                        <input
                          inputMode="decimal"
                          value={minimoBarbValor}
                          onChange={(e) => setMinimoBarbValor(e.target.value)}
                          placeholder="4500,00"
                          className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm font-bold tabular-nums focus:border-accent focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-ink-muted">
                          % referência <span className="font-normal">(opc.)</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          value={minimoBarbPct}
                          onChange={(e) => setMinimoBarbPct(e.target.value)}
                          placeholder={`Igual (${comissaoServico}%)`}
                          className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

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
      {desligandoBarb && (
        <DesligarBarbeiroModal
          barbeiroId={desligandoBarb.id}
          barbeiroNome={desligandoBarb.apelido || desligandoBarb.nome}
          onClose={() => setDesligandoBarb(null)}
          onCompleted={() => {
            setBarbeiros((prev) =>
              prev.map((item) =>
                item.id === desligandoBarb.id
                  ? { ...item, ativo: false, aceita_agendamento_online: false }
                  : item
              )
            );
            router.refresh();
          }}
        />
      )}
      <ImageCropperModal
        open={Boolean(fotoCropFile)}
        file={fotoCropFile}
        title="Enquadrar foto do barbeiro"
        description="Arraste e ajuste o zoom para centralizar o rosto dentro do círculo."
        aspect={1}
        shape="circle"
        outputWidth={400}
        outputHeight={400}
        quality={0.85}
        confirmLabel="Salvar foto"
        onCancel={() => setFotoCropFile(null)}
        onConfirm={(f) => void handleConfirmBarberFotoCrop(f)}
      />
    </div>
  );
}
