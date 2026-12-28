import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const updateSchema = z.object({
  formaPagamento: z.enum([
    "pix",
    "cartao_credito",
    "cartao_debito",
    "dinheiro",
    "outro",
  ]),
  origemCliente: z.enum([
    "instagram",
    "google",
    "ads",
    "porta",
    "indicacao",
    "nao_informada",
  ]),
});

export async function PATCH(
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

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("atualizar_pagamento_origem", {
    p_agendamento_id: id,
    p_forma_pagamento: parsed.data.formaPagamento,
    p_origem_cliente: parsed.data.origemCliente,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SEMANA_FECHADA")) {
      return NextResponse.json(
        { error: "Semana já fechada pelo dono." },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível atualizar pagamento/origem." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
