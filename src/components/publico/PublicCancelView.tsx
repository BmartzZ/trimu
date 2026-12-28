"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarX2, Check, Loader2 } from "lucide-react";
import { formatBRL } from "@/lib/money";
import { MOTIVOS_CANCELAMENTO } from "@/lib/constants";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import type { StatusAgendamento } from "@/types/database";

interface CancelViewProps {
  slug: string;
  token: string;
  barbeariaNome: string;
  logoUrl?: string | null;
  servicoNome: string;
  precoCentavos: number;
  barbeiroNome: string;
  primeiroNomeCliente: string;
  dataLabel: string;
  horaLabel: string;
  initialStatus: StatusAgendamento;
}

export function PublicCancelView(props: CancelViewProps) {
  const [status, setStatus] = useState<StatusAgendamento>(props.initialStatus);
  const [motivo, setMotivo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/public/${encodeURIComponent(props.slug)}/cancelar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: props.token, motivo }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível cancelar.");
        return;
      }
      setStatus("cancelado");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cancelar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      <header className="border-b border-border-subtle/80 bg-surface md:bg-surface/85 md:backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-4">
          <TrimuLogo
            size={36}
            showWordmark
            subtitle={props.barbeariaNome}
            logoUrl={props.logoUrl}
          />
          <ThemeToggle compact />
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-10">
        <div className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-calm space-y-5">
          {status === "cancelado" ? (
            <div className="text-center space-y-3 py-2">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-success-bg text-success-ink">
                <Check className="h-7 w-7" />
              </span>
              <h1 className="text-xl font-bold text-ink">Agendamento cancelado</h1>
              <p className="text-sm text-ink-muted">
                Obrigado por avisar, {props.primeiroNomeCliente}. O horário já foi liberado na agenda.
              </p>
              <Link
                href={`/${props.slug}`}
                className="mt-4 inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-bold text-on-accent hover:bg-accent-hover transition"
              >
                Agendar novo horário
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center space-y-2">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-bg text-danger-ink">
                  <CalendarX2 className="h-6 w-6" />
                </span>
                <h1 className="text-xl font-bold text-ink">
                  Gerenciar seu agendamento
                </h1>
                <p className="text-sm text-ink-muted">
                  Olá, {props.primeiroNomeCliente}. Confira os dados abaixo.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-4 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Serviço</span>
                  <span className="font-semibold text-ink">{props.servicoNome}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Profissional</span>
                  <span className="font-semibold text-ink">{props.barbeiroNome}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Data e hora</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {props.dataLabel} às {props.horaLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-border-subtle pt-2">
                  <span className="text-ink-muted">Valor</span>
                  <span className="font-bold tabular-nums text-ink">
                    {formatBRL(props.precoCentavos)}
                  </span>
                </div>
              </div>

              {status === "agendado" ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Motivo (opcional)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {MOTIVOS_CANCELAMENTO.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMotivo(motivo === m ? "" : m)}
                          className={`h-9 rounded-lg border px-3 text-xs font-medium transition cursor-pointer ${
                            motivo === m
                              ? "border-accent bg-accent-soft text-accent-ink"
                              : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleCancel}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-danger-border bg-danger-bg text-sm font-semibold text-danger-ink transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Confirmar cancelamento
                  </button>

                  <Link
                    href={`/${props.slug}`}
                    className="block text-center text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    Voltar para a página da barbearia
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 text-center text-sm text-ink-muted">
                  Este atendimento já foi encerrado ({status === "concluido" ? "concluído" : "falta registrada"}) e não pode mais ser cancelado por aqui.
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
