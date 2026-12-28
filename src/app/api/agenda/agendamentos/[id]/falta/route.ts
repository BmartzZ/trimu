import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const faltaSchema = z.object({
  observacao: z.string().trim().max(200).optional(),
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

  const parsed = faltaSchema.safeParse(body);
  const obs = parsed.success ? (parsed.data.observacao ?? null) : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("marcar_falta", {
    p_agendamento_id: id,
    p_observacao: obs,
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
    if (msg.includes("marcar_falta")) {
      return NextResponse.json(
        { error: "Execute a migration 0006_fechamento_perdas.sql no Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível registrar falta." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
