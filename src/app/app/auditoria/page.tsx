import { requireDono } from "@/lib/auth";
import { AuditoriaView } from "@/components/auditoria/AuditoriaView";

export const metadata = {
  title: "Histórico e Auditoria",
};

export default async function AuditoriaPage() {
  const ctx = await requireDono();
  return <AuditoriaView timeZone={ctx.barbearia.fuso_horario || "America/Sao_Paulo"} />;
}
