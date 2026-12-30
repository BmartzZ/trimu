import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validarPagamentosDivididos } from "@/lib/items-and-cash";
import { getTodayDateStr } from "@/lib/slots";
import { avaliarStatusVale, normalizeCodigoVale, type StatusValePresente } from "@/lib/vales-presente";

const pagamentoLinhaSchema = z.object({
  forma: z.enum([
    "pix",
    "credito",
    "debito",
    "dinheiro",
    "vale_presente",
    "outro",
  ]),
  valor_centavos: z.number().int().positive(),
});

const concluirSchema = z.object({
  formaPagamento: z.enum([
    "pix",
    "cartao_credito",
    "cartao_debito",
    "dinheiro",
    "vale_presente",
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
  pagamentos: z.array(pagamentoLinhaSchema).max(2).optional().nullable(),
  gorjetaCentavos: z.number().int().min(0).optional().default(0),
  gorjetaForma: z
    .enum(["pix", "credito", "debito", "dinheiro", "outro"])
    .optional()
    .nullable(),
  valeCodigo: z.string().trim().max(40).optional().nullable(),
  valeValorCentavos: z.number().int().positive().optional().nullable(),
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

  let formaPrincipal = parsed.data.formaPagamento;
  if (
    parsed.data.pagamentos &&
    parsed.data.valorPagoCentavos !== undefined &&
    parsed.data.valorPagoCentavos !== null
  ) {
    const check = validarPagamentosDivididos({
      valorPagoCentavos: parsed.data.valorPagoCentavos,
      pagamentos: parsed.data.pagamentos,
    });
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    formaPrincipal = check.formaPrincipal;
  }

  const supabase = await createClient();

  // B14: Pré-validação do vale-presente pago antes de concluir a comanda
  const valeCodigoNorm = parsed.data.valeCodigo
    ? normalizeCodigoVale(parsed.data.valeCodigo)
    : "";
  const valeValorCent = parsed.data.valeValorCentavos ?? 0;

  if (valeCodigoNorm && valeValorCent > 0) {
    const { data: valeRow, error: valeErr } = await supabase
      .from("vales_presente")
      .select("id, codigo, saldo_atual, data_validade, status")
      .eq("barbearia_id", ctx.barbearia.id)
      .ilike("codigo", valeCodigoNorm)
      .maybeSingle();

    if (valeErr) {
      return NextResponse.json(
        { error: "Execute a migration 0027_prompt12_historico_e_vales.sql no SQL Editor do Supabase." },
        { status: 500 }
      );
    }
    if (!valeRow) {
      return NextResponse.json(
        { error: "Vale-presente não encontrado nesta barbearia." },
        { status: 404 }
      );
    }
    const saldoCent = Math.round(Number(valeRow.saldo_atual) * 100);
    const todayStr = getTodayDateStr(ctx.barbearia.fuso_horario || "America/Sao_Paulo");
    const st = avaliarStatusVale({
      status: valeRow.status as StatusValePresente,
      saldoCentavos: saldoCent,
      dataValidade: valeRow.data_validade as string,
      todayStr,
    });
    if (st === "cancelado") {
      return NextResponse.json({ error: "Este vale-presente foi cancelado." }, { status: 400 });
    }
    if (st === "expirado") {
      return NextResponse.json({ error: "Este vale-presente está expirado." }, { status: 400 });
    }
    if (saldoCent < valeValorCent) {
      return NextResponse.json(
        { error: "Saldo do vale-presente insuficiente para o valor informado." },
        { status: 400 }
      );
    }
  }

  const { data, error } = await supabase.rpc("concluir_agendamento_v2", {
    p_agendamento_id: id,
    p_forma_pagamento: formaPrincipal,
    p_origem_cliente: parsed.data.origemCliente ?? null,
    p_valor_pago_centavos: parsed.data.valorPagoCentavos ?? null,
    p_motivo_ajuste: parsed.data.motivoAjuste ?? null,
    p_obs_comanda: parsed.data.obsComanda ?? null,
    p_pagamentos:
      parsed.data.pagamentos && parsed.data.pagamentos.length > 0
        ? parsed.data.pagamentos
        : null,
    p_gorjeta_centavos: parsed.data.gorjetaCentavos ?? 0,
    p_gorjeta_forma:
      parsed.data.gorjetaCentavos && parsed.data.gorjetaCentavos > 0
        ? parsed.data.gorjetaForma ?? null
        : null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("PAGAMENTOS_SOMA_INVALIDA")) {
      return NextResponse.json(
        { error: "A soma das formas de pagamento precisa igualar o valor a receber." },
        { status: 400 }
      );
    }
    if (msg.includes("MAXIMO_2_FORMAS_PAGAMENTO")) {
      return NextResponse.json(
        { error: "É permitido dividir em no máximo 2 formas de pagamento." },
        { status: 400 }
      );
    }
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
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível concluir o atendimento." },
      { status: 400 }
    );
  }

  // B14: Consome o vale-presente atomicamente (FOR UPDATE) após concluir a comanda
  if (valeCodigoNorm && valeValorCent > 0) {
    const { data: valeRes, error: consumeErr } = await supabase.rpc(
      "consumir_vale_presente_comanda",
      {
        p_codigo: valeCodigoNorm,
        p_comanda_id: id,
        p_valor_centavos: valeValorCent,
      }
    );
    if (consumeErr) {
      return NextResponse.json(
        {
          error:
            "Comanda concluída, mas não foi possível abater o vale-presente automaticamente. Confira o saldo em /app/vales.",
          warning: consumeErr.message,
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ ...(data as Record<string, unknown>), vale: valeRes });
  }

  return NextResponse.json(data);
}
