"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CalendarClock,
  CalendarX2,
  Check,
  Loader2,
  MessageCircle,
} from "lucide-react";
import { formatBRL } from "@/lib/money";
import { buildWhatsAppUrl } from "@/lib/phone";
import { MOTIVOS_CANCELAMENTO } from "@/lib/constants";
import { podeGerenciarPeloLinkPublico } from "@/lib/scheduling-rules";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import type { StatusAgendamento } from "@/types/database";

interface DateOpt {
  value: string;
  weekday: string;
  dayNum: string;
  monthShort: string;
  isToday: boolean;
}

interface SlotItem {
  hora: string;
  inicioIso: string;
  fimIso: string;
  barbeiroIds: string[];
}

interface CancelViewProps {
  slug: string;
  token: string;
  barbeariaNome: string;
  barbeariaWhatsapp?: string | null;
  logoUrl?: string | null;
  servicoNome: string;
  servicoIds?: string[];
  barbeiroId?: string;
  precoCentavos: number;
  barbeiroNome: string;
  primeiroNomeCliente: string;
  dataLabel: string;
  horaLabel: string;
  inicioIso: string;
  prazoCancelamentoHoras: number;
  dateOptions: DateOpt[];
  initialStatus: StatusAgendamento;
}

export function PublicCancelView(props: CancelViewProps) {
  const [status, setStatus] = useState<StatusAgendamento>(props.initialStatus);
  const [dataLabel, setDataLabel] = useState(props.dataLabel);
  const [horaLabel, setHoraLabel] = useState(props.horaLabel);
  const [inicioIso, setInicioIso] = useState(props.inicioIso);
  const [motivo, setMotivo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rescheduleSuccess, setRescheduleSuccess] = useState(false);

  // C4: Estado do seletor de remarcação
  const [remarcando, setRemarcando] = useState(false);
  const [novaData, setNovaData] = useState(props.dateOptions[0]?.value ?? "");
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [closedDates, setClosedDates] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);

  const prazoCheck = podeGerenciarPeloLinkPublico({
    inicioIso,
    prazoCancelamentoHoras: props.prazoCancelamentoHoras,
  });

  useEffect(() => {
    if (!remarcando || !novaData || !props.servicoIds?.length) return;
    const controller = new AbortController();

    const qs = new URLSearchParams({
      servicoIds: props.servicoIds.join(","),
      barbeiroId: props.barbeiroId || "qualquer",
      data: novaData,
    });

    fetch(`/api/public/${encodeURIComponent(props.slug)}/disponibilidade?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((json) => {
        setSlots((json.slots ?? []) as SlotItem[]);
        setClosedDates((json.closedDates ?? []) as string[]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSlots([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSlots(false);
      });

    return () => controller.abort();
  }, [remarcando, novaData, props.slug, props.servicoIds, props.barbeiroId]);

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

  async function handleRemarcar() {
    if (!selectedSlot) return;
    setLoading(true);
    setError(null);
    setRescheduleSuccess(false);

    try {
      const res = await fetch(
        `/api/public/${encodeURIComponent(props.slug)}/remarcar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: props.token,
            inicioIso: selectedSlot.inicioIso,
            barbeiroId: props.barbeiroId || selectedSlot.barbeiroIds[0] || null,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível remarcar.");
        return;
      }

      const opt = props.dateOptions.find((d) => d.value === novaData);
      setDataLabel(opt ? `${opt.dayNum} ${opt.monthShort}` : novaData);
      setHoraLabel(String(json.hora_local ?? selectedSlot.hora));
      setInicioIso(String(json.inicio ?? selectedSlot.inicioIso));
      setRemarcando(false);
      setSelectedSlot(null);
      setRescheduleSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao remarcar.");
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
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
                  {remarcando ? (
                    <CalendarClock className="h-6 w-6" />
                  ) : (
                    <CalendarX2 className="h-6 w-6" />
                  )}
                </span>
                <h1 className="text-xl font-bold text-ink">
                  {remarcando ? "Remarcar horário" : "Gerenciar seu agendamento"}
                </h1>
                <p className="text-sm text-ink-muted">
                  Olá, {props.primeiroNomeCliente}. Confira os dados abaixo.
                </p>
              </div>

              {rescheduleSuccess && (
                <div className="rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-center text-sm font-medium text-success-ink">
                  Horário remarcado com sucesso!
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-4 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Serviço</span>
                  <span className="text-right font-semibold text-ink">{props.servicoNome}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Profissional</span>
                  <span className="font-semibold text-ink">{props.barbeiroNome}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Data e hora</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {dataLabel} às {horaLabel}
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
                !prazoCheck.permitido ? (
                  <div className="space-y-3 rounded-xl border border-warning-border bg-warning-bg/70 p-4 text-center">
                    <p className="text-sm font-semibold text-warning-ink">
                      Prazo para alterar online encerrado
                    </p>
                    <p className="text-xs text-warning-ink/90">
                      A barbearia exige pelo menos {props.prazoCancelamentoHoras}h de antecedência para cancelar ou remarcar pelo link.
                    </p>
                    {props.barbeariaWhatsapp && (
                      <a
                        href={buildWhatsAppUrl(
                          props.barbeariaWhatsapp,
                          `Olá! Preciso alterar meu agendamento de ${props.servicoNome} (${dataLabel} às ${horaLabel}).`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-success-bg px-4 text-sm font-bold text-success-ink transition hover:opacity-90"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Falar no WhatsApp da barbearia
                      </a>
                    )}
                  </div>
                ) : remarcando ? (
                  <div className="space-y-4">
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                      {props.dateOptions.map((opt) => {
                        const active = novaData === opt.value;
                        const closed = closedDates.includes(opt.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setNovaData(opt.value);
                              setSelectedSlot(null);
                              setLoadingSlots(true);
                            }}
                            className={`flex min-w-16 shrink-0 flex-col items-center rounded-xl border px-2.5 py-2 transition cursor-pointer ${
                              active
                                ? "border-accent bg-accent text-on-accent"
                                : closed
                                  ? "border-border-subtle bg-surface-muted/40 text-ink-muted opacity-65"
                                  : "border-border-subtle bg-input text-ink hover:border-accent/60"
                            }`}
                          >
                            <span className="text-[10px] font-semibold uppercase">
                              {opt.isToday ? "Hoje" : opt.weekday}
                            </span>
                            <span className="mt-0.5 text-base font-bold tabular-nums leading-none">
                              {opt.dayNum}
                            </span>
                            <span className="mt-1 text-[9px] lowercase">
                              {closed ? "Fechado" : opt.monthShort}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {loadingSlots ? (
                      <div className="flex items-center justify-center gap-2 py-6 text-sm text-ink-muted">
                        <Loader2 className="h-4 w-4 animate-spin text-accent" />
                        Buscando horários livres...
                      </div>
                    ) : slots.length === 0 ? (
                      <p className="rounded-xl bg-canvas py-5 text-center text-xs text-ink-muted">
                        Sem horários livres neste dia. Escolha outra data acima.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {slots.map((s) => (
                          <button
                            key={s.inicioIso}
                            type="button"
                            onClick={() => setSelectedSlot(s)}
                            className={`h-10 rounded-xl border text-sm font-semibold tabular-nums transition cursor-pointer ${
                              selectedSlot?.inicioIso === s.inicioIso
                                ? "border-accent bg-accent text-on-accent"
                                : "border-border-subtle bg-input text-ink hover:border-accent"
                            }`}
                          >
                            {s.hora}
                          </button>
                        ))}
                      </div>
                    )}

                    {error && (
                      <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
                        {error}
                      </div>
                    )}

                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRemarcando(false);
                          setError(null);
                        }}
                        className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        disabled={!selectedSlot || loading}
                        onClick={handleRemarcar}
                        className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                      >
                        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                        Confirmar novo horário
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setRescheduleSuccess(false);
                        setSelectedSlot(null);
                        setLoadingSlots(true);
                        setRemarcando(true);
                      }}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent transition hover:bg-accent-hover cursor-pointer"
                    >
                      <CalendarClock className="h-4 w-4" />
                      Remarcar horário
                    </button>

                    <div className="space-y-2 border-t border-border-subtle pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Ou cancelar — motivo (opcional)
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
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-danger-border bg-danger-bg text-sm font-semibold text-danger-ink transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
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
                )
              ) : (
                <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 text-center text-sm text-ink-muted">
                  Este atendimento já foi encerrado ({status === "concluido" ? "concluído" : "falta registrada"}) e não pode mais ser alterado por aqui.
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
