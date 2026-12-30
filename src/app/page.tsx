import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarCheck2, LineChart, Wallet } from "lucide-react";
import { getSessionContext } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  if (configured) {
    const ctx = await getSessionContext();
    if (ctx) {
      redirect("/app");
    }
  }

  return (
    <main className="min-h-dvh">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      <header className="sticky top-0 z-20 border-b border-border-subtle/80 bg-surface md:bg-surface/80 md:backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <TrimuLogo size={36} />
            <span className="text-lg font-bold tracking-tight text-ink">
              Trimmu<span className="text-accent">.</span>
            </span>
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle compact />
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-lg px-3.5 text-sm font-medium text-ink hover:bg-surface-muted transition"
            >
              Entrar
            </Link>
            <Link
              href="/cadastro"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-solid px-4 text-sm font-medium text-on-solid hover:bg-solid-hover transition"
            >
              Criar conta
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-5 py-16 sm:py-24 animate-trimu-fade">
        {!configured && (
          <div className="mb-8">
            <SetupBanner />
          </div>
        )}

        <div className="max-w-2xl space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent-soft px-3.5 py-1 text-xs font-semibold tracking-wide text-accent-ink">
            Sua Barbearia. Seu Controle.
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl sm:leading-[1.1]">
            Agenda, extras, comissões e perdas em um só lugar.
          </h1>
          <p className="text-base leading-relaxed text-ink-muted sm:text-lg">
            Chega de cruzar app de agenda com planilha no domingo à noite. O Trimmu
            reúne sua equipe, fecha comissões automaticamente e mostra exatamente
            quanto dinheiro ficou na mesa.
          </p>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <Link
              href="/cadastro"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-accent px-6 text-sm font-semibold text-on-accent shadow-calm hover:bg-accent-hover transition"
            >
              Cadastrar minha barbearia
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-border-subtle bg-surface px-6 text-sm font-semibold text-ink hover:bg-surface-muted transition"
            >
              Já tenho acesso
            </Link>
          </div>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border-subtle bg-surface/90 p-6 shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <h2 className="font-semibold tracking-tight text-ink">Agenda própria enxuta</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Link de agendamento sem senha para o cliente marcar e cancelar, com controle
              de horários vazios e encaixes manuais.
            </p>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-surface/90 p-6 shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:border-success-border">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-success-border/60 bg-success-bg text-success-ink">
              <Wallet className="h-5 w-5" />
            </div>
            <h2 className="font-semibold tracking-tight text-ink">Comissão sem erro</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Percentual fixo por barbeiro com opção diferente para extras e
              produtos lançados na hora do atendimento.
            </p>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-surface/90 p-6 shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:border-info-border">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-info-border/60 bg-info-bg text-info-ink">
              <LineChart className="h-5 w-5" />
            </div>
            <h2 className="font-semibold tracking-tight text-ink">Painel de Controle</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Faturamento, faltas, cancelamentos, clientes sumidos e origem dos
              clientes (Insta, Google, Ads, Porta, Indicação).
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-border-subtle/80 py-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-5 text-xs text-ink-muted sm:flex-row">
          <p className="font-semibold text-ink">
            Trimmu<span className="text-accent">.</span>
          </p>
          <p>Sua Barbearia. Seu Controle.</p>
        </div>
      </footer>
    </main>
  );
}
