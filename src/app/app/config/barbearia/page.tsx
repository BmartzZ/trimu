import { requireDono } from "@/lib/auth";
import { getRequestAppUrl } from "@/lib/url";
import { BarbeariaForm } from "@/components/config/BarbeariaForm";

export const metadata = {
  title: "Dados da Barbearia",
};

export default async function ConfigBarbeariaPage() {
  const ctx = await requireDono();
  const appUrl = await getRequestAppUrl();

  return <BarbeariaForm barbearia={ctx.barbearia} appUrl={appUrl} />;
}
