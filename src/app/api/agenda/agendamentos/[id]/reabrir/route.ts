import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verificarPinAdmin } from "@/lib/security/pin-server";

const reabrirBodySchema = z.object({
  pin: z.string().trim().optional(),
  motivo: z.string().trim().max(300).optional(),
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
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = reabrirBodySchema.safeParse(body);
  const pin = parsed.success ? (parsed.data.pin ?? "") : "";
  const motivo = parsed.success ? (parsed.data.motivo ?? "").trim() : "";

  const supabase = await createClient();
  const { data: ag } = await supabase
    .from("agendamentos")
    .select(
      "id, status, inicio, fim, valor_tabela, desconto, valor_pago, comissao_calculada, motivo_ajuste, obs_comanda"
    )
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!ag) {
    return NextResponse.json(
      { error: "Atendimento não encontrado." },
      { status: 404 }
    );
  }

  // B2 + S6: Reabrir comanda JÁ CONCLUÍDA exige perfil DONO + motivo + PIN válido!
  if (ag.status === "concluido") {
    if (ctx.perfil.papel !== "dono") {
      return NextResponse.json(
        { error: "Somente o administrador (dono) pode reabrir uma comanda fechada." },
        { status: 403 }
      );
    }
    if (motivo.length < 3) {
      return NextResponse.json(
        { error: "Informe o motivo para reabrir esta comanda fechada." },
        { status: 400 }
      );
    }
    const pinCheck = await verificarPinAdmin({
      perfilId: ctx.userId,
      barbeariaId: ctx.barbearia.id,
      pin,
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

  const { data, error } = await supabase.rpc("reabrir_agendamento", {
    p_agendamento_id: id,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SOMENTE_DONO_REABRE")) {
      return NextResponse.json(
        { error: "Somente o administrador (dono) pode reabrir uma comanda fechada." },
        { status: 403 }
      );
    }
    if (msg.includes("HORARIO_OCUPADO")) {
      return NextResponse.json(
        { error: "Este horário já foi ocupado por outro agendamento." },
        { status: 409 }
      );
    }
    if (msg.includes("SEMANA_FECHADA")) {
      return NextResponse.json(
        { error: "Semana já fechada. Somente o dono pode reabrir." },
        { status: 403 }
      );
    }
    if (msg.includes("SEM_PERMISSAO")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Não foi possível reabrir o atendimento." },
      { status: 400 }
    );
  }

  // B14: Estorna automaticamente saldo de vale-presente vinculado a esta comanda (se houver)
  if (ag.status === "concluido") {
    await supabase.rpc("estornar_vale_presente_comanda", {
      p_comanda_id: id,
    });
  }

  // Registra motivo explícito e snapshot antes/depois em audit_logs
  if (ag.status === "concluido") {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      entidade: "agendamentos",
      entidade_id: id,
      acao: "comanda_reaberta_com_pin",
      antes: {
        status: ag.status,
        valor_tabela: ag.valor_tabela,
        desconto: ag.desconto,
        valor_pago: ag.valor_pago,
        comissao_calculada: ag.comissao_calculada,
        motivo_ajuste: ag.motivo_ajuste,
      },
      depois: { status: "agendado", reaberto_por_pin: true },
      motivo,
    });
  }

  return NextResponse.json(data);
}
