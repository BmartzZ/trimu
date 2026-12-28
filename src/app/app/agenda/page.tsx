import { requireSession } from "@/lib/auth";
import { getTodayDateStr } from "@/lib/slots";
import { AgendaView } from "@/components/agenda/AgendaView";

export const metadata = {
  title: "Agenda",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{
    data?: string;
    cancelados?: string;
    agendamento?: string;
  }>;
}) {
  const ctx = await requireSession();
  const sp = await searchParams;
  const todayStr = getTodayDateStr(ctx.barbearia.fuso_horario);
  const initialDate =
    sp.data && DATE_RE.test(sp.data) ? sp.data : todayStr;
  const initialOpenCancelados = sp.cancelados === "1";
  const initialAgendamentoId =
    sp.agendamento && UUID_RE.test(sp.agendamento) ? sp.agendamento : null;

  return (
    <AgendaView
      key={`${initialDate}-${initialOpenCancelados ? "c" : "a"}-${initialAgendamentoId ?? ""}`}
      isDono={ctx.perfil.papel === "dono"}
      slugBarbearia={ctx.barbearia.slug}
      initialDate={initialDate}
      initialOpenCancelados={initialOpenCancelados}
      initialAgendamentoId={initialAgendamentoId}
      timeZone={ctx.barbearia.fuso_horario}
    />
  );
}
