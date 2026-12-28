import { requireDono } from "@/lib/auth";
import { CustosFixosManager } from "@/components/config/CustosFixosManager";

export const metadata = {
  title: "Custos Fixos",
};

export default async function ConfigCustosPage() {
  await requireDono();
  return <CustosFixosManager />;
}
