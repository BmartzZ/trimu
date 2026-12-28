import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";

export default async function AppIndexPage() {
  const ctx = await requireSession();
  if (ctx.perfil.papel === "dono") {
    redirect("/app/painel");
  }
  redirect("/app/hoje");
}
