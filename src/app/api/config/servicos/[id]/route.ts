import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const partialServicoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do item.").optional(),
  descricao: z.string().trim().max(300).nullable().optional(),
  tipo: z.enum(["servico", "produto", "bebida"]).optional(),
  duracao_min: z.coerce.number().int().min(0).max(480).optional(),
  preco_centavos: z.coerce.number().int().min(0, "O preço não pode ser negativo.").optional(),
  preco_custo: z.coerce.number().min(0, "O custo não pode ser negativo.").optional(),
  comissao_valor_fixo: z.coerce.number().min(0, "A comissão fixa não pode ser negativa.").nullable().optional(),
  estoque_minimo: z.coerce.number().int().min(0).optional(),
  controlar_estoque: z.boolean().optional(),
  disponivel_online: z.boolean().optional(),
  ativo: z.boolean().optional(),
  expected_updated_at: z.string().optional(),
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

  const parsed = partialServicoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const { expected_updated_at, ...d } = parsed.data;
  if (d.tipo === "servico" && d.duracao_min !== undefined && d.duracao_min < 5) {
    return NextResponse.json(
      { error: "Serviços agendáveis devem durar pelo menos 5 minutos." },
      { status: 400 }
    );
  }
  const updatePayload: Record<string, unknown> = {};
  if (d.nome !== undefined) updatePayload.nome = d.nome;
  if (d.descricao !== undefined) updatePayload.descricao = d.descricao || null;
  if (d.tipo !== undefined) updatePayload.tipo = d.tipo;
  if (d.duracao_min !== undefined) updatePayload.duracao_min = d.duracao_min;
  if (d.preco_centavos !== undefined) updatePayload.preco_centavos = d.preco_centavos;
  if (d.preco_custo !== undefined) {
    updatePayload.preco_custo =
      d.tipo === "servico" ? 0 : Number(d.preco_custo.toFixed(2));
  }
  if (d.comissao_valor_fixo !== undefined) {
    updatePayload.comissao_valor_fixo =
      d.tipo === "servico" || d.tipo === "bebida" || d.comissao_valor_fixo === null
        ? null
        : Number(d.comissao_valor_fixo.toFixed(2));
  }
  if (d.tipo === "servico" || d.tipo === "bebida") {
    updatePayload.comissao_valor_fixo = null;
  }
  if (d.estoque_minimo !== undefined) updatePayload.estoque_minimo = d.estoque_minimo;
  if (d.controlar_estoque !== undefined) {
    updatePayload.controlar_estoque =
      d.tipo === "servico" ? false : d.controlar_estoque;
  }
  if (d.disponivel_online !== undefined) {
    updatePayload.disponivel_online =
      d.tipo !== "servico" ? false : d.disponivel_online;
  }
  if (d.tipo === "produto" || d.tipo === "bebida") {
    updatePayload.disponivel_online = false;
  }
  if (d.ativo !== undefined) updatePayload.ativo = d.ativo;

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ ok: true, noop: true });
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("servicos")
    .select("nome, tipo, preco_centavos, preco_custo, comissao_valor_fixo, ativo")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  let query = supabase
    .from("servicos")
    .update(updatePayload)
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (expected_updated_at) {
    query = query.eq("updated_at", expected_updated_at);
  }

  const { data: servico, error } = await query.select("*").maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!servico && expected_updated_at) {
    return NextResponse.json(
      {
        code: "CONFLITO_VERSAO",
        error:
          "Outra aba alterou este serviço antes de você. Recarregue a lista antes de salvar.",
      },
      { status: 409 }
    );
  }
  if (!servico) {
    return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "servicos",
    entidade_id: servico.id,
    acao: "servico_editado",
    antes: before ?? null,
    depois: {
      nome: servico.nome,
      tipo: servico.tipo,
      preco_centavos: servico.preco_centavos,
      preco_custo: servico.preco_custo,
      comissao_valor_fixo: servico.comissao_valor_fixo,
      ativo: servico.ativo,
    },
    motivo: `Item "${servico.nome}" atualizado`,
  });

  return NextResponse.json({ servico });
}
