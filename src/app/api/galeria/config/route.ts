import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const cfgSchema = z.object({
  galeria_ativa: z.boolean(),
});

export async function PATCH(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = cfgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("configuracoes_barbearia")
    .update({ galeria_ativa: parsed.data.galeria_ativa })
    .eq("barbearia_id", ctx.barbearia.id);

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("galeria_ativa")) {
      return NextResponse.json(
        { error: "Execute a migration 0024_galeria_etapa1.sql no SQL Editor do Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Erro ao atualizar configuração." }, { status: 500 });
  }

  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    usuario_nome_snapshot: ctx.perfil.nome,
    entidade: "configuracoes_barbearia",
    entidade_id: ctx.barbearia.id,
    acao: "galeria_config_alterada",
    depois: { galeria_ativa: parsed.data.galeria_ativa },
    motivo: parsed.data.galeria_ativa
      ? "Galeria ativada no link público"
      : "Galeria ocultada do link público",
  });

  return NextResponse.json({ galeria_ativa: parsed.data.galeria_ativa });
}
