"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  CalendarPlus,
  CalendarX2,
  Check,
  CheckCheck,
  Eye,
  Loader2,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react";
import { formatBadgeCount, formatRelativeTimePt } from "@/lib/notifications";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { NotificacaoItem } from "@/types/database";

type FilterTab = "todas" | "nao_lidas" | "agenda" | "comissoes";

function getCtaLabel(n: NotificacaoItem): string {
  if (n.tipo === "cancelamento") return "Ver cancelados";
  if (n.tipo === "lembrete_comissao") return "Abrir comissões";
  return n.agendamento_id ? "Abrir atendimento" : "Ver na agenda";
}

function getTargetHref(n: NotificacaoItem): string {
  if (
    n.tipo === "novo_agendamento" &&
    n.agendamento_id &&
    !n.href.includes("agendamento=")
  ) {
    const sep = n.href.includes("?") ? "&" : "?";
    return `${n.href}${sep}agendamento=${encodeURIComponent(n.agendamento_id)}`;
  }
  return n.href;
}

export function NotificationBell({
  unreadTotal,
  onClick,
  compact = false,
}: {
  unreadTotal: number;
  onClick: () => void;
  compact?: boolean;
}) {
  const badge = formatBadgeCount(unreadTotal);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        unreadTotal > 0
          ? `Notificações (${unreadTotal} não lidas)`
          : "Notificações"
      }
      className={`relative inline-flex items-center rounded-xl border transition active:scale-95 cursor-pointer ${
        compact
          ? "h-9 w-9 justify-center"
          : "h-9 w-full justify-between gap-3 px-3 text-xs font-semibold"
      } ${
        unreadTotal > 0
          ? "border-[#e5484d]/45 bg-[#e5484d]/10 text-notif-ink hover:bg-[#e5484d]/15"
          : "border-border-subtle bg-input text-ink-muted hover:text-ink hover:bg-surface-muted"
      }`}
    >
      {compact ? (
        <Bell className="h-4 w-4" />
      ) : (
        <span className="flex min-w-0 items-center gap-2.5">
          <Bell className="h-4 w-4 shrink-0" />
          <span className="truncate">Notificações</span>
        </span>
      )}
      {unreadTotal > 0 && (
        <span
          key={badge}
          className={`${
            compact ? "absolute -right-1.5 -top-1.5" : ""
          } animate-trimu-badge inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold leading-none text-white shadow-sm tabular-nums`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

export function NotificationPanel({
  open,
  onClose,
  notificacoes,
  unreadTotal,
  loading,
  migrationPendente,
  onToggleRead,
  onMarkAllRead,
}: {
  open: boolean;
  onClose: () => void;
  notificacoes: NotificacaoItem[];
  unreadTotal: number;
  loading: boolean;
  migrationPendente: boolean;
  onToggleRead: (id: string, lida: boolean) => void;
  onMarkAllRead: () => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<FilterTab>("todas");
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEscapeKey(open, onClose);

  // Mantém o painel montado brevemente para animar saída suave (160ms)
  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => {
        setMounted(true);
        setClosing(false);
      }, 0);
      return () => window.clearTimeout(t);
    }
    if (mounted) {
      const tStart = window.setTimeout(() => setClosing(true), 0);
      const tEnd = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, 170);
      return () => {
        window.clearTimeout(tStart);
        window.clearTimeout(tEnd);
      };
    }
  }, [open, mounted]);

  const badge = formatBadgeCount(unreadTotal);

  const counts = useMemo(() => {
    let naoLidas = 0;
    let agenda = 0;
    let comissoes = 0;
    for (const n of notificacoes) {
      if (!n.lida) naoLidas += 1;
      if (n.area === "agenda") agenda += 1;
      if (n.area === "comissoes") comissoes += 1;
    }
    return { naoLidas, agenda, comissoes };
  }, [notificacoes]);

  const filtradas = useMemo(() => {
    if (tab === "nao_lidas") return notificacoes.filter((n) => !n.lida);
    if (tab === "agenda") return notificacoes.filter((n) => n.area === "agenda");
    if (tab === "comissoes") return notificacoes.filter((n) => n.area === "comissoes");
    return notificacoes;
  }, [notificacoes, tab]);

  function renderIcon(tipo: NotificacaoItem["tipo"]) {
    if (tipo === "cancelamento") {
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-danger-border/80 bg-danger-bg text-danger-ink">
          <CalendarX2 className="h-4 w-4" />
        </span>
      );
    }
    if (tipo === "lembrete_comissao") {
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent-soft text-accent-ink">
          <Wallet className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-info-border/80 bg-info-bg text-info-ink">
        <CalendarPlus className="h-4 w-4" />
      </span>
    );
  }

  function handleOpenNotif(n: NotificacaoItem) {
    if (!n.lida) onToggleRead(n.id, true);
    onClose();
    router.push(getTargetHref(n));
  }

  const portalPanel =
    mounted && typeof document !== "undefined"
      ? createPortal(
          <div
            onClick={onClose}
            className={`fixed inset-0 z-[70] flex items-end justify-center bg-black/55 sm:items-start sm:justify-start sm:p-4 sm:pl-[268px] sm:pt-4 sm:bg-black/35 sm:backdrop-blur-[1px] ${
              closing ? "animate-trimu-backdrop-out" : "animate-trimu-backdrop"
            }`}
          >
            <div
              role="dialog"
              aria-label="Central de notificações"
              onClick={(e) => e.stopPropagation()}
              className={`flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border-strong/80 bg-surface shadow-pop sm:max-h-[min(640px,calc(100dvh-2rem))] sm:w-[420px] sm:rounded-2xl ${
                closing ? "animate-trimu-notif-out" : "animate-trimu-notif-in"
              }`}
            >
              {/* Filete dourado superior */}
              <div className="gold-hairline h-[2px] w-full shrink-0" />

              {/* Puxador mobile (Bottom Sheet estilo iOS) */}
              <div className="flex justify-center pt-2.5 sm:hidden">
                <span className="h-1 w-10 rounded-full bg-border-strong" />
              </div>

              {/* Cabeçalho */}
              <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-3.5 sm:pt-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-accent-soft text-accent">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-[15px] font-bold tracking-tight text-ink">
                        Notificações
                      </h2>
                      {unreadTotal > 0 && (
                        <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e5484d] px-1.5 text-[10px] font-bold leading-none text-white tabular-nums">
                          {badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {unreadTotal > 0
                        ? `${unreadTotal} ${unreadTotal === 1 ? "pendente" : "pendentes"}`
                        : "Tudo em dia"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {unreadTotal > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      title="Marcar todas como lidas"
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink-soft transition hover:border-accent/40 hover:text-ink active:scale-95 cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5 text-accent" />
                      <span>Marcar lidas</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fechar notificações"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-ink-muted transition hover:border-border-subtle hover:bg-surface-muted hover:text-ink active:scale-95 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Abas rápidas estilo Linear / Vercel */}
              {!migrationPendente && notificacoes.length > 0 && (
                <div className="flex items-center gap-1 overflow-x-auto border-b border-border-subtle px-5 pb-2.5">
                  {(
                    [
                      ["todas", "Todas", notificacoes.length],
                      ["nao_lidas", "Não lidas", counts.naoLidas],
                      ["agenda", "Agenda", counts.agenda],
                      ["comissoes", "Comissões", counts.comissoes],
                    ] as const
                  ).map(([key, label, total]) => {
                    const active = tab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTab(key)}
                        className={`inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold transition active:scale-95 cursor-pointer ${
                          active
                            ? "bg-accent-soft text-accent-ink border border-accent/35"
                            : "text-ink-muted hover:bg-surface-muted/70 hover:text-ink border border-transparent"
                        }`}
                      >
                        <span>{label}</span>
                        <span
                          className={`text-[10px] tabular-nums ${
                            active ? "text-accent-ink/90" : "text-ink-muted/75"
                          }`}
                        >
                          {total}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Lista limpa estilo Stripe/Linear (sem caixas pesadas) */}
              <div
                key={tab}
                className="flex-1 overflow-y-auto divide-y divide-border-subtle/60 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                {migrationPendente ? (
                  <div className="p-5">
                    <div className="rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-xs leading-relaxed text-warning-ink">
                      Execute a migration{" "}
                      <strong className="font-mono">
                        0010_notificacoes_e_ciclo.sql
                      </strong>{" "}
                      no SQL Editor do Supabase para ativar as notificações.
                    </div>
                  </div>
                ) : loading && notificacoes.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-14 text-xs text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-accent" />
                    Carregando notificações...
                  </div>
                ) : filtradas.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/25 bg-accent-soft/60 text-accent">
                      <Bell className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-ink">
                      {tab === "nao_lidas"
                        ? "Nenhuma notificação pendente"
                        : "Tudo em dia por aqui"}
                    </p>
                    <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-ink-muted">
                      {tab === "nao_lidas"
                        ? "Você já leu todas as atualizações recentes."
                        : "Avisaremos sobre novos agendamentos, cancelamentos e lembretes de comissão."}
                    </p>
                  </div>
                ) : (
                  filtradas.map((n, idx) => (
                    <div
                      key={n.id}
                      style={{
                        animationDelay: `${Math.min(idx, 6) * 32}ms`,
                      }}
                      className={`animate-trimu-item group relative flex items-start gap-3 px-5 py-3.5 transition-colors ${
                        n.lida
                          ? "hover:bg-surface-muted/35"
                          : "bg-accent-soft/[0.12] hover:bg-accent-soft/[0.2]"
                      }`}
                    >
                      {/* Rail vertical discreto para itens não lidos */}
                      {!n.lida && (
                        <span
                          aria-hidden
                          className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${
                            n.tipo === "cancelamento"
                              ? "bg-[#e5484d]"
                              : n.tipo === "lembrete_comissao"
                                ? "bg-accent"
                                : "bg-info-ink"
                          }`}
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenNotif(n)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer active:opacity-80"
                      >
                        {renderIcon(n.tipo)}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <p
                                className={`text-[13px] leading-snug ${
                                  n.lida
                                    ? "font-semibold text-ink-soft"
                                    : "font-bold text-ink"
                                }`}
                              >
                                {n.titulo}
                              </p>
                              {!n.lida ? (
                                <span className="inline-flex items-center rounded-full bg-[#e5484d]/15 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide text-notif-ink">
                                  Nova
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface-muted/70 px-1.5 py-[1px] text-[9px] font-medium text-ink-muted">
                                  <Eye className="h-2.5 w-2.5" />
                                  Visualizada
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 pt-0.5 text-[10px] font-medium tabular-nums text-ink-muted">
                              {formatRelativeTimePt(n.created_at)}
                            </span>
                          </div>

                          <p className="text-[12px] leading-relaxed text-ink-muted">
                            {n.mensagem}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-ink">
                              {getCtaLabel(n)}
                              <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                            </span>
                            {n.lida && n.lida_em && (
                              <span className="text-[10px] tabular-nums text-ink-muted/80">
                                Vista {formatRelativeTimePt(n.lida_em)}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      {/* Ação rápida: marcar como visualizada ou voltar para não lida */}
                      {!n.lida ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleRead(n.id, true);
                          }}
                          title="Marcar como visualizada"
                          aria-label="Marcar como visualizada"
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-input text-ink-muted transition hover:border-success-border hover:bg-success-bg hover:text-success-ink active:scale-95 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleRead(n.id, false);
                          }}
                          title="Marcar como não lida"
                          aria-label="Marcar como não lida"
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-ink-muted/60 opacity-100 transition hover:border-border-subtle hover:bg-input hover:text-ink active:scale-95 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return portalPanel;
}
