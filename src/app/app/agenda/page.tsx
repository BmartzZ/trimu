import { requireSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { AgendaView } from "@/components/agenda/AgendaView";

export const metadata = {
  title: "Agenda",
};

export default async function AgendaPage() {
  const ctx = await requireSession();
  const initialDate = getTodayDateStr(ctx.barbearia.fuso_horario);

  return (
    <AgendaView
      isDono={ctx.perfil.papel === "dono"}
      slugBarbearia={ctx.barbearia.slug}
      initialDate={initialDate}
      timeZone={ctx.barbearia.fuso_horario}
    />
  );
}
