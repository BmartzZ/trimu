import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Barbearia, Barbeiro, Perfil, SessionContext } from "@/types/database";

/**
 * Busca o contexto completo da sessão autenticada (perfil + barbearia + barbeiro opcional).
 * Usa React.cache() para evitar queries duplicadas na mesma renderização SSR e busca
 * perfil+barbearia (join) em paralelo com o barbeiro vinculado para reduzir roundtrips.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const [{ data: perfilRow, error: perfilError }, { data: barbeiroData }] =
    await Promise.all([
      supabase
        .from("perfis")
        .select("*, barbearia:barbearias(*)")
        .eq("id", user.id)
        .eq("ativo", true)
        .maybeSingle(),
      supabase
        .from("barbeiros")
        .select("*")
        .eq("perfil_id", user.id)
        .eq("ativo", true)
        .maybeSingle<Barbeiro>(),
    ]);

  if (perfilError || !perfilRow) return null;

  const rawBarb = (perfilRow as { barbearia?: Barbearia | Barbearia[] | null })
    .barbearia;
  const barbearia = (Array.isArray(rawBarb) ? rawBarb[0] : rawBarb) ?? null;
  if (!barbearia) return null;

  const { barbearia: _ignored, ...perfilOnly } = perfilRow as Perfil & {
    barbearia?: unknown;
  };
  void _ignored;

  const barbeiro =
    barbeiroData && barbeiroData.barbearia_id === barbearia.id
      ? barbeiroData
      : null;

  return {
    userId: user.id,
    email: user.email ?? perfilOnly.email,
    perfil: perfilOnly as Perfil,
    barbearia,
    barbeiro,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireDono(): Promise<SessionContext> {
  const ctx = await requireSession();
  if (ctx.perfil.papel !== "dono") {
    redirect("/app/hoje");
  }
  return ctx;
}
