import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { TrimuLogo } from "@/components/ui/TrimuLogo";

export default function NotFound() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-12 text-center">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border-subtle bg-surface/95 p-8 shadow-calm animate-trimu-fade">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <TrimuLogo size={38} />
          <span className="text-xl font-bold tracking-tight text-ink">
            Trimmu<span className="text-accent">.</span>
          </span>
        </Link>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/30 bg-accent-soft text-accent-ink">
          <Compass className="h-7 w-7" />
        </div>

        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-accent-ink">
            Erro 404
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Página não encontrada
          </h1>
          <p className="text-sm text-ink-muted">
            O endereço pode ter sido digitado errado ou o link da barbearia mudou.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-on-accent hover:bg-accent-hover transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Ir para o início
          </Link>
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border-subtle bg-input px-5 text-sm font-semibold text-ink hover:bg-surface-muted transition"
          >
            Fazer login
          </Link>
        </div>
      </div>
    </main>
  );
}
