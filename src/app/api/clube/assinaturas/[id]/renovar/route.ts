import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  calcularComissaoClubeHalfUp,
  calcularDataVencimentoClube,
} from "@/lib/club-and-minimum";

const renovarSchema = z.object({
  data_pagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  forma_pagamento: z
    .enum(["pix", "credito", "debito", "dinheiro", "outro"])
    .default("pix"),
  barbeiro_vendedor_id: z.string().uuid().nullable().optional(),
  valor_pago: z.coerce.number().min(0).optional(),
  observacoes: z.string().trim().max(300).nullable().optional(),
});

export async function POST(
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

  const parsed = renovarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const [{ data: antiga }, { data: cfg }] = await Promise.all([
    supabase
      .from("assinaturas_clube")
      .select("*, plano:planos_clube(id, nome, valor_mensal, validade_dias)")
      .eq("id", id)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("configuracoes_barbearia")
      .select("clube_divisao_por_visitas, clube_comissao_pct_padrao")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
  ]);

  if (!antiga) {
    return NextResponse.json(
      { error: "Assinatura não encontrada." },
      { status: 404 }
    );
  }

  const plObj = (Array.isArray(antiga.plano) ? antiga.plano[0] : antiga.plano) as {
    id: string;
    nome: string;
    valor_mensal: number;
    validade_dias: number;
  } | null;

  const vendedorId =
    parsed.data.barbeiro_vendedor_id !== undefined
      ? parsed.data.barbeiro_vendedor_id
      : antiga.barbeiro_vendedor_id;

  let pctSnapshot = Number(antiga.comissao_pct_snapshot ?? 0);
  if (
    cfg?.clube_comissao_pct_padrao !== null &&
    cfg?.clube_comissao_pct_padrao !== undefined
  ) {
    pctSnapshot = Number(cfg.clube_comissao_pct_padrao);
  } else if (vendedorId) {
    const { data: v } = await supabase
      .from("barbeiros")
      .select("comissao_servico_pct")
      .eq("id", vendedorId)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle();
    if (v) pctSnapshot = Number(v.comissao_servico_pct ?? 0);
  }

  const valorPagoReais =
    parsed.data.valor_pago !== undefined
      ? Number(parsed.data.valor_pago.toFixed(2))
      : Number(plObj?.valor_mensal ?? antiga.valor_pago);
  const valorPagoCentavos = Math.round(valorPagoReais * 100);
  // Regra 5.6: mesmo em renovação antecipada, os novos dias começam NA DATA DO NOVO PAGAMENTO
  const novoVencimento = calcularDataVencimentoClube(
    parsed.data.data_pagamento,
    plObj?.validade_dias ?? 30
  );
  const comissaoCentavos = calcularComissaoClubeHalfUp(
    valorPagoCentavos,
    pctSnapshot
  );

  await supabase
    .from("assinaturas_clube")
    .update({ status: "renovada" })
    .eq("id", antiga.id)
    .eq("barbearia_id", ctx.barbearia.id);

  const { data: nova, error } = await supabase
    .from("assinaturas_clube")
    .insert({
      barbearia_id: ctx.barbearia.id,
      cliente_id: antiga.cliente_id,
      plano_id: antiga.plano_id,
      data_pagamento: parsed.data.data_pagamento,
      data_vencimento: novoVencimento,
      barbeiro_vendedor_id: vendedorId ?? null,
      status: "ativa",
      valor_pago: valorPagoReais,
      forma_pagamento: parsed.data.forma_pagamento,
      comissao_total_centavos: comissaoCentavos,
      comissao_pct_snapshot: pctSnapshot,
      divisao_por_visitas_snapshot: Boolean(
        cfg?.clube_divisao_por_visitas ?? antiga.divisao_por_visitas_snapshot
      ),
      renovada_de_id: antiga.id,
      observacoes: parsed.data.observacoes || null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "assinaturas_clube",
    entidade_id: nova.id,
    acao: "clube_renovado",
    antes: {
      assinatura_anterior_id: antiga.id,
      data_vencimento_anterior: antiga.data_vencimento,
    },
    depois: {
      data_pagamento: parsed.data.data_pagamento,
      data_vencimento: novoVencimento,
      valor_pago: valorPagoReais,
      comissao_total_centavos: comissaoCentavos,
    },
    motivo: "Renovação de assinatura do Clube",
  });

  return NextResponse.json({ assinatura: nova }, { status: 201 });
}
