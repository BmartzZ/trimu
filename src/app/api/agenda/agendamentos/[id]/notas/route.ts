import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const notasSchema = z.object({
  obsComanda: z.string().trim().max(500).nullable(),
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

  const parsed = notasSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "A nota da comanda deve ter até 500 caracteres." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_obs_comanda", {
    p_agendamento_id: id,
    p_obs_comanda: parsed.data.obsComanda ?? null,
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
    if (msg.includes("salvar_obs_comanda")) {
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
        error: `Não foi possível salvar a nota da comanda.${
          process.env.NODE_ENV !== "production" ? ` (${msg})` : ""
        }`,
      },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
