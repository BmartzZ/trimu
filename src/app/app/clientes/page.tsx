import { Suspense } from "react";
import { requireDono } from "@/lib/auth";
import { getRequestAppUrl } from "@/lib/url";
import { ClientesView } from "@/components/clientes/ClientesView";

export const metadata = {
  title: "Clientes",
};

export default async function ClientesPage() {
  const ctx = await requireDono();
  const appUrl = await getRequestAppUrl();
  const bookingUrl = `${appUrl}/${ctx.barbearia.slug}`;

  return (
    <Suspense fallback={null}>
      <ClientesView nomeBarbearia={ctx.barbearia.nome} bookingUrl={bookingUrl} />
    </Suspense>
  );
}
