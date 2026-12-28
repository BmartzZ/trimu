import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTodayDateStr } from "@/lib/slots";
import { getRequestAppUrl } from "@/lib/url";
import { PainelView } from "@/components/painel/PainelView";
import type { OnboardingStep } from "@/components/painel/OnboardingChecklist";

export const metadata = {
  title: "Painel de Controle",
};

export default async function PainelPage() {
  const ctx = await requireSession();
  const isDono = ctx.perfil.papel === "dono";
  const todayStr = getTodayDateStr(ctx.barbearia.fuso_horario);
  const appUrl = await getRequestAppUrl();
  const bookingUrl = `${appUrl}/${ctx.barbearia.slug}`;

  let onboardingSteps: OnboardingStep[] = [];
  if (isDono) {
    const supabase = await createClient();
    const [horRes, srvRes, barbRes, custosRes] = await Promise.all([
      supabase
        .from("horarios_barbearia")
        .select("id", { count: "exact", head: true })
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("aberto", true),
      supabase
        .from("servicos")
        .select("id", { count: "exact", head: true })
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("tipo", "servico")
        .eq("ativo", true),
      supabase
        .from("barbeiros")
        .select("id", { count: "exact", head: true })
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("ativo", true),
      supabase
        .from("custos_fixos")
        .select("id", { count: "exact", head: true })
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("ativo", true),
    ]);

    const temDadosLoja = Boolean(
      ctx.barbearia.telefone_whatsapp || ctx.barbearia.endereco
    );

    onboardingSteps = [
      {
        id: "barbearia",
        label: "Dados da loja",
        href: "/app/config/barbearia",
        done: temDadosLoja,
      },
      {
        id: "horarios",
        label: "Horários",
        href: "/app/config/horarios",
        done: (horRes.count ?? 0) > 0,
      },
      {
        id: "servicos",
        label: "Serviços",
        href: "/app/config/servicos",
        done: (srvRes.count ?? 0) > 0,
      },
      {
        id: "barbeiros",
        label: "Barbeiros",
        href: "/app/config/barbeiros",
        done: (barbRes.count ?? 0) > 0,
      },
      {
        id: "custos",
        label: "Custos fixos",
        href: "/app/config/custos",
        done: !custosRes.error && (custosRes.count ?? 0) > 0,
        optional: true,
      },
    ];
  }

  return (
    <PainelView
      isDono={isDono}
      nomeBarbearia={ctx.barbearia.nome}
      bookingUrl={bookingUrl}
      todayStr={todayStr}
      timeZone={ctx.barbearia.fuso_horario}
      onboardingSteps={onboardingSteps}
    />
  );
}
