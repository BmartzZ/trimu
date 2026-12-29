import { requireDono } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { ClubeView } from "@/components/clube/ClubeView";

export const metadata = {
  title: "Clube de Assinatura",
};

export default async function ClubePage() {
  const ctx = await requireDono();
  const initialToday = getTodayDateStr(ctx.barbearia.fuso_horario);
  return <ClubeView initialToday={initialToday} />;
}
