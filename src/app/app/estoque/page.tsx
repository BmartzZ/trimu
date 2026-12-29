import { requireDono } from "@/lib/auth";
import { EstoqueView } from "@/components/estoque/EstoqueView";

export const metadata = {
  title: "Estoque",
};

export default async function EstoquePage() {
  await requireDono();
  return <EstoqueView />;
}
