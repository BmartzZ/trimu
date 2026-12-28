import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 space-y-5">
        <SetupBanner />
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-xl bg-solid px-4 text-sm font-medium text-on-solid"
        >
          Voltar ao início
        </Link>
      </main>
    );
  }

  const ctx = await requireSession();

  return (
    <AppShell
      nomeUsuario={ctx.perfil.nome}
      emailUsuario={ctx.email}
      papel={ctx.perfil.papel}
      nomeBarbearia={ctx.barbearia.nome}
      slugBarbearia={ctx.barbearia.slug}
      logoUrl={ctx.barbearia.logo_url}
      avatarUrl={ctx.perfil.avatar_url ?? ctx.barbeiro?.foto_url ?? null}
    >
      {children}
    </AppShell>
  );
}
