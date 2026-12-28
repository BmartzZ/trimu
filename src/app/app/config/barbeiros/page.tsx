import { requireDono } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  BarbeirosManager,
  type BarbeiroComEmail,
} from "@/components/config/BarbeirosManager";
import type { Barbeiro } from "@/types/database";

export const metadata = {
  title: "Barbeiros e Comissões",
};

export default async function ConfigBarbeirosPage() {
  const ctx = await requireDono();
  const supabase = await createClient();

  const [{ data: barbeiros }, { data: perfis }] = await Promise.all([
    supabase
      .from("barbeiros")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("perfis")
      .select("id, email")
      .eq("barbearia_id", ctx.barbearia.id),
  ]);

  const emailByPerfil = new Map((perfis ?? []).map((p) => [p.id, p.email]));
  const lista: BarbeiroComEmail[] = ((barbeiros ?? []) as Barbeiro[]).map((b) => ({
    ...b,
    email_login: b.perfil_id ? (emailByPerfil.get(b.perfil_id) ?? null) : null,
  }));

  return <BarbeirosManager initialBarbeiros={lista} />;
}
