import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import { RedefinirSenhaForm } from "@/components/auth/RedefinirSenhaForm";

export const metadata = {
  title: "Redefinir senha",
};

export default function RedefinirSenhaPage() {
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
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">
            Criar nova senha
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Escolha uma nova senha de acesso para a sua conta.
          </p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface/95 p-6 shadow-calm backdrop-blur-sm">
          <Suspense fallback={null}>
            <RedefinirSenhaForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
