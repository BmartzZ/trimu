import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `login-audit:${getClientIp(request)}`,
    max: 30,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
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
