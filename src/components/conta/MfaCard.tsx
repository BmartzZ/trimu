"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface FactorInfo {
  id: string;
  status: string;
  friendly_name?: string;
}

export function MfaCard() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [factors, setFactors] = useState<FactorInfo[]>([]);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [qrCodeSvg, setQrCodeSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.auth.mfa
      .listFactors()
      .then(({ data, error: err }) => {
        if (!active || err) return;
        const totp = (data?.totp ?? []) as FactorInfo[];
        setFactors(totp.filter((f) => f.status === "verified"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const ativo = factors.length > 0;

  async function iniciarAtivacao() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Trimmu Admin",
      });
      if (err || !data) {
        setError(err?.message ?? "Não foi possível iniciar o 2FA agora.");
        return;
      }
      setEnrollingId(data.id);
      setQrCodeSvg(data.totp.qr_code);
      setSecret(data.totp.secret);
      setVerifyCode("");
    } catch {
      setError("Erro ao conectar com o serviço de autenticação.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmarCodigo(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollingId || verifyCode.trim().length !== 6) {
      setError("Digite o código de 6 dígitos do aplicativo autenticador.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollingId,
        code: verifyCode.trim(),
      });
      if (err) {
        setError("Código inválido ou expirado. Tente novamente.");
        return;
      }
      setFactors([{ id: enrollingId, status: "verified", friendly_name: "Trimmu Admin" }]);
      setEnrollingId(null);
      setQrCodeSvg(null);
      setSecret(null);
      setVerifyCode("");
      setSuccess("Verificação em duas etapas (2FA) ativada com sucesso!");
    } catch {
      setError("Não foi possível validar o código.");
    } finally {
      setBusy(false);
    }
  }

  async function desativar2FA(factorId: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.mfa.unenroll({ factorId });
      if (err) {
        setError(err.message ?? "Não foi possível desativar o 2FA.");
        return;
      }
      setFactors((prev) => prev.filter((f) => f.id !== factorId));
      setSuccess("Verificação em duas etapas desativada.");
    } catch {
      setError("Erro ao desativar o 2FA.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              ativo
                ? "bg-success-bg text-success-ink"
                : "bg-accent-soft text-accent-ink"
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">
              Verificação em duas etapas (2FA)
            </h2>
            <p className="text-xs text-ink-muted">
              Proteção extra com aplicativo autenticador (Google Authenticator, Authy ou 1Password).
            </p>
          </div>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            ativo
              ? "border-success-border bg-success-bg text-success-ink"
              : "border-border-subtle bg-surface-muted text-ink-muted"
          }`}
        >
          {loading ? "..." : ativo ? "Ativo" : "Desativado"}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs text-success-ink">
          <Check className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {!loading && ativo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/50 p-3.5 text-xs">
          <p className="text-ink-muted">
            Sua conta de administrador está protegida por código temporário de 6 dígitos. Caso perca o celular, fale com o suporte para redefinição segura.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void desativar2FA(factors[0].id)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 font-semibold text-danger-ink hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldOff className="h-3.5 w-3.5" />
            )}
            Desativar 2FA
          </button>
        </div>
      )}

      {!loading && !ativo && !enrollingId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/50 p-3.5 text-xs">
          <p className="text-ink-muted">
            Recomendado para contas de Dono/Admin. Leva menos de 1 minuto para ativar.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void iniciarAtivacao()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Ativar 2FA
          </button>
        </div>
      )}

      {enrollingId && qrCodeSvg && (
        <form onSubmit={confirmarCodigo} className="space-y-4 rounded-xl border border-accent/35 bg-canvas/50 p-4">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="rounded-xl border border-border-subtle bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrCodeSvg}
                alt="QR Code para configurar 2FA"
                className="h-36 w-36"
              />
            </div>
            <div className="space-y-2 text-xs text-ink-muted">
              <p className="font-semibold text-ink">
                1. Escaneie o QR Code no seu aplicativo autenticador
              </p>
              <p>
                Ou digite a chave manualmente:
              </p>
              {secret && (
                <p className="break-all rounded-lg border border-border-subtle bg-input px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink select-all">
                  {secret}
                </p>
              )}
              <p className="pt-1 font-semibold text-ink">
                2. Informe o código de 6 dígitos gerado:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="h-10 w-32 rounded-lg border border-border-subtle bg-input px-3 text-center font-mono text-sm font-bold tracking-widest text-ink focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || verifyCode.length !== 6}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirmar
                </button>
              </div>
              <p className="text-[11px] opacity-80">
                Dica de recuperação: guarde sua chave manual acima em local seguro (cofre de senhas) caso troque de celular.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setEnrollingId(null);
              setQrCodeSvg(null);
              setSecret(null);
            }}
            className="text-xs font-medium text-ink-muted hover:text-ink underline cursor-pointer"
          >
            Cancelar configuração
          </button>
        </form>
      )}
    </section>
  );
}
