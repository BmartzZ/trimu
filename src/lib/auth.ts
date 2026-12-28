import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Barbearia, Barbeiro, Perfil, SessionContext } from "@/types/database";

/**
 * Busca o contexto completo da sessão autenticada (perfil + barbearia + barbeiro opcional).
 * Usa React.cache() para evitar queries duplicadas na mesma renderização SSR.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data: perfil, error: perfilError } = await supabase
    .from("perfis")
    .select("*")
    .eq("id", user.id)
    .eq("ativo", true)
    .maybeSingle<Perfil>();

  if (perfilError || !perfil) return null;

  const [{ data: barbearia }, { data: barbeiro }] = await Promise.all([
    supabase
      .from("barbearias")
      .select("*")
      .eq("id", perfil.barbearia_id)
      .maybeSingle<Barbearia>(),
    supabase
      .from("barbeiros")
      .select("*")
      .eq("perfil_id", user.id)
      .eq("barbearia_id", perfil.barbearia_id)
      .eq("ativo", true)
      .maybeSingle<Barbeiro>(),
  ]);

  if (!barbearia) return null;

  return {
    userId: user.id,
    email: user.email ?? perfil.email,
    perfil,
    barbearia,
    barbeiro: barbeiro ?? null,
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
