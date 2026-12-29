import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { localDateTimeToUtcDate } from "@/lib/slots";

const remarcarSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido."),
  barbeiroId: z.string().uuid("Barbeiro inválido.").optional().nullable(),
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

  const parsed = remarcarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique data e horário." },
      { status: 400 }
    );
  }

  const novoInicioUtc = localDateTimeToUtcDate(
    parsed.data.data,
    parsed.data.hora,
    ctx.barbearia.fuso_horario
  );

  const novoBarbeiroId =
    ctx.perfil.papel === "dono"
      ? (parsed.data.barbeiroId ?? null)
      : (ctx.barbeiro?.id ?? null);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remarcar_agendamento_interno", {
    p_agendamento_id: id,
    p_novo_barbeiro_id: novoBarbeiroId,
    p_novo_inicio: novoInicioUtc.toISOString(),
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("HORARIO_OCUPADO")) {
      return NextResponse.json(
        {
          error:
            "Já existe outro atendimento nesse horário para este barbeiro. Escolha outro horário.",
        },
        { status: 409 }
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
    if (msg.includes("STATUS_INVALIDO")) {
      return NextResponse.json(
        { error: "Apenas horários abertos podem ser remarcados." },
        { status: 409 }
      );
    }
    if (msg.includes("BARBEIRO_INVALIDO")) {
      return NextResponse.json(
        { error: "Barbeiro inválido ou inativo." },
        { status: 400 }
      );
    }
    if (msg.includes("remarcar_agendamento_interno")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0014_comanda_editavel_remarcar.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    if (msg.includes("agendamento_eventos_tipo_check")) {
      return NextResponse.json(
        {
          error:
            "Banco pendente de atualização (execute a migration 0020_ajustes_jessica.sql no Supabase).",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      {
        error: `Não foi possível remarcar este horário.${
          process.env.NODE_ENV !== "production" ? ` (${msg})` : ""
        }`,
      },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
