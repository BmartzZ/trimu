import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const clubeConfigSchema = z.object({
  clube_ativo: z.boolean().optional(),
  clube_divisao_por_visitas: z.boolean().optional(),
  clube_dias_alerta_vencimento: z.coerce.number().int().min(1).max(30).optional(),
  clube_comissao_pct_padrao: z
    .union([z.null(), z.coerce.number().min(0).max(100)])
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
    .select(
      "clube_ativo, clube_divisao_por_visitas, clube_dias_alerta_vencimento, clube_comissao_pct_padrao"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      {
        error: error.message.includes("clube_divisao_por_visitas")
          ? "Execute a migration 0018_prompt7_minimo_e_clube.sql no SQL Editor do Supabase."
          : error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    clube_ativo: Boolean(data?.clube_ativo ?? false),
    clube_divisao_por_visitas: Boolean(data?.clube_divisao_por_visitas ?? false),
    clube_dias_alerta_vencimento: Number(data?.clube_dias_alerta_vencimento ?? 5),
    clube_comissao_pct_padrao:
      data?.clube_comissao_pct_padrao === null ||
      data?.clube_comissao_pct_padrao === undefined
        ? null
        : Number(data.clube_comissao_pct_padrao),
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

  const parsed = clubeConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const updatePayload: Record<string, unknown> = {};
  if (parsed.data.clube_ativo !== undefined) {
    updatePayload.clube_ativo = parsed.data.clube_ativo;
  }
  if (parsed.data.clube_divisao_por_visitas !== undefined) {
    updatePayload.clube_divisao_por_visitas = parsed.data.clube_divisao_por_visitas;
  }
  if (parsed.data.clube_dias_alerta_vencimento !== undefined) {
    updatePayload.clube_dias_alerta_vencimento =
      parsed.data.clube_dias_alerta_vencimento;
  }
  if (parsed.data.clube_comissao_pct_padrao !== undefined) {
    updatePayload.clube_comissao_pct_padrao =
      parsed.data.clube_comissao_pct_padrao;
  }
  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ ok: true, noop: true });
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("configuracoes_barbearia")
    .select(
      "clube_ativo, clube_divisao_por_visitas, clube_dias_alerta_vencimento, clube_comissao_pct_padrao"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .update(updatePayload)
    .eq("barbearia_id", ctx.barbearia.id)
    .select(
      "clube_ativo, clube_divisao_por_visitas, clube_dias_alerta_vencimento, clube_comissao_pct_padrao"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "configuracoes_barbearia",
    entidade_id: ctx.barbearia.id,
    acao: "clube_config_alterada",
    antes: before ?? null,
    depois: data,
    motivo: "Atualização de configurações do Clube de assinatura",
  });

  return NextResponse.json(data);
}
