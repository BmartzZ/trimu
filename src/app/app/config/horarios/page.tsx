import { requireDono } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { HorariosManager } from "@/components/config/HorariosManager";
import type { Barbeiro, HorarioBarbearia, HorarioBarbeiro } from "@/types/database";

export const metadata = {
  title: "Horários e Escalas",
};

export default async function ConfigHorariosPage() {
  const ctx = await requireDono();
  const supabase = await createClient();

  const [{ data: loja }, { data: barbeiros }, { data: escalas }] = await Promise.all([
    supabase
      .from("horarios_barbearia")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("barbeiros")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("ativo", true)
      .order("ordem", { ascending: true }),
    supabase
      .from("horarios_barbeiro")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
  ]);

  const porBarbeiro: Record<string, HorarioBarbeiro[]> = {};
  for (const h of (escalas ?? []) as HorarioBarbeiro[]) {
    porBarbeiro[h.barbeiro_id] = [...(porBarbeiro[h.barbeiro_id] ?? []), h];
  }

  return (
    <HorariosManager
      initialBarbearia={(loja ?? []) as HorarioBarbearia[]}
      barbeiros={(barbeiros ?? []) as Barbeiro[]}
      initialPorBarbeiro={porBarbeiro}
    />
  );
}
