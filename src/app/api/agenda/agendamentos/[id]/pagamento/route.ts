import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verificarPinAdmin } from "@/lib/security/pin-server";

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
  pin: z.string().trim().optional(),
  motivo: z.string().trim().max(300).optional(),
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
  const { data: ag } = await supabase
    .from("agendamentos")
    .select("id, status, forma_pagamento, origem_cliente")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!ag) {
    return NextResponse.json({ error: "Atendimento não encontrado." }, { status: 404 });
  }

  // B2 + S6: alterar pagamento de comanda já concluída exige DONO + motivo + PIN
  // (exceção: ajuste rápido de origem quando origem_cliente era 'nao_informada' e forma não muda)
  const apenasDefiniuOrigemInicial =
    ag.origem_cliente === "nao_informada" &&
    ag.forma_pagamento === parsed.data.formaPagamento &&
    parsed.data.origemCliente !== "nao_informada";

  const exigePin = ag.status === "concluido" && !apenasDefiniuOrigemInicial;

  if (exigePin) {
    if (ctx.perfil.papel !== "dono") {
      return NextResponse.json(
        { error: "Somente o administrador (dono) pode corrigir uma comanda fechada." },
        { status: 403 }
      );
    }
    const motivo = (parsed.data.motivo ?? "").trim();
    if (motivo.length < 3) {
      return NextResponse.json(
        { error: "Informe o motivo da correção." },
        { status: 400 }
      );
    }
    const pinCheck = await verificarPinAdmin({
      perfilId: ctx.userId,
      barbeariaId: ctx.barbearia.id,
      pin: parsed.data.pin ?? "",
      entidade: "agendamentos",
      entidadeId: id,
    });
    if (!pinCheck.ok) {
      return NextResponse.json(
        {
          error: pinCheck.error,
          code: pinCheck.code,
          tentativasRestantes: pinCheck.tentativasRestantes,
          bloqueadoAte: pinCheck.bloqueadoAte,
        },
        { status: pinCheck.status }
      );
    }
  }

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

  if (exigePin) {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      entidade: "agendamentos",
      entidade_id: id,
      acao: "pagamento_corrigido_com_pin",
      antes: {
        forma_pagamento: ag.forma_pagamento,
        origem_cliente: ag.origem_cliente,
      },
      depois: {
        forma_pagamento: parsed.data.formaPagamento,
        origem_cliente: parsed.data.origemCliente,
      },
      motivo: (parsed.data.motivo ?? "").trim(),
    });
  }

  return NextResponse.json(data);
}
