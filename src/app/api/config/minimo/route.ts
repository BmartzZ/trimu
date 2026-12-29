import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const minimoConfigSchema = z.object({
  minimo_garantido_ativo: z.boolean().optional(),
  minimo_garantido_base: z
    .enum(["so_servicos", "servicos_produtos_clube"])
    .optional(),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .select("minimo_garantido_ativo, minimo_garantido_base")
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      {
        error: error.message.includes("minimo_garantido_base")
          ? "Execute a migration 0018_prompt7_minimo_e_clube.sql no SQL Editor do Supabase."
          : error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    minimo_garantido_ativo: Boolean(data?.minimo_garantido_ativo ?? false),
    minimo_garantido_base:
      (data?.minimo_garantido_base as "so_servicos" | "servicos_produtos_clube") ??
      "servicos_produtos_clube",
  });
}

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

  const parsed = minimoConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Configuração inválida." },
      { status: 400 }
    );
  }

  const updatePayload: Record<string, unknown> = {};
  if (parsed.data.minimo_garantido_ativo !== undefined) {
    updatePayload.minimo_garantido_ativo = parsed.data.minimo_garantido_ativo;
  }
  if (parsed.data.minimo_garantido_base !== undefined) {
    updatePayload.minimo_garantido_base = parsed.data.minimo_garantido_base;
  }
  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ ok: true, noop: true });
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("configuracoes_barbearia")
    .select("minimo_garantido_ativo, minimo_garantido_base")
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .update(updatePayload)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("minimo_garantido_ativo, minimo_garantido_base")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "configuracoes_barbearia",
    entidade_id: ctx.barbearia.id,
    acao: "minimo_garantido_configurado",
    antes: before ?? null,
    depois: data,
    motivo: "Atualização de regras do mínimo garantido",
  });

  return NextResponse.json(data);
}
