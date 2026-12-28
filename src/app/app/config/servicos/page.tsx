import { requireDono } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ServicosManager } from "@/components/config/ServicosManager";
import type { Servico } from "@/types/database";

export const metadata = {
  title: "Serviços e Extras",
};

export default async function ConfigServicosPage() {
  const ctx = await requireDono();
  const supabase = await createClient();

  const { data } = await supabase
    .from("servicos")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ordem", { ascending: true })
    .order("created_at", { ascending: true });

  return <ServicosManager initialServicos={(data ?? []) as Servico[]} />;
}
