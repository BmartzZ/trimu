import Link from "next/link";
import { Suspense } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = {
  title: "Entrar",
};

export default function LoginPage() {
  const configured = isSupabaseConfigured();

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      <div className="fixed right-4 top-4">
        <ThemeToggle compact />
      </div>
      <div className="w-full max-w-md space-y-6 animate-trimu-fade">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <TrimuLogo size={42} />
            <span className="text-2xl font-bold tracking-tight text-ink">
              Trimmu<span className="text-accent">.</span>
            </span>
          </Link>
          <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent-ink">
            Sua Barbearia. Seu Controle.
          </p>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">
            Acesse sua conta
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Para donos e barbeiros gerenciarem agenda, atendimentos e comissões.
          </p>
        </div>

        {!configured && <SetupBanner />}

        <div className="rounded-2xl border border-border-subtle bg-surface/95 p-6 shadow-calm backdrop-blur-sm">
          <Suspense fallback={null}>
            <LoginForm disabled={!configured} />
          </Suspense>
        </div>

        <p className="text-center text-sm text-ink-muted">
          Quer cadastrar uma nova barbearia?{" "}
          <Link href="/cadastro" className="font-semibold text-accent hover:text-accent-hover">
            Criar conta de dono
          </Link>
        </p>

        <p className="text-center text-[11px] leading-relaxed text-ink-muted/85">
          Ao acessar, você concorda com os{" "}
          <Link href="/termos" className="underline hover:text-ink">
            Termos de Uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" className="underline hover:text-ink">
            Política de Privacidade
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
