import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  motivo: z.string().trim().max(200).optional(),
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

  const parsed = bodySchema.safeParse(body);
  const motivo = parsed.success ? parsed.data.motivo ?? null : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancelar_agendamento_interno", {
    p_agendamento_id: id,
    p_motivo: motivo,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SEM_PERMISSAO")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    if (msg.includes("AGENDAMENTO_JA_ENCERRADO")) {
      return NextResponse.json(
        { error: "Este atendimento já foi encerrado." },
        { status: 409 }
      );
    }
    if (msg.includes("AGENDAMENTO_NAO_ENCONTRADO")) {
      return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ error: "Erro ao cancelar." }, { status: 500 });
  }

  return NextResponse.json(data);
}
