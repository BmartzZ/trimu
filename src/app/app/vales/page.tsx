import { requireDono } from "@/lib/auth";
import { ValesView } from "@/components/vales/ValesView";

export const metadata = {
  title: "Vales-presente",
};

export default async function ValesPage() {
  await requireDono();
  return <ValesView />;
}
