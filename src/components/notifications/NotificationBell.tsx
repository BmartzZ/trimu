"use client";

import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarPlus,
  CalendarX2,
  CheckCheck,
  Loader2,
  Wallet,
  X,
} from "lucide-react";
import { formatBadgeCount, formatRelativeTimePt } from "@/lib/notifications";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { NotificacaoItem } from "@/types/database";

export function NotificationBell({
  open,
  onToggle,
  onClose,
  notificacoes,
  unreadTotal,
  loading,
  migrationPendente,
  onMarkRead,
  onMarkAllRead,
  compact = false,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  notificacoes: NotificacaoItem[];
  unreadTotal: number;
  loading: boolean;
  migrationPendente: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  compact?: boolean;
}) {
  const router = useRouter();
  useEscapeKey(open, onClose);

  const badge = formatBadgeCount(unreadTotal);

  function renderIcon(tipo: NotificacaoItem["tipo"]) {
    if (tipo === "cancelamento") {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-danger-border bg-danger-bg text-danger-ink">
          <CalendarX2 className="h-4 w-4" />
        </span>
      );
    }
    if (tipo === "lembrete_comissao") {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-warning-border bg-warning-bg text-warning-ink">
          <Wallet className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-info-border bg-info-bg text-info-ink">
        <CalendarPlus className="h-4 w-4" />
      </span>
    );
  }

  function handleOpenNotif(n: NotificacaoItem) {
    if (!n.lida) {
      onMarkRead(n.id);
    }
    onClose();
    router.push(n.href);
  }

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-label={
          unreadTotal > 0
            ? `Notificações (${unreadTotal} não lidas)`
            : "Notificações"
        }
        className={`relative inline-flex items-center justify-center rounded-xl border transition active:scale-95 cursor-pointer ${
          compact ? "h-9 w-9" : "h-9 w-full justify-between px-3 text-xs font-semibold"
        } ${
          unreadTotal > 0
            ? "border-[#e5484d]/45 bg-[#e5484d]/10 text-notif-ink hover:bg-[#e5484d]/15"
            : "border-border-subtle bg-input text-ink-muted hover:text-ink hover:bg-surface-muted"
        }`}
      >
        {compact ? (
          <Bell className="h-4 w-4" />
        ) : (
          <span className="flex items-center gap-2">
            <Bell className="h-4 w-4" />
            Notificações
          </span>
        )}
        {unreadTotal > 0 && (
          <span
            className={`${
              compact ? "absolute -right-1.5 -top-1.5" : ""
            } inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold leading-none text-white shadow-sm tabular-nums`}
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-start sm:justify-end sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:mt-14 sm:max-h-[75dvh] sm:w-[390px] sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-bold text-ink">Notificações</h2>
                {unreadTotal > 0 && (
                  <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-[#e5484d] px-1.5 text-[10px] font-bold text-white tabular-nums">
                    {badge}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {unreadTotal > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar notificações"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {migrationPendente ? (
                <div className="rounded-xl border border-warning-border bg-warning-bg px-3.5 py-3 text-xs text-warning-ink">
                  Execute a migration{" "}
                  <strong className="font-mono">0010_notificacoes_e_ciclo.sql</strong>{" "}
                  no SQL Editor do Supabase para ativar as notificações em tempo real.
                </div>
              ) : loading && notificacoes.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  Carregando...
                </div>
              ) : notificacoes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 px-4 py-10 text-center">
                  <Bell className="mx-auto h-6 w-6 text-ink-muted/60" />
                  <p className="mt-2 text-sm font-semibold text-ink">
                    Tudo em dia!
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Novos agendamentos, cancelamentos e lembretes de comissão aparecem aqui.
                  </p>
                </div>
              ) : (
                notificacoes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleOpenNotif(n)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition active:scale-[0.99] cursor-pointer ${
                      n.lida
                        ? "border-border-subtle/70 bg-canvas/40 opacity-75 hover:opacity-100"
                        : "border-[#e5484d]/35 bg-[#e5484d]/[0.06] hover:border-[#e5484d]/55"
                    }`}
                  >
                    {renderIcon(n.tipo)}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 truncate text-xs font-bold text-ink">
                          {!n.lida && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e5484d]" />
                          )}
                          <span className="truncate">{n.titulo}</span>
                        </p>
                        <span className="shrink-0 text-[10px] tabular-nums text-ink-muted">
                          {formatRelativeTimePt(n.created_at)}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-ink-muted">
                        {n.mensagem}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
