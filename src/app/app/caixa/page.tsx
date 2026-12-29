import { requireDono } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { CaixaView } from "@/components/caixa/CaixaView";

export const metadata = {
  title: "Caixa Diário",
};

export default async function CaixaPage() {
  const ctx = await requireDono();
  const initialDate = getTodayDateStr(ctx.barbearia.fuso_horario);
  return (
    <CaixaView
      initialDate={initialDate}
      timeZone={ctx.barbearia.fuso_horario}
    />
  );
}
