import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      usuario_nome_snapshot: ctx.perfil.nome,
      usuario_email_snapshot: ctx.email,
      entidade: "autenticacao",
      entidade_id: ctx.userId,
      acao: "login_realizado",
      antes: null,
      depois: {
        papel: ctx.perfil.papel,
        email: ctx.email,
      },
      motivo: `Login realizado (${ctx.perfil.papel === "dono" ? "Administrador" : "Barbeiro"})`,
    });
  } catch {
    // Registro de auditoria nunca deve bloquear o acesso ao sistema
  }

  return NextResponse.json({ ok: true });
}
