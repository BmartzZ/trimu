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
  valorPagoCentavos: z.number().int().min(0).optional().nullable(),
  motivoAjuste: z
    .enum([
      "visita_clube",
      "cliente_modelo",
      "voucher_cortesia",
      "vale_presente",
      "fidelidade",
      "desconto",
      "outro",
    ])
    .optional()
    .nullable(),
  obsComanda: z.string().trim().max(500).optional().nullable(),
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
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  if (
    parsed.data.motivoAjuste === "outro" &&
    (!parsed.data.obsComanda || parsed.data.obsComanda.trim().length < 2)
  ) {
    return NextResponse.json(
      { error: 'Descreva o motivo nas notas quando selecionar "Outro".' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("concluir_agendamento_v2", {
    p_agendamento_id: id,
    p_forma_pagamento: parsed.data.formaPagamento,
    p_origem_cliente: parsed.data.origemCliente ?? null,
    p_valor_pago_centavos: parsed.data.valorPagoCentavos ?? null,
    p_motivo_ajuste: parsed.data.motivoAjuste ?? null,
    p_obs_comanda: parsed.data.obsComanda ?? null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("MOTIVO_AJUSTE_OBRIGATORIO")) {
      return NextResponse.json(
        {
          error:
            "Selecione o motivo obrigatório para fechar comanda zerada ou com desconto.",
        },
        { status: 400 }
      );
    }
    if (msg.includes("OBS_OBRIGATORIA_OUTRO")) {
      return NextResponse.json(
        { error: 'Descreva o motivo nas notas quando escolher "Outro".' },
        { status: 400 }
      );
    }
    if (msg.includes("VALOR_PAGO_INVALIDO")) {
      return NextResponse.json(
        { error: "O valor a receber não pode ser negativo." },
        { status: 400 }
      );
    }
    if (msg.includes("SEMANA_FECHADA")) {
      return NextResponse.json(
        { error: "Esta semana já foi fechada pelo dono." },
        { status: 403 }
      );
    }
    if (msg.includes("SEM_PERMISSAO")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    if (msg.includes("concluir_agendamento_v2")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0014_comanda_editavel_remarcar.sql no SQL Editor do Supabase.",
        },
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
