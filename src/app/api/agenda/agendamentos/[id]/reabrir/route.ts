import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reabrir_agendamento", {
    p_agendamento_id: id,
  });

  if (error) {
    const msg = error.message;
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

  return NextResponse.json(data);
}
