"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Palette,
  Phone,
  Trash2,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/dates";
import { formatPhoneBR } from "@/lib/phone";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MeuAlmocoCard } from "@/components/conta/MeuAlmocoCard";
import { AdminPinCard } from "@/components/conta/AdminPinCard";
import { MfaCard } from "@/components/conta/MfaCard";
import { MinhasFotosCard } from "@/components/conta/MinhasFotosCard";
import type { PapelUsuario } from "@/types/database";

interface ContaViewProps {
  nomeInicial: string;
  email: string;
  papel: PapelUsuario;
  nomeBarbearia: string;
  avatarUrlInicial: string | null;
  whatsappInicial: string | null;
  temBarbeiro?: boolean;
}

export function ContaView({
  nomeInicial,
  email,
  papel,
  nomeBarbearia,
  avatarUrlInicial,
  whatsappInicial,
  temBarbeiro = false,
}: ContaViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Perfil
  const [nome, setNome] = useState(nomeInicial);
  const [whatsapp, setWhatsapp] = useState(formatPhoneBR(whatsappInicial));
  const [savingPerfil, setSavingPerfil] = useState(false);
  const [perfilError, setPerfilError] = useState<string | null>(null);
  const [perfilSaved, setPerfilSaved] = useState(false);
  const [migrationAviso, setMigrationAviso] = useState(false);

  // Foto de perfil
  const [avatarUrl, setAvatarUrl] = useState<string | null>(avatarUrlInicial);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // E-mail da conta
  const [currentEmail, setCurrentEmail] = useState(email);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [showEmailPwd, setShowEmailPwd] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSaved, setEmailSaved] = useState(false);

  // Alterar senha
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSaved, setPwdSaved] = useState(false);

  const isDono = papel === "dono";

  async function optimizeAvatarImage(file: File): Promise<File> {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("Use apenas imagens PNG, JPG ou WebP.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Escolha uma imagem original menor que 5 MB.");
    }

    const bitmap = await createImageBitmap(file);
    try {
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível processar a imagem.");

      const minSide = Math.min(bitmap.width, bitmap.height);
      const sx = (bitmap.width - minSide) / 2;
      const sy = (bitmap.height - minSide) / 2;
      ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.85)
      );
      if (!blob) throw new Error("Falha ao compactar a imagem.");
      return new File([blob], "avatar.webp", { type: "image/webp" });
    } finally {
      bitmap.close();
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setAvatarError(null);
    setAvatarBusy(true);
    try {
      const optimized = await optimizeAvatarImage(rawFile);
      const fd = new FormData();
      fd.append("file", optimized);

      const res = await fetch("/api/conta/avatar", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setAvatarError(json.error ?? "Não foi possível enviar a foto.");
        return;
      }

      setAvatarUrl(json.avatar_url as string);
      router.refresh();
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Erro ao processar a imagem."
      );
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      const res = await fetch("/api/conta/avatar", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setAvatarError(json.error ?? "Não foi possível remover a foto.");
        return;
      }
      setAvatarUrl(null);
      router.refresh();
    } catch {
      setAvatarError("Erro ao remover foto. Tente novamente.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSavePerfil(e: React.FormEvent) {
    e.preventDefault();
    setPerfilError(null);
    setPerfilSaved(false);
    setMigrationAviso(false);

    const trimmedNome = nome.trim();
    if (trimmedNome.length < 2) {
      setPerfilError("O nome precisa ter pelo menos 2 caracteres.");
      return;
    }

    setSavingPerfil(true);
    try {
      const res = await fetch("/api/conta", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: trimmedNome,
          telefone_whatsapp: whatsapp.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPerfilError(json.error ?? "Não foi possível salvar suas alterações.");
        return;
      }

      setNome(json.nome ?? trimmedNome);
      setWhatsapp(formatPhoneBR(json.telefone_whatsapp));
      if (json.migrationPendente) {
        setMigrationAviso(true);
      }
      setPerfilSaved(true);
      router.refresh();
    } catch {
      setPerfilError("Falha de conexão ao salvar. Tente novamente.");
    } finally {
      setSavingPerfil(false);
    }
  }

  async function handleChangeEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailError(null);
    setEmailSaved(false);

    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      setEmailError("Informe um novo e-mail válido.");
      return;
    }
    if (trimmed === currentEmail.trim().toLowerCase()) {
      setEmailError("O novo e-mail precisa ser diferente do e-mail atual.");
      return;
    }
    if (!emailPassword) {
      setEmailError("Informe sua senha atual para confirmar a troca.");
      return;
    }

    setSavingEmail(true);
    try {
      const res = await fetch("/api/conta/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          novoEmail: trimmed,
          senhaAtual: emailPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmailError(json.error ?? "Não foi possível alterar o e-mail.");
        return;
      }

      setCurrentEmail(json.email ?? trimmed);
      setNewEmail("");
      setEmailPassword("");
      setEmailSaved(true);
      router.refresh();
    } catch {
      setEmailError("Falha de conexão ao alterar o e-mail.");
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdError(null);
    setPwdSaved(false);

    if (newPassword.length < 8) {
      setPwdError("A nova senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError("As senhas não conferem. Digite exatamente a mesma senha nos dois campos.");
      return;
    }

    setSavingPwd(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("same") || msg.includes("different")) {
          setPwdError("Escolha uma senha diferente da senha atual.");
        } else {
          setPwdError("Não foi possível alterar sua senha agora. Tente novamente.");
        }
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setPwdSaved(true);
    } catch {
      setPwdError("Falha de conexão ao alterar a senha.");
    } finally {
      setSavingPwd(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Cabeçalho */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Minha conta
        </h1>
        <p className="mt-0.5 text-sm text-ink-muted">
          Personalize seu nome, foto, WhatsApp, aparência e senha de acesso.
        </p>
      </div>

      {/* Card 1: Perfil e Foto */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 border-b border-border-subtle/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full border border-accent/40 bg-accent-soft flex items-center justify-center text-lg font-bold text-accent-ink">
              {avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={avatarUrl}
                  alt={nome}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{getInitials(nome || nomeInicial)}</span>
              )}
              {avatarBusy && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <Loader2 className="h-5 w-5 animate-spin text-white" />
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-base font-bold text-ink">
                  {nome.trim() || nomeInicial}
                </p>
                <span className="rounded bg-accent-soft px-1.5 py-[2px] text-[10px] font-semibold uppercase tracking-wider text-accent-ink">
                  {isDono ? "Dono" : "Barbeiro"}
                </span>
              </div>
              <p className="truncate text-xs text-ink-muted">{nomeBarbearia}</p>
              <p className="text-[11px] text-ink-muted">
                PNG, JPG ou WebP · ajustada automaticamente para 256×256 px.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleAvatarUpload(e)}
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-accent/45 bg-accent-soft px-3 text-xs font-semibold text-accent-ink transition hover:bg-accent hover:text-on-accent disabled:opacity-50 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              {avatarUrl ? "Trocar foto" : "Enviar foto"}
            </button>
            {avatarUrl && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => void handleAvatarRemove()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-input px-3 text-xs font-medium text-ink-muted transition hover:border-danger-border hover:bg-danger-bg hover:text-danger-ink disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remover
              </button>
            )}
          </div>
        </div>

        {avatarError && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {avatarError}
          </div>
        )}

        <form onSubmit={handleSavePerfil} className="space-y-4">
          {perfilError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {perfilError}
            </div>
          )}
          {perfilSaved && (
            <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success-ink">
              <Check className="h-4 w-4 shrink-0" />
              Dados do perfil atualizados com sucesso.
            </div>
          )}
          {migrationAviso && (
            <div className="rounded-xl border border-warning-border bg-warning-bg/75 px-3.5 py-2.5 text-xs text-warning-ink">
              Nome salvo! Para ativar o salvamento de foto e WhatsApp pessoal, execute a migration{" "}
              <strong className="font-mono">0011_perfil_conta.sql</strong> no SQL Editor do Supabase.
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="conta-nome"
              className="block text-sm font-medium text-ink"
            >
              Nome de exibição
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="conta-nome"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  setPerfilSaved(false);
                }}
                placeholder="Seu nome"
                className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-10 pr-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
            <p className="text-[11px] text-ink-muted">
              Aparece na sidebar, nas iniciais do avatar{isDono ? "" : ", na agenda e nas comissões"}.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="conta-whatsapp"
                className="block text-sm font-medium text-ink"
              >
                WhatsApp pessoal{" "}
                <span className="font-normal text-ink-muted">(opcional)</span>
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="conta-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(formatPhoneBR(e.target.value));
                    setPerfilSaved(false);
                  }}
                  placeholder="(11) 99999-9999"
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-10 pr-3.5 text-sm tabular-nums text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="conta-email"
                className="block text-sm font-medium text-ink"
              >
                E-mail da conta
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="conta-email"
                  type="email"
                  readOnly
                  disabled
                  value={currentEmail}
                  className="h-11 w-full rounded-xl border border-border-subtle bg-surface-muted/70 pl-10 pr-3.5 text-sm text-ink-muted cursor-not-allowed"
                />
              </div>
              <p className="text-[11px] text-ink-muted">
                Usado para login. Para trocar, use <strong className="text-ink">Alterar e-mail</strong> abaixo.
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingPerfil}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {savingPerfil && <Loader2 className="h-4 w-4 animate-spin" />}
              {savingPerfil ? "Salvando..." : "Salvar perfil"}
            </button>
          </div>
        </form>
      </section>

      {/* Card 2 (Barbeiro): Meu horário de almoço */}
      {temBarbeiro && <MeuAlmocoCard />}

      {/* Card 3: Aparência */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent-soft text-accent-ink">
            <Palette className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Aparência</h2>
            <p className="text-xs text-ink-muted">
              Alterne entre o modo escuro e o modo claro quando preferir.
            </p>
          </div>
        </div>
        <ThemeToggle />
      </section>

      {/* Card: Alterar e-mail de login */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface-muted text-ink">
            <Mail className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Alterar e-mail de login</h2>
            <p className="text-xs text-ink-muted">
              Por segurança, confirme sua senha atual para trocar o e-mail de acesso.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangeEmail} className="space-y-4">
          {emailError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {emailError}
            </div>
          )}
          {emailSaved && (
            <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success-ink">
              <Check className="h-4 w-4 shrink-0" />
              E-mail atualizado! Use <strong>{currentEmail}</strong> no próximo login.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="novo-email"
                className="block text-sm font-medium text-ink"
              >
                Novo e-mail
              </label>
              <input
                id="novo-email"
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value);
                  setEmailSaved(false);
                }}
                placeholder="novo@email.com"
                className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="senha-confirmar-email"
                className="block text-sm font-medium text-ink"
              >
                Senha atual
              </label>
              <div className="relative">
                <input
                  id="senha-confirmar-email"
                  type={showEmailPwd ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={emailPassword}
                  onChange={(e) => {
                    setEmailPassword(e.target.value);
                    setEmailSaved(false);
                  }}
                  placeholder="Digite sua senha atual"
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-3.5 pr-10 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
                <button
                  type="button"
                  onClick={() => setShowEmailPwd((v) => !v)}
                  aria-label={showEmailPwd ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  {showEmailPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingEmail || !newEmail || !emailPassword}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-solid px-5 text-xs font-bold text-on-solid transition hover:bg-solid-hover disabled:opacity-50 cursor-pointer"
            >
              {savingEmail && <Loader2 className="h-4 w-4 animate-spin" />}
              {savingEmail ? "Atualizando..." : "Atualizar e-mail"}
            </button>
          </div>
        </form>
      </section>

      {/* Card 3: Alterar senha */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface-muted text-ink">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Alterar senha</h2>
            <p className="text-xs text-ink-muted">
              Use pelo menos 8 caracteres. Sua nova senha vale no próximo login.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4">
          {pwdError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {pwdError}
            </div>
          )}
          {pwdSaved && (
            <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success-ink">
              <Check className="h-4 w-4 shrink-0" />
              Senha alterada com sucesso!
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="nova-senha"
                className="block text-sm font-medium text-ink"
              >
                Nova senha
              </label>
              <div className="relative">
                <input
                  id="nova-senha"
                  type={showNewPwd ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPwdSaved(false);
                  }}
                  placeholder="Mínimo 8 caracteres"
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-3.5 pr-10 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((v) => !v)}
                  aria-label={showNewPwd ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  {showNewPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirmar-senha"
                className="block text-sm font-medium text-ink"
              >
                Confirmar nova senha
              </label>
              <div className="relative">
                <input
                  id="confirmar-senha"
                  type={showConfirmPwd ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPwdSaved(false);
                  }}
                  placeholder="Repita a nova senha"
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-3.5 pr-10 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPwd((v) => !v)}
                  aria-label={
                    showConfirmPwd ? "Ocultar senha" : "Mostrar senha"
                  }
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                >
                  {showConfirmPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingPwd || !newPassword || !confirmPassword}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-solid px-5 text-xs font-bold text-on-solid transition hover:bg-solid-hover disabled:opacity-50 cursor-pointer"
            >
              {savingPwd && <Loader2 className="h-4 w-4 animate-spin" />}
              {savingPwd ? "Atualizando..." : "Atualizar senha"}
            </button>
          </div>
        </form>
      </section>

      {temBarbeiro && <MinhasFotosCard />}

      {isDono && (
        <>
          <MfaCard />
          <AdminPinCard />
        </>
      )}
    </div>
  );
}
