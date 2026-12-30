"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Contact,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  History,
  Image as ImageIcon,
  Landmark,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Package,
  Receipt,
  Scissors,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/dates";
import { SUPPORT_CONFIG } from "@/lib/support-config";
import {
  formatBadgeCount,
  NOTIFICATIONS_EVENT,
} from "@/lib/notifications";
import {
  isLoggingOut,
  markLoggingOut,
  resetLoggingOut,
} from "@/lib/logout-signal";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import {
  NotificationBell,
  NotificationPanel,
} from "@/components/notifications/NotificationBell";
import { emitSessionExpired, SessionGuard } from "@/components/layout/SessionGuard";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type {
  AreaNotificacao,
  NotificacaoItem,
  PapelUsuario,
} from "@/types/database";

interface AppShellProps {
  children: React.ReactNode;
  nomeUsuario: string;
  emailUsuario: string;
  papel: PapelUsuario;
  nomeBarbearia: string;
  slugBarbearia: string;
  logoUrl?: string | null;
  avatarUrl?: string | null;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  notifArea?: AreaNotificacao;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface NotifCounts {
  total: number;
  agenda: number;
  comissoes: number;
}

export function AppShell({
  children,
  nomeUsuario,
  emailUsuario,
  papel,
  nomeBarbearia,
  slugBarbearia,
  logoUrl,
  avatarUrl,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Estado de notificações (leve, sem bloquear navegação SSR)
  const [notifOpen, setNotifOpen] = useState(false);
  const [notificacoes, setNotificacoes] = useState<NotificacaoItem[]>([]);
  const [notifCounts, setNotifCounts] = useState<NotifCounts>({
    total: 0,
    agenda: 0,
    comissoes: 0,
  });
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifMigrationPending, setNotifMigrationPending] = useState(false);
  const lastFetchRef = useRef(0);
  // Evita que um GET em voo sobrescreva uma marcação de leitura recém-feita
  const pendingReadMapRef = useRef<Map<string, boolean>>(new Map());
  const pendingReadAllRef = useRef(false);

  useEscapeKey(mobileMenuOpen, () => setMobileMenuOpen(false));

  const fetchNotificacoes = useCallback(async (force = false, showSpinner = true) => {
    if (isLoggingOut()) return;
    const now = Date.now();
    if (!force && now - lastFetchRef.current < 60_000) return;
    lastFetchRef.current = now;
    if (showSpinner) setNotifLoading(true);
    try {
      const res = await fetch("/api/notificacoes", { cache: "no-store" });
      if (isLoggingOut()) return;
      if (res.status === 401) {
        emitSessionExpired();
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      const rawList = (json.notificacoes ?? []) as NotificacaoItem[];

      const pendingMap = pendingReadMapRef.current;
      const mergedList = rawList.map((n) => {
        if (pendingReadAllRef.current && !n.lida) {
          return { ...n, lida: true, lida_em: n.lida_em ?? new Date().toISOString() };
        }
        if (pendingMap.has(n.id)) {
          const desired = pendingMap.get(n.id)!;
          return {
            ...n,
            lida: desired,
            lida_em: desired ? (n.lida_em ?? new Date().toISOString()) : null,
          };
        }
        return n;
      });

      let agendaUnread = 0;
      let comissoesUnread = 0;
      for (const n of mergedList) {
        if (!n.lida) {
          if (n.area === "agenda") agendaUnread += 1;
          else if (n.area === "comissoes") comissoesUnread += 1;
        }
      }

      const apiCounts = (json.counts ?? {
        total: 0,
        agenda: 0,
        comissoes: 0,
      }) as NotifCounts;
      const hasPending = pendingReadAllRef.current || pendingMap.size > 0;

      setNotificacoes(mergedList);
      setNotifCounts(
        hasPending
          ? {
              total: agendaUnread + comissoesUnread,
              agenda: agendaUnread,
              comissoes: comissoesUnread,
            }
          : apiCounts
      );
      setNotifMigrationPending(Boolean(json.migrationPendente));
    } catch {
      // ignora erro transitório de rede
    } finally {
      if (showSpinner) setNotifLoading(false);
    }
  }, []);

  // Garante estado limpo ao montar logado e carrega ao mudar de rota (sem setState síncrono)
  useEffect(() => {
    resetLoggingOut();
    const timer = window.setTimeout(() => {
      void fetchNotificacoes(false, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, fetchNotificacoes]);

  // Ouve eventos internos + retorno para a aba (throttle de 60s)
  useEffect(() => {
    function onInternalChange() {
      void fetchNotificacoes(true);
    }
    function onVisibility() {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchRef.current > 60_000
      ) {
        void fetchNotificacoes(true);
      }
    }
    window.addEventListener(NOTIFICATIONS_EVENT, onInternalChange);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener(NOTIFICATIONS_EVENT, onInternalChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchNotificacoes]);

  function computeCounts(list: NotificacaoItem[]): NotifCounts {
    let agenda = 0;
    let comissoes = 0;
    for (const n of list) {
      if (!n.lida) {
        if (n.area === "agenda") agenda += 1;
        else if (n.area === "comissoes") comissoes += 1;
      }
    }
    return { total: agenda + comissoes, agenda, comissoes };
  }

  async function handleSetRead(id: string, lida: boolean) {
    const nowIso = lida ? new Date().toISOString() : null;
    pendingReadMapRef.current.set(id, lida);

    setNotificacoes((prev) => {
      const next = prev.map((n) =>
        n.id === id ? { ...n, lida, lida_em: nowIso } : n
      );
      setNotifCounts(computeCounts(next));
      return next;
    });

    try {
      const res = await fetch(`/api/notificacoes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lida }),
        keepalive: true,
      });
      if (!res.ok) {
        pendingReadMapRef.current.delete(id);
        void fetchNotificacoes(true, false);
        return;
      }
      const json = await res.json().catch(() => null);
      pendingReadMapRef.current.delete(id);
      if (json?.notificacao) {
        setNotificacoes((prev) =>
          prev.map((n) =>
            n.id === id
              ? {
                  ...n,
                  lida: Boolean(json.notificacao.lida),
                  lida_em: json.notificacao.lida_em ?? null,
                }
              : n
          )
        );
      }
    } catch {
      pendingReadMapRef.current.delete(id);
      void fetchNotificacoes(true, false);
    }
  }

  async function handleMarkAllRead() {
    const nowIso = new Date().toISOString();
    pendingReadAllRef.current = true;
    setNotificacoes((prev) =>
      prev.map((n) => ({ ...n, lida: true, lida_em: n.lida_em ?? nowIso }))
    );
    setNotifCounts({ total: 0, agenda: 0, comissoes: 0 });
    try {
      const res = await fetch("/api/notificacoes", {
        method: "PATCH",
        keepalive: true,
      });
      pendingReadAllRef.current = false;
      if (!res.ok) {
        void fetchNotificacoes(true, false);
      }
    } catch {
      pendingReadAllRef.current = false;
      void fetchNotificacoes(true, false);
    }
  }

  function getAreaCount(area?: AreaNotificacao): number {
    if (!area) return 0;
    return area === "agenda" ? notifCounts.agenda : notifCounts.comissoes;
  }

  const isDono = papel === "dono";

  const navGroups: NavGroup[] = isDono
    ? [
        {
          title: "Visão geral",
          items: [
            { href: "/app/painel", label: "Painel", icon: LayoutDashboard },
          ],
        },
        {
          title: "Dia a dia",
          items: [
            { href: "/app/hoje", label: "Hoje", icon: CheckCircle2 },
            {
              href: "/app/agenda",
              label: "Agenda",
              icon: CalendarDays,
              notifArea: "agenda",
            },
            { href: "/app/clientes", label: "Clientes", icon: Contact },
          ],
        },
        {
          title: "Financeiro",
          items: [
            {
              href: "/app/comissoes",
              label: "Comissões",
              icon: Wallet,
              notifArea: "comissoes",
            },
            {
              href: "/app/caixa",
              label: "Caixa diário",
              icon: Landmark,
              exact: true,
            },
            {
              href: "/app/vales",
              label: "Vales-presente",
              icon: Gift,
              exact: true,
            },
            {
              href: "/app/config/custos",
              label: "Custos fixos",
              icon: Receipt,
              exact: true,
            },
          ],
        },
        {
          title: "Minha barbearia",
          items: [
            {
              href: "/app/config/barbearia",
              label: "Barbearia",
              icon: Settings,
              exact: true,
            },
            {
              href: "/app/config/horarios",
              label: "Horários",
              icon: Clock,
              exact: true,
            },
            {
              href: "/app/config/servicos",
              label: "Serviços",
              icon: Scissors,
              exact: true,
            },
            {
              href: "/app/config/galeria",
              label: "Página de agendamento",
              icon: ImageIcon,
              exact: true,
            },
            {
              href: "/app/estoque",
              label: "Estoque",
              icon: Package,
              exact: true,
            },
            {
              href: "/app/clube",
              label: "Clube",
              icon: Crown,
              exact: true,
            },
            {
              href: "/app/config/barbeiros",
              label: "Barbeiros",
              icon: Users,
              exact: true,
            },
            {
              href: "/app/config/privacidade",
              label: "Privacidade",
              icon: ShieldCheck,
              exact: true,
            },
            {
              href: "/app/auditoria",
              label: "Auditoria",
              icon: History,
              exact: true,
            },
          ],
        },
      ]
    : [
        {
          title: "Dia a dia",
          items: [
            { href: "/app/hoje", label: "Hoje", icon: CheckCircle2 },
            {
              href: "/app/agenda",
              label: "Agenda",
              icon: CalendarDays,
              notifArea: "agenda",
            },
          ],
        },
        {
          title: "Meus resultados",
          items: [
            {
              href: "/app/comissoes",
              label: "Comissões",
              icon: Wallet,
              notifArea: "comissoes",
            },
            { href: "/app/painel", label: "Painel", icon: LayoutDashboard },
          ],
        },
      ];

  const mobileNavItems: NavItem[] = isDono
    ? [
        { href: "/app/painel", label: "Painel", icon: LayoutDashboard },
        { href: "/app/hoje", label: "Hoje", icon: CheckCircle2 },
        {
          href: "/app/agenda",
          label: "Agenda",
          icon: CalendarDays,
          notifArea: "agenda",
        },
        {
          href: "/app/comissoes",
          label: "Comissões",
          icon: Wallet,
          notifArea: "comissoes",
        },
      ]
    : [
        { href: "/app/hoje", label: "Hoje", icon: CheckCircle2 },
        {
          href: "/app/agenda",
          label: "Agenda",
          icon: CalendarDays,
          notifArea: "agenda",
        },
        {
          href: "/app/comissoes",
          label: "Comissões",
          icon: Wallet,
          notifArea: "comissoes",
        },
        { href: "/app/painel", label: "Painel", icon: LayoutDashboard },
      ];

  const configLojaItems: NavItem[] = isDono
    ? [
        { href: "/app/config/barbearia", label: "Barbearia", icon: Settings, exact: true },
        { href: "/app/config/horarios", label: "Horários", icon: Clock, exact: true },
        { href: "/app/config/servicos", label: "Serviços", icon: Scissors, exact: true },
        { href: "/app/config/galeria", label: "Página de agendamento", icon: ImageIcon, exact: true },
        { href: "/app/estoque", label: "Estoque", icon: Package, exact: true },
        { href: "/app/clube", label: "Clube", icon: Crown, exact: true },
        { href: "/app/config/barbeiros", label: "Barbeiros", icon: Users, exact: true },
        { href: "/app/config/privacidade", label: "Privacidade", icon: ShieldCheck, exact: true },
        { href: "/app/auditoria", label: "Auditoria", icon: History, exact: true },
      ]
    : [];

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  async function handleCopyBookingLink() {
    try {
      const url = `${window.location.origin}/${slugBarbearia}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignora erro de clipboard
    }
  }

  async function handleLogout() {
    markLoggingOut();
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.replace("/login");
    }
  }

  return (
    <div className="min-h-dvh">
      <SessionGuard />
      {/* Filete dourado sutil no topo da plataforma */}
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />

      {/* Sidebar Desktop sempre fixa na janela */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-border-subtle md:bg-surface/95 md:backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 border-b border-border-subtle/80 px-4 py-2.5">
          <TrimuLogo
            size={34}
            showWordmark
            subtitle={nomeBarbearia}
            logoUrl={logoUrl}
          />
          <ThemeToggle compact />
        </div>

        {/* Botão de notificações no topo da sidebar */}
        <div className="px-3 pt-2.5">
          <NotificationBell
            unreadTotal={notifCounts.total}
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              if (next) void fetchNotificacoes(true);
            }}
          />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-2.5">
          {navGroups.map((group, groupIdx) => (
            <div
              key={group.title}
              className={
                groupIdx > 0
                  ? "border-t border-border-subtle/50 pt-2.5"
                  : ""
              }
            >
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item);
                  const count = getAreaCount(item.notifArea);
                  const hasAlert = count > 0;
                  const badgeText = formatBadgeCount(count);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch
                      className={`group relative flex h-8 items-center justify-between gap-2 rounded-xl px-2.5 text-[13px] transition-colors duration-150 ${
                        active
                          ? "border border-border-strong/70 bg-surface-elevated font-semibold text-ink shadow-calm"
                          : "border border-transparent font-medium text-ink-muted hover:bg-surface-muted/55 hover:text-ink"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-accent"
                        />
                      )}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                            active
                              ? "bg-accent-soft text-accent"
                              : "text-ink-muted/85 group-hover:text-ink"
                          }`}
                        >
                          <Icon className="h-[15px] w-[15px]" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {hasAlert && (
                        <span
                          key={badgeText}
                          aria-label={`${count} notificações não lidas`}
                          className="animate-trimu-badge inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-bold leading-none text-white shadow-sm tabular-nums"
                        >
                          {badgeText}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border-subtle/80 p-2.5 space-y-2">
          {/* Card compacto do Link de agendamento com Copiar + Abrir */}
          <div className="rounded-xl border border-border-subtle bg-gradient-to-br from-accent-soft/35 to-input/90 p-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-accent-ink/90">
                  Link de agendamento
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-ink">
                  /{slugBarbearia}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyBookingLink}
                  title="Copiar link de agendamento"
                  aria-label="Copiar link de agendamento"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-success-ink" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={`/${slugBarbearia}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir link de agendamento"
                  aria-label="Abrir link de agendamento"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-accent/35 bg-accent-soft text-accent-ink transition hover:bg-accent hover:text-on-accent"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Perfil (clicável -> /app/conta) + Sair */}
          <div className="flex items-center gap-1.5 rounded-xl bg-canvas/45 px-2 py-1.5">
            <Link
              href="/app/conta"
              title="Abrir Minha conta"
              className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 transition ${
                pathname === "/app/conta"
                  ? "bg-accent-soft/80"
                  : "hover:bg-surface-muted/60"
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/35 bg-accent-soft text-[11px] font-bold text-accent-ink">
                {avatarUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={avatarUrl}
                    alt={nomeUsuario}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getInitials(nomeUsuario)
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-ink">
                  {nomeUsuario}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="rounded bg-accent-soft px-1.5 py-[1px] text-[9px] font-semibold uppercase tracking-wider text-accent-ink">
                    {isDono ? "Dono" : "Barbeiro"}
                  </span>
                  <span className="truncate text-[10px] text-ink-muted">
                    {emailUsuario}
                  </span>
                </div>
              </div>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Sair da conta"
              aria-label="Sair da conta"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition hover:bg-danger-bg/60 hover:text-danger-ink cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="px-2 pt-1 text-[10px] leading-snug text-ink-muted/85">
            Suporte:{" "}
            {SUPPORT_CONFIG.whatsapp ? (
              <a
                href={`https://wa.me/${SUPPORT_CONFIG.whatsapp.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-ink hover:underline"
              >
                WhatsApp
              </a>
            ) : (
              <a
                href={`mailto:${SUPPORT_CONFIG.email}`}
                className="font-medium text-accent-ink hover:underline"
              >
                {SUPPORT_CONFIG.email}
              </a>
            )}{" "}
            · {SUPPORT_CONFIG.horario} ({SUPPORT_CONFIG.prazo})
          </p>
        </div>
      </aside>

      {/* Mobile Top Header (superfície sólida p/ máximo FPS no scroll) */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3.5 py-2.5 md:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrimuLogo size={32} logoUrl={logoUrl} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink leading-tight">
              {nomeBarbearia}
            </p>
            <p className="truncate text-[10px] font-medium text-ink-muted">
              {isDono ? "Dono · Gestão" : "Barbeiro"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <NotificationBell
            compact
            unreadTotal={notifCounts.total}
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              if (next) void fetchNotificacoes(true);
            }}
          />
          <ThemeToggle compact />
          <Link
            href="/app/conta"
            aria-label="Minha conta"
            title="Minha conta"
            className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border text-[11px] font-bold transition active:scale-95 ${
              pathname === "/app/conta"
                ? "border-accent bg-accent text-on-accent"
                : "border-accent/40 bg-accent-soft text-accent-ink"
            }`}
          >
            {avatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={avatarUrl}
                alt={nomeUsuario}
                className="h-full w-full object-cover"
              />
            ) : (
              getInitials(nomeUsuario)
            )}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sair"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-input text-ink-muted active:scale-95 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Conteúdo Principal (área que rola, compensando a sidebar fixa) */}
      <main className="min-w-0 pb-24 md:pb-12 md:pl-64">
        <div className="mx-auto max-w-5xl px-3.5 py-4 sm:px-7 sm:py-8 md:animate-trimu-fade">
          {children}
        </div>
      </main>

      {/* Bottom Navigation Mobile (superfície sólida + resposta instantânea ao toque) */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface pb-[max(0.4rem,env(safe-area-inset-bottom))] md:hidden">
        <div
          className={`grid ${isDono ? "grid-cols-5" : "grid-cols-4"} gap-1 px-1.5 pt-1.5`}
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const count = getAreaCount(item.notifArea);
            const hasAlert = count > 0;
            const badgeText = formatBadgeCount(count);

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                className={`relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-transform active:scale-95 ${
                  active
                    ? "bg-accent-soft text-accent-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <span className="relative">
                  <Icon
                    className={`h-5 w-5 ${active ? "text-accent" : ""}`}
                  />
                  {hasAlert && (
                    <span
                      key={badgeText}
                      className="animate-trimu-badge absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#e5484d] px-1 text-[9px] font-bold leading-none text-white tabular-nums"
                    >
                      {badgeText}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </Link>
            );
          })}
          {isDono && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-transform active:scale-95 cursor-pointer ${
                pathname.startsWith("/app/clientes") ||
                pathname.startsWith("/app/caixa") ||
                pathname.startsWith("/app/estoque") ||
                pathname.startsWith("/app/clube") ||
                pathname.startsWith("/app/config")
                  ? "bg-accent-soft text-accent-ink font-semibold"
                  : "text-ink-muted"
              }`}
            >
              <MoreHorizontal
                className={`h-5 w-5 ${
                  pathname.startsWith("/app/clientes") ||
                  pathname.startsWith("/app/caixa") ||
                  pathname.startsWith("/app/estoque") ||
                  pathname.startsWith("/app/clube") ||
                  pathname.startsWith("/app/config")
                    ? "text-accent"
                    : ""
                }`}
              />
              <span>Mais</span>
            </button>
          )}
        </div>
      </nav>

      {/* Sheet Mobile "Mais" */}
      {isDono && mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end bg-black/60 md:hidden"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mais opções"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full rounded-t-2xl border-t border-border-strong/70 bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-pop space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-base font-bold text-ink">Mais opções</p>
                <p className="text-xs text-ink-muted">{nomeBarbearia}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted active:scale-95 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/app/conta"
                onClick={() => setMobileMenuOpen(false)}
                className={`col-span-2 flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold active:scale-[0.98] transition-transform ${
                  pathname === "/app/conta"
                    ? "border-accent/40 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-canvas/70 text-ink"
                }`}
              >
                <User className="h-4 w-4 text-accent" />
                Minha conta
              </Link>
              <Link
                href="/app/clientes"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold active:scale-[0.98] transition-transform ${
                  pathname.startsWith("/app/clientes")
                    ? "border-accent/40 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-canvas/70 text-ink"
                }`}
              >
                <Contact className="h-4 w-4 text-accent" />
                Clientes
              </Link>
              <Link
                href="/app/caixa"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold active:scale-[0.98] transition-transform ${
                  pathname.startsWith("/app/caixa")
                    ? "border-accent/40 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-canvas/70 text-ink"
                }`}
              >
                <Landmark className="h-4 w-4 text-accent" />
                Caixa diário
              </Link>
              <Link
                href="/app/config/custos"
                onClick={() => setMobileMenuOpen(false)}
                className={`col-span-2 flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold active:scale-[0.98] transition-transform ${
                  pathname === "/app/config/custos"
                    ? "border-accent/40 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-canvas/70 text-ink"
                }`}
              >
                <Receipt className="h-4 w-4 text-accent" />
                Custos fixos
              </Link>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/70 px-3 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-accent-ink">
                  Link de agendamento
                </p>
                <p className="truncate font-mono text-xs text-ink">
                  /{slugBarbearia}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyBookingLink}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-ink active:scale-95 cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-success-ink" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar
                    </>
                  )}
                </button>
                <a
                  href={`/${slugBarbearia}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/35 bg-accent-soft text-accent-ink active:scale-95"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Minha barbearia
              </p>
              <div className="grid grid-cols-2 gap-2">
                {configLojaItems.map((sub) => {
                  const Icon = sub.icon;
                  const active = isActive(sub);
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-xs font-medium active:scale-[0.98] transition-transform ${
                        active
                          ? "border-accent/35 bg-accent-soft text-accent-ink font-semibold"
                          : "border-border-subtle bg-input text-ink-muted"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 text-accent" />
                      {sub.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Central de Notificações (único portal no document.body) */}
      <NotificationPanel
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notificacoes={notificacoes}
        unreadTotal={notifCounts.total}
        loading={notifLoading}
        migrationPendente={notifMigrationPending}
        onToggleRead={handleSetRead}
        onMarkAllRead={handleMarkAllRead}
      />
    </div>
  );
}
