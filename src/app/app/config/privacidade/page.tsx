import { requireDono } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PrivacidadeManager } from "@/components/config/PrivacidadeManager";

export const metadata = {
  title: "Privacidade",
};

export default async function ConfigPrivacidadePage() {
  const ctx = await requireDono();
  const supabase = await createClient();

  const { data } = await supabase
    .from("configuracoes_barbearia")
    .select("compartilhar_faturamento, compartilhar_faturamento_updated_at")
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  return (
    <PrivacidadeManager
      initialCompartilhar={data?.compartilhar_faturamento ?? false}
      initialUpdatedAt={data?.compartilhar_faturamento_updated_at ?? null}
      timeZone={ctx.barbearia.fuso_horario || "America/Sao_Paulo"}
    />
  );
}
