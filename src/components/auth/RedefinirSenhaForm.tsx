"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function RedefinirSenhaForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get("code");

  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function init() {
      try {
        if (code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr && active) {
            setError("Link de recuperação inválido ou expirado. Peça um novo.");
            setHasSession(false);
            setChecking(false);
            return;
          }
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        setHasSession(Boolean(user));
        setChecking(false);
      } catch {
        if (!active) return;
        setError("Não foi possível validar o link de recuperação.");
        setChecking(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [code]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("A nova senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas digitadas não coincidem.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) {
        setError(updErr.message || "Não foi possível atualizar a senha.");
        return;
      }
      setDone(true);
      setTimeout(() => {
        router.push("/app");
        router.refresh();
      }, 1500);
    } catch {
      setError("Erro ao salvar nova senha.");
    } finally {
      setSaving(false);
    }
  }

  if (checking) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-accent" />
        Validando link...
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-3 py-4 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success-bg text-success-ink">
          <Check className="h-6 w-6" />
        </span>
        <p className="text-base font-bold text-ink">Senha atualizada!</p>
        <p className="text-xs text-ink-muted">Redirecionando para o painel...</p>
      </div>
    );
  }

  if (!hasSession) {
    return (
      <div className="space-y-4 text-center">
        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {error}
          </div>
        )}
        <p className="text-sm text-ink-muted">
          Abra o link recebido no seu e-mail ou solicite uma nova recuperação na tela de login.
        </p>
        <Link
          href="/login"
          className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-bold text-on-accent hover:bg-accent-hover transition"
        >
          Voltar para o login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="novaSenha" className="block text-sm font-medium text-ink">
          Nova senha
        </label>
        <input
          id="novaSenha"
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 6 caracteres"
          className="h-12 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirmSenha" className="block text-sm font-medium text-ink">
          Confirmar nova senha
        </label>
        <input
          id="confirmSenha"
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repita a nova senha"
          className="h-12 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
      </div>

      <button
        type="submit"
        disabled={saving}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        Salvar nova senha
      </button>
    </form>
  );
}
