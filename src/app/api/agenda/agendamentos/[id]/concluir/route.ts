import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const concluirSchema = z.object({
  formaPagamento: z.enum([
    "pix",
    "cartao_credito",
    "cartao_debito",
    "dinheiro",
    "outro",
  ]),
  origemCliente: z
    .enum(["instagram", "google", "ads", "porta", "indicacao", "nao_informada"])
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = concluirSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Selecione uma forma de pagamento." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("concluir_agendamento", {
    p_agendamento_id: id,
    p_forma_pagamento: parsed.data.formaPagamento,
    p_origem_cliente: parsed.data.origemCliente ?? null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SEMANA_FECHADA")) {
      return NextResponse.json(
        { error: "Esta semana já foi fechada pelo dono." },
        { status: 403 }
      );
    }
    if (msg.includes("SEM_PERMISSAO")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    if (msg.includes("concluir_agendamento")) {
      return NextResponse.json(
        { error: "Execute a migration 0006_fechamento_perdas.sql no Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível concluir o atendimento." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
