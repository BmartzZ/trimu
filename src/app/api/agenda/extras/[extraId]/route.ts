import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { verificarPinAdmin } from "@/lib/security/pin-server";

const overrideSchema = z.object({
  comissaoCentavos: z.number().int().min(0).nullable(),
  motivo: z.string().trim().max(300).optional().nullable(),
  pin: z.string().trim().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ extraId: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Somente o administrador (dono) pode ajustar a comissão do item." },
      { status: 403 }
    );
  }

  const { extraId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = overrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Ajuste inválido." },
      { status: 400 }
    );
  }

  const motivoLimpo = (parsed.data.motivo ?? "").trim();
  if (parsed.data.comissaoCentavos !== null && motivoLimpo.length < 2) {
    return NextResponse.json(
      { error: "Informe o motivo do ajuste manual de comissão." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: extraRow } = await supabase
    .from("agendamento_extras")
    .select("id, agendamento_id")
    .eq("id", extraId)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!extraRow) {
    return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  }

  const { data: ag } = await supabase
    .from("agendamentos")
    .select("id, status")
    .eq("id", extraRow.agendamento_id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  // Se a comanda já estiver fechada, exige PIN do admin (S6/B2)
  if (ag?.status === "concluido") {
    const pinCheck = await verificarPinAdmin({
      perfilId: ctx.userId,
      barbeariaId: ctx.barbearia.id,
      pin: parsed.data.pin ?? "",
      entidade: "agendamento_extras",
      entidadeId: extraId,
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

  const { data, error } = await supabase.rpc("ajustar_comissao_extra", {
    p_extra_id: extraId,
    p_comissao_centavos: parsed.data.comissaoCentavos,
    p_motivo: motivoLimpo || null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("COMANDA_FECHADA")) {
      return NextResponse.json(
        {
          error:
            "Comanda fechada — para ajustar a comissão do item, reabra com o PIN do administrador.",
        },
        { status: 409 }
      );
    }
    if (msg.includes("SOMENTE_DONO")) {
      return NextResponse.json(
        { error: "Somente o dono pode ajustar a comissão do item." },
        { status: 403 }
      );
    }
    if (msg.includes("MOTIVO_OBRIGATORIO")) {
      return NextResponse.json(
        { error: "Informe o motivo do ajuste." },
        { status: 400 }
      );
    }
    if (msg.includes("ajustar_comissao_extra")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível ajustar a comissão." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ extraId: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { extraId } = await context.params;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("remover_extra_agendamento", {
    p_extra_id: extraId,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("COMANDA_FECHADA")) {
      return NextResponse.json(
        {
          error:
            "Esta comanda já está fechada. Para remover itens, reabra com o PIN do administrador.",
        },
        { status: 409 }
      );
    }
    if (msg.includes("STATUS_INVALIDO")) {
      return NextResponse.json(
        { error: "Apenas comandas em aberto podem ter itens removidos." },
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
    return NextResponse.json(
      { error: "Não foi possível remover o extra." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
