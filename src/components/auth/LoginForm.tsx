"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInError) {
        const msg = signInError.message.toLowerCase();
        if (msg.includes("invalid login") || msg.includes("invalid credentials")) {
          setError("E-mail ou senha incorretos. Confira seus dados e tente novamente.");
        } else if (msg.includes("email not confirmed")) {
          setError("Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.");
        } else if (msg.includes("too many requests") || msg.includes("rate limit")) {
          setError("Muitas tentativas seguidas. Aguarde um minuto e tente novamente.");
        } else {
          setError("Não foi possível entrar agora. Tente novamente em instantes.");
        }
        return;
      }

      // Registra o login no histórico de Auditoria sem atrasar a navegação
      void fetch("/api/auth/login-audit", {
        method: "POST",
        keepalive: true,
      }).catch(() => {});

      const safeNext =
        nextPath && nextPath.startsWith("/app") ? nextPath : "/app";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Sem conexão com o servidor. Verifique sua internet e tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/redefinir-senha`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      );
      if (resetErr) {
        setError("Não foi possível enviar o link agora. Tente novamente em instantes.");
        return;
      }
      setResetSent(true);
    } catch {
      setError("Erro ao solicitar recuperação de senha.");
    } finally {
      setLoading(false);
    }
  }

  if (forgotMode) {
    return (
      <form onSubmit={handleReset} className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setForgotMode(false);
            setResetSent(false);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar ao login
        </button>

        {resetSent ? (
          <div className="space-y-2 rounded-xl border border-success-border bg-success-bg p-4 text-xs text-success-ink">
            <p className="flex items-center gap-1.5 font-bold">
              <Check className="h-4 w-4" />
              Solicitação enviada!
            </p>
            <p className="leading-relaxed">
              Se <strong>{email}</strong> estiver cadastrado, você receberá um
              link para criar uma nova senha em alguns minutos. Confira também
              a caixa de spam.
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-ink-muted">
              Informe o e-mail da sua conta para receber um link seguro de
              redefinição de senha.
            </p>
            {error && (
              <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
                {error}
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="reset-email" className="block text-sm font-medium text-ink">
                E-mail
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                disabled={disabled || loading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="h-12 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
              />
            </div>
            <button
              type="submit"
              disabled={disabled || loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Enviar link de recuperação
            </button>
          </>
        )}
      </form>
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
        <label htmlFor="email" className="block text-sm font-medium text-ink">
          E-mail
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          disabled={disabled || loading}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="seu@email.com"
          className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="password" className="block text-sm font-medium text-ink">
            Senha
          </label>
          <button
            type="button"
            onClick={() => {
              setForgotMode(true);
              setError(null);
            }}
            className="text-xs font-medium text-accent-ink hover:underline cursor-pointer"
          >
            Esqueci minha senha
          </button>
        </div>
        <div className="relative">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            minLength={6}
            disabled={disabled || loading}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="h-12 w-full rounded-xl border border-border-subtle bg-surface pl-3.5 pr-11 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            title={showPassword ? "Ocultar senha" : "Mostrar senha"}
            className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={disabled || loading}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-solid px-4 text-sm font-semibold text-on-solid transition hover:bg-solid-hover disabled:opacity-60 cursor-pointer"
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {loading ? "Entrando..." : "Entrar no Trimmu"}
      </button>
    </form>
  );
}
