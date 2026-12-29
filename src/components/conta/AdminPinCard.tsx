"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldAlert,
} from "lucide-react";

export function AdminPinCard() {
  const [configurado, setConfigurado] = useState<boolean | null>(null);
  const [bloqueadoAte, setBloqueadoAte] = useState<string | null>(null);
  const [bloqueioMin, setBloqueioMin] = useState(15);
  const [migrationPendente, setMigrationPendente] = useState(false);

  const [pin, setPin] = useState("");
  const [confirmarPin, setConfirmarPin] = useState("");
  const [senhaAtual, setSenhaAtual] = useState("");
  const [showSenha, setShowSenha] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/conta/pin", { signal: controller.signal })
      .then((r) => r.json())
      .then((json) => {
        setConfigurado(Boolean(json.configurado));
        setBloqueadoAte(json.bloqueadoAte ?? null);
        setBloqueioMin(Number(json.bloqueioMin) || 15);
        setMigrationPendente(Boolean(json.migrationPendente));
      })
      .catch(() => {
        if (!controller.signal.aborted) setConfigurado(false);
      });
    return () => controller.abort();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (!/^\d{4}$/.test(pin)) {
      setError("Informe um PIN numérico de exatamente 4 dígitos.");
      return;
    }
    if (pin !== confirmarPin) {
      setError("Os dois campos do PIN não coincidem.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/conta/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, confirmarPin, senhaAtual }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar o PIN.");
        return;
      }
      setConfigurado(true);
      setBloqueadoAte(null);
      setPin("");
      setConfirmarPin("");
      setSenhaAtual("");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("Sem conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">
              PIN de segurança (4 dígitos)
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
              Exigido para reabrir ou alterar comandas já fechadas. Armazenado
              criptografado (scrypt) e bloqueado por{" "}
              <strong>{bloqueioMin} min</strong> após 5 erros seguidos.
            </p>
          </div>
        </div>
        {configurado !== null && (
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              bloqueadoAte
                ? "border-danger-border bg-danger-bg text-danger-ink"
                : configurado
                  ? "border-success-border bg-success-bg text-success-ink"
                  : "border-warning-border bg-warning-bg text-warning-ink"
            }`}
          >
            {bloqueadoAte
              ? "Bloqueado"
              : configurado
                ? "Ativo"
                : "Não configurado"}
          </span>
        )}
      </div>

      {migrationPendente && (
        <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Execute a migration{" "}
            <strong className="font-mono">
              0016_prompt5_seguranca_taxas.sql
            </strong>{" "}
            no SQL Editor do Supabase para ativar o PIN.
          </p>
        </div>
      )}

      {bloqueadoAte && (
        <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            PIN temporariamente bloqueado após 5 tentativas incorretas. Você pode
            redefinir agora confirmando sua senha atual.
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          {error}
        </div>
      )}

      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs text-success-ink">
          <Check className="h-4 w-4 shrink-0" />
          PIN salvo com sucesso (protegido por criptografia).
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="admin-pin" className="block text-xs font-medium text-ink">
              {configurado ? "Novo PIN (4 números)" : "Criar PIN (4 números)"}
            </label>
            <input
              id="admin-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              autoComplete="off"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="••••"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tracking-[0.4em] tabular-nums focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="admin-pin-confirm" className="block text-xs font-medium text-ink">
              Confirmar PIN
            </label>
            <input
              id="admin-pin-confirm"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              autoComplete="off"
              value={confirmarPin}
              onChange={(e) =>
                setConfirmarPin(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              placeholder="••••"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tracking-[0.4em] tabular-nums focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="admin-pin-senha" className="block text-xs font-medium text-ink">
            Sua senha atual (confirmação de identidade)
          </label>
          <div className="relative">
            <input
              id="admin-pin-senha"
              type={showSenha ? "text" : "password"}
              required
              autoComplete="current-password"
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              placeholder="Digite sua senha de login"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input pl-3.5 pr-11 text-sm focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowSenha((v) => !v)}
              aria-label={showSenha ? "Ocultar senha" : "Mostrar senha"}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              {showSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || migrationPendente}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {configurado ? "Atualizar PIN" : "Ativar PIN"}
          </button>
        </div>
      </form>
    </section>
  );
}
