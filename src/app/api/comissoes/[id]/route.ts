import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reabrir_fechamento_semana", {
    p_fechamento_id: id,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SEMANA_JA_PAGA")) {
      return NextResponse.json(
        { error: "Fechamento já pago não pode ser desbloqueado." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível desbloquear a semana." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
