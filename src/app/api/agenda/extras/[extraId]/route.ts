import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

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
