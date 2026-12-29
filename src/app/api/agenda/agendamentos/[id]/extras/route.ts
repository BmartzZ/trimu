import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const extraSchema = z.discriminatedUnion("modo", [
  z.object({
    modo: z.literal("catalogo"),
    servicoId: z.string().uuid(),
    quantidade: z.coerce.number().int().min(1).max(99).optional().default(1),
  }),
  z.object({
    modo: z.literal("livre"),
    descricao: z.string().trim().min(2, "Descreva o extra ou produto.").max(120),
    valorCentavos: z.coerce
      .number()
      .int()
      .positive("Informe um valor maior que zero."),
    quantidade: z.coerce.number().int().min(1).max(99).optional().default(1),
    tipoItem: z.enum(["produto", "bebida"]).optional().default("produto"),
  }),
]);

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

  const parsed = extraSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Extra inválido." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const rpcArgs =
    parsed.data.modo === "catalogo"
      ? {
          p_agendamento_id: id,
          p_servico_id: parsed.data.servicoId,
          p_descricao: null,
          p_valor_centavos: null,
          p_quantidade: parsed.data.quantidade,
          p_tipo_item: null,
        }
      : {
          p_agendamento_id: id,
          p_servico_id: null,
          p_descricao: parsed.data.descricao,
          p_valor_centavos: parsed.data.valorCentavos,
          p_quantidade: parsed.data.quantidade,
          p_tipo_item: parsed.data.tipoItem,
        };

  const { data, error } = await supabase.rpc(
    "adicionar_extra_agendamento",
    rpcArgs
  );

  if (error) {
    const msg = error.message;
    if (msg.includes("COMANDA_FECHADA")) {
      return NextResponse.json(
        {
          error:
            "Esta comanda já está fechada. Para adicionar itens, reabra com o PIN do administrador.",
        },
        { status: 409 }
      );
    }
    if (msg.includes("STATUS_INVALIDO")) {
      return NextResponse.json(
        { error: "Apenas comandas em aberto podem receber itens." },
        { status: 409 }
      );
    }
    if (msg.includes("SEMANA_FECHADA")) {
      return NextResponse.json(
        { error: "Semana já fechada pelo dono." },
        { status: 403 }
      );
    }
    if (msg.includes("SEM_PERMISSAO")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    if (msg.includes("adicionar_extra_agendamento")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível lançar o item." },
      { status: 400 }
    );
  }

  return NextResponse.json(data, { status: 201 });
}
