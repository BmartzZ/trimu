"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Contact,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Receipt,
  Scissors,
  Settings,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/dates";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import type { PapelUsuario } from "@/types/database";

interface AppShellProps {
  children: React.ReactNode;
  nomeUsuario: string;
  emailUsuario: string;
  papel: PapelUsuario;
  nomeBarbearia: string;
  slugBarbearia: string;
  logoUrl?: string | null;
}

export function AppShell({
  children,
  nomeUsuario,
  emailUsuario,
  papel,
  nomeBarbearia,
  slugBarbearia,
  logoUrl,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEscapeKey(mobileMenuOpen, () => setMobileMenuOpen(false));

  const isDono = papel === "dono";

  const navItems = isDono
    ? [
        { href: "/app/painel", label: "Painel", icon: LayoutDashboard, badge: null, mobile: true },
        { href: "/app/agenda", label: "Agenda", icon: CalendarDays, badge: null, mobile: true },
        { href: "/app/hoje", label: "Hoje", icon: CheckCircle2, badge: null, mobile: true },
        { href: "/app/comissoes", label: "Comissões", icon: Wallet, badge: null, mobile: true },
        { href: "/app/clientes", label: "Clientes", icon: Contact, badge: null, mobile: false },
        { href: "/app/config/barbearia", match: "/app/config", label: "Configurar", icon: Settings, badge: null, mobile: false },
      ]
    : [
        { href: "/app/hoje", label: "Hoje", icon: CheckCircle2, badge: null, mobile: true },
        { href: "/app/agenda", label: "Agenda", icon: CalendarDays, badge: null, mobile: true },
        { href: "/app/comissoes", label: "Comissões", icon: Wallet, badge: null, mobile: true },
        { href: "/app/painel", label: "Painel", icon: LayoutDashboard, badge: null, mobile: true },
      ];

  const mobileNavItems = navItems.filter((item) => item.mobile);

  const configSubItems = isDono
    ? [
        { href: "/app/config/barbearia", label: "Barbearia", icon: Settings },
        { href: "/app/config/horarios", label: "Horários", icon: Clock },
        { href: "/app/config/servicos", label: "Serviços", icon: Scissors },
        { href: "/app/config/barbeiros", label: "Barbeiros", icon: Users },
        { href: "/app/config/custos", label: "Custos fixos", icon: Receipt },
      ]
    : [];

  function isActive(href: string, match?: string) {
    const target = match ?? href;
    return pathname === target || pathname.startsWith(`${target}/`);
  }

  async function handleLogout() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-dvh">
      {/* Filete dourado sutil no topo da plataforma */}
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />

      {/* Sidebar Desktop sempre fixa na janela */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-border-subtle md:bg-surface/95 md:backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 border-b border-border-subtle/80 px-4 py-4">
          <TrimuLogo
            size={36}
            showWordmark
            subtitle={nomeBarbearia}
            logoUrl={logoUrl}
          />
          <ThemeToggle compact />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.match);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative flex h-10 items-center justify-between rounded-xl px-3 text-sm font-medium transition-all duration-150 ${
                  active
                    ? "bg-surface-elevated text-ink border border-border-strong/70 shadow-calm"
                    : "border border-transparent text-ink-muted hover:bg-surface-muted/60 hover:text-ink"
                }`}
              >
                {active && (
                  <span
                    aria-hidden
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                  />
                )}
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 transition-colors ${
                      active
                        ? "text-accent"
                        : "text-ink-muted group-hover:text-ink"
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge && !active && (
                  <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}

          {isDono && (
            <div className="pt-5">
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/80">
                Cadastros da loja
              </p>
              <div className="space-y-0.5">
                {configSubItems.map((sub) => {
                  const Icon = sub.icon;
                  const active = pathname === sub.href;
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      className={`group flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] transition-colors ${
                        active
                          ? "bg-accent-soft font-semibold text-accent-ink border border-accent/25"
                          : "border border-transparent text-ink-muted hover:bg-surface-muted/50 hover:text-ink"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${
                          active
                            ? "text-accent"
                            : "text-ink-muted/80 group-hover:text-ink"
                        }`}
                      />
                      {sub.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        <div className="shrink-0 border-t border-border-subtle/80 p-3 space-y-2.5">
          <a
            href={`/${slugBarbearia}`}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-input/90 px-3 py-2.5 transition-all hover:border-accent/50 hover:bg-surface-elevated"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Link de agendamento
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-ink">
                /{slugBarbearia}
              </p>
            </div>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
          <div className="flex items-center gap-2.5 rounded-xl bg-canvas/45 px-2.5 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-accent-soft text-xs font-bold text-accent-ink">
              {getInitials(nomeUsuario)}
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
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle/80 text-xs font-medium text-ink-muted transition hover:border-danger-border/60 hover:bg-danger-bg/40 hover:text-danger-ink cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border-subtle bg-surface/90 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <TrimuLogo size={32} logoUrl={logoUrl} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink leading-tight">
              {nomeBarbearia}
            </p>
            <p className="truncate text-[11px] text-ink-muted">
              {isDono ? "Dono (Gestão)" : "Barbeiro"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sair"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Conteúdo Principal (área que rola, compensando a sidebar fixa) */}
      <main className="min-w-0 pb-24 md:pb-12 md:pl-64">
        <div className="mx-auto max-w-5xl px-4 py-5 sm:px-7 sm:py-8 animate-trimu-fade">
          {children}
        </div>
      </main>

      {/* Bottom Navigation Mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface/92 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
        <div
          className={`grid ${isDono ? "grid-cols-5" : "grid-cols-4"} gap-1 px-1.5 pt-1.5`}
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.match);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition ${
                  active
                    ? "bg-accent-soft text-accent-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "text-accent" : ""}`} />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </Link>
            );
          })}
          {isDono && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition cursor-pointer ${
                isActive("/app/clientes") || isActive("/app/config")
                  ? "bg-accent-soft text-accent-ink font-semibold"
                  : "text-ink-muted"
              }`}
            >
              <MoreHorizontal
                className={`h-5 w-5 ${
                  isActive("/app/clientes") || isActive("/app/config")
                    ? "text-accent"
                    : ""
                }`}
              />
              <span>Mais</span>
            </button>
          )}
        </div>
      </nav>

      {/* Sheet Mobile "Mais" (Clientes + Configurações + Link de agendamento) */}
      {isDono && mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-[2px] md:hidden"
        >
          <div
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/app/clientes"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold ${
                  isActive("/app/clientes")
                    ? "border-accent/40 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-canvas/60 text-ink"
                }`}
              >
                <Contact className="h-4 w-4 text-accent" />
                Clientes
              </Link>
              <a
                href={`/${slugBarbearia}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-canvas/60 p-3.5 text-sm font-semibold text-ink"
              >
                <ExternalLink className="h-4 w-4 text-accent" />
                Link agenda
              </a>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Configurações da loja
              </p>
              <div className="grid grid-cols-2 gap-2">
                {configSubItems.map((sub) => {
                  const Icon = sub.icon;
                  const active = pathname === sub.href;
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${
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
    </div>
  );
}
