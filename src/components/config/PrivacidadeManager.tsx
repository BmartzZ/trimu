"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Check,
  DollarSign,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Switch } from "@/components/ui/Switch";

interface PrivacidadeManagerProps {
  initialCompartilhar: boolean;
  initialUpdatedAt: string | null;
  timeZone: string;
}

function formatUpdatedAt(iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

export function PrivacidadeManager({
  initialCompartilhar,
  initialUpdatedAt,
  timeZone,
}: PrivacidadeManagerProps) {
  const [compartilhar, setCompartilhar] = useState(initialCompartilhar);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleToggle(next: boolean) {
    const prev = compartilhar;
    setCompartilhar(next);
    setSaving(true);
    setSaved(false);
    setError(null);

    try {
      const res = await fetch("/api/config/privacidade", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ compartilhar_faturamento: next }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCompartilhar(prev);
        setError(json.error ?? "Não foi possível salvar sua preferência.");
        return;
      }
      setCompartilhar(Boolean(json.compartilhar_faturamento));
      setUpdatedAt(json.compartilhar_faturamento_updated_at ?? null);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setCompartilhar(prev);
      setError("Sem conexão. Tente novamente em instantes.");
    } finally {
      setSaving(false);
    }
  }

  const formattedDate = formatUpdatedAt(updatedAt, timeZone);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">
                Compartilhamento com a Trimmu
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Veja exatamente o que a equipe da plataforma consegue enxergar.
                Os dados da sua barbearia pertencem sempre a você.
              </p>
            </div>
          </div>

          <Link
            href="/privacidade"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-input px-3 text-xs font-medium text-ink transition hover:bg-surface-muted"
          >
            Política de Privacidade
            <ExternalLink className="h-3.5 w-3.5 text-accent" />
          </Link>
        </div>

        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {error}
          </div>
        )}
        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs text-success-ink">
            <Check className="h-4 w-4 shrink-0" />
            Preferência salva e registrada no histórico de auditoria.
          </div>
        )}

        <div className="space-y-3">
          {/* 1. Totais operacionais (sempre) */}
          <div className="flex items-start justify-between gap-4 rounded-xl border border-border-subtle bg-canvas/60 p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-info-bg text-info-ink">
                <BarChart3 className="h-4 w-4" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink">
                  Métricas de uso e operação
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Volumes agregados e sem identificação de clientes (agendamentos,
                  faltas, cancelamentos, categorias mais vendidas e recursos
                  utilizados) para manter a estabilidade e evoluir a plataforma.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-info-border bg-info-bg px-2.5 py-1 text-[10px] font-semibold text-info-ink">
              Sempre
            </span>
          </div>

          {/* 2. Faturamento em reais (toggle opcional, default false) */}
          <div
            className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition sm:flex-row sm:items-start ${
              compartilhar
                ? "border-accent/45 bg-accent-soft/45"
                : "border-border-subtle bg-canvas/60"
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  compartilhar
                    ? "bg-accent text-on-accent"
                    : "bg-surface-muted text-ink-muted"
                }`}
              >
                <DollarSign className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-ink">
                    Comparativos de mercado e acompanhamento
                  </p>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      compartilhar
                        ? "border-accent/40 bg-accent-soft text-accent-ink"
                        : "border-border-subtle bg-surface-muted text-ink-muted"
                    }`}
                  >
                    {compartilhar ? "Ativo" : "Desligado"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Opcional. Permite que a Trimmu visualize apenas os{" "}
                  <strong className="font-medium text-ink">
                    totais de faturamento em reais (R$)
                  </strong>{" "}
                  para oferecer comparativos do setor, alertas de desempenho e
                  recomendações de crescimento sob medida. Se desligar, os
                  valores deixam de ficar visíveis imediatamente — inclusive os
                  registros antigos.
                </p>
                {formattedDate && (
                  <p className="pt-0.5 text-[11px] text-ink-muted/90">
                    Última alteração registrada em{" "}
                    <strong className="font-medium text-ink">
                      {formattedDate}
                    </strong>
                    .
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 self-end sm:self-start sm:pt-1">
              {saving && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              )}
              <Switch
                checked={compartilhar}
                disabled={saving}
                onChange={handleToggle}
                label="Ativar comparativos e insights financeiros (faturamento em reais)"
              />
            </div>
          </div>

          {/* 3. Dados de clientes (nunca) */}
          <div className="flex items-start justify-between gap-4 rounded-xl border border-border-subtle bg-canvas/60 p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success-bg text-success-ink">
                <Lock className="h-4 w-4" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink">
                  Dados pessoais dos seus clientes
                </p>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Nome, WhatsApp, e-mail e histórico individual ficam
                  estritamente isolados na sua conta e nunca são compartilhados
                  com a Trimmu ou terceiros.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-success-border bg-success-bg px-2.5 py-1 text-[10px] font-semibold text-success-ink">
              Nunca
            </span>
          </div>
        </div>
      </div>

      {/* Exportação completa de dados (S13) */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-ink">
            Exportar todos os meus dados
          </h3>
          <p className="text-xs leading-relaxed text-ink-muted">
            Os dados da sua barbearia pertencem exclusivamente a você. Baixe uma
            cópia completa (clientes, serviços, produtos, barbeiros, agendamentos,
            pagamentos, clube, custos fixos e auditoria) sempre que precisar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              const a = document.createElement("a");
              a.href = "/api/config/exportar-dados?formato=xlsx";
              a.click();
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent transition hover:bg-accent-hover cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Baixar Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              const a = document.createElement("a");
              a.href = "/api/config/exportar-dados?formato=json";
              a.click();
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-input px-4 text-xs font-semibold text-ink transition hover:bg-surface-muted cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Baixar Backup Completo (.json)
          </button>
        </div>
      </div>

      {/* Resumo LGPD */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-2">
        <h3 className="text-sm font-bold text-ink">
          Seus dados pertencem à barbearia
        </h3>
        <p className="text-xs leading-relaxed text-ink-muted">
          Toda alteração nesta tela fica registrada no log de auditoria da sua
          barbearia com data, hora e responsável. Somente o perfil{" "}
          <strong className="text-ink">Dono</strong> pode ligar ou desligar o
          compartilhamento de faturamento ou exportar os dados completos.
        </p>
      </div>
    </div>
  );
}
