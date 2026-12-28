import { requireSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { HojeView } from "@/components/hoje/HojeView";

export const metadata = {
  title: "Hoje — Fechamento Rápido",
};

export default async function HojePage() {
  const ctx = await requireSession();
  const initialDate = getTodayDateStr(ctx.barbearia.fuso_horario);

  return (
    <HojeView
      isDono={ctx.perfil.papel === "dono"}
      initialDate={initialDate}
      timeZone={ctx.barbearia.fuso_horario}
    />
  );
}
