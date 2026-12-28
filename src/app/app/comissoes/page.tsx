import { requireSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { ComissoesView } from "@/components/comissoes/ComissoesView";

export const metadata = {
  title: "Comissões",
};

export default async function ComissoesPage() {
  const ctx = await requireSession();
  const todayStr = getTodayDateStr(ctx.barbearia.fuso_horario);
  const cicloPagamento =
    ctx.barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal";

  return (
    <ComissoesView
      isDono={ctx.perfil.papel === "dono"}
      todayStr={todayStr}
      timeZone={ctx.barbearia.fuso_horario}
      cicloPagamento={cicloPagamento}
    />
  );
}
