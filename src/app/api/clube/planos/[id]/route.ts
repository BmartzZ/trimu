import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const partialPlanoSchema = z.object({
  nome: z.string().trim().min(2).max(100).optional(),
  descricao: z.string().trim().max(300).nullable().optional(),
  valor_mensal: z.coerce.number().positive().optional(),
  validade_dias: z.coerce.number().int().min(1).max(365).optional(),
  servicos_incluidos: z.array(z.string().uuid()).optional(),
  ativo: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = partialPlanoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const updatePayload: Record<string, unknown> = {};
  if (parsed.data.nome !== undefined) updatePayload.nome = parsed.data.nome;
  if (parsed.data.descricao !== undefined) {
    updatePayload.descricao = parsed.data.descricao || null;
  }
  if (parsed.data.valor_mensal !== undefined) {
    updatePayload.valor_mensal = Number(parsed.data.valor_mensal.toFixed(2));
  }
  if (parsed.data.validade_dias !== undefined) {
    updatePayload.validade_dias = parsed.data.validade_dias;
  }
  if (parsed.data.servicos_incluidos !== undefined) {
    updatePayload.servicos_incluidos = parsed.data.servicos_incluidos;
  }
  if (parsed.data.ativo !== undefined) updatePayload.ativo = parsed.data.ativo;

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ ok: true, noop: true });
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("planos_clube")
    .select("nome, valor_mensal, validade_dias, servicos_incluidos, ativo")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  const { data: plano, error } = await supabase
    .from("planos_clube")
    .update(updatePayload)
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!plano) {
    return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "planos_clube",
    entidade_id: plano.id,
    acao: "plano_editado",
    antes: before ?? null,
    depois: {
      nome: plano.nome,
      valor_mensal: Number(plano.valor_mensal),
      validade_dias: plano.validade_dias,
      ativo: plano.ativo,
    },
    motivo:
      parsed.data.ativo === false && before?.ativo === true
        ? `Plano "${plano.nome}" arquivado`
        : parsed.data.ativo === true && before?.ativo === false
          ? `Plano "${plano.nome}" reativado`
          : `Plano "${plano.nome}" atualizado`,
  });

  return NextResponse.json({
    plano: { ...plano, valor_mensal: Number(plano.valor_mensal) },
  });
}
