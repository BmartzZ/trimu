"use client";

import { CalendarX2, MessageCircle, X } from "lucide-react";
import { formatBRL } from "@/lib/money";
import { formatDateShortPt, formatTimeInTz } from "@/lib/slots";
import { buildWhatsAppUrl } from "@/lib/phone";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { AgendamentoItem, Barbeiro } from "@/types/database";

export function ModalCancelados({
  open,
  onClose,
  cancelados,
  barbeiroMap,
  timeZone,
  periodoLabel,
  onSelectAgendamento,
}: {
  open: boolean;
  onClose: () => void;
  cancelados: AgendamentoItem[];
  barbeiroMap: Map<string, Barbeiro>;
  timeZone: string;
  periodoLabel: string;
  onSelectAgendamento: (ag: AgendamentoItem) => void;
}) {
  useEscapeKey(open, onClose);
  if (!open) return null;

  const totalPerdido = cancelados.reduce(
    (acc, a) => acc + a.preco_servico_centavos,
    0
  );

  function getLocalDateStr(iso: string) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Agendamentos cancelados"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-danger-bg text-danger-ink">
                <CalendarX2 className="h-4 w-4" />
              </span>
              <h3 className="text-lg font-bold text-ink">
                Agendamentos cancelados
              </h3>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {periodoLabel} · {cancelados.length}{" "}
              {cancelados.length === 1 ? "cancelamento" : "cancelamentos"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Resumo rápido de valor */}
        {cancelados.length > 0 && (
          <div className="border-b border-border-subtle bg-danger-bg/50 px-5 py-3 flex items-center justify-between text-xs">
            <span className="font-medium text-danger-ink">
              Valor total cancelado no período
            </span>
            <span className="text-sm font-bold tabular-nums text-danger-ink">
              {formatBRL(totalPerdido)}
            </span>
          </div>
        )}

        {/* Lista */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {cancelados.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 py-10 text-center">
              <p className="text-sm font-medium text-ink">
                Nenhum cancelamento neste período
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Quando um cliente ou a equipe cancelar um horário, ele aparece aqui para análise.
              </p>
            </div>
          ) : (
            cancelados.map((ag) => {
              const barb = barbeiroMap.get(ag.barbeiro_id);
              const hora = formatTimeInTz(ag.inicio, timeZone);
              const dataCurta = formatDateShortPt(getLocalDateStr(ag.inicio), timeZone);
              const quemCancelou =
                ag.cancelado_por === "cliente"
                  ? "Cliente"
                  : ag.cancelado_por === "barbeiro"
                    ? "Barbeiro"
                    : ag.cancelado_por === "dono"
                      ? "Dono"
                      : "—";

              return (
                <div
                  key={ag.id}
                  className="rounded-xl border border-border-subtle bg-canvas/60 p-3.5 transition hover:border-danger-border"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectAgendamento(ag);
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold tabular-nums text-ink">
                          {dataCurta} · {hora}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: barb?.cor_agenda }}
                          />
                          {barb?.apelido || barb?.nome || "—"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-bold text-ink">
                        {ag.cliente?.nome ?? "Cliente"}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {ag.servico_nome_snapshot}
                      </p>
                    </button>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="text-sm font-bold tabular-nums text-danger-ink">
                        {formatBRL(ag.preco_servico_centavos)}
                      </span>
                      {ag.cliente?.telefone_whatsapp && (
                        <a
                          href={buildWhatsAppUrl(
                            ag.cliente.telefone_whatsapp,
                            `Olá ${ag.cliente.nome.split(" ")[0]}! Vi que você precisou cancelar seu horário de ${dataCurta} às ${hora}. Quer remarcar?`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-success-border bg-success-bg px-2 text-[11px] font-medium text-success-ink hover:opacity-90"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Remarcar
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border-subtle/70 pt-2 text-[11px] text-ink-muted">
                    <span>
                      Cancelado por: <strong className="text-ink">{quemCancelou}</strong>
                    </span>
                    {ag.motivo_cancelamento && (
                      <span>
                        Motivo: <strong className="text-ink">{ag.motivo_cancelamento}</strong>
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
