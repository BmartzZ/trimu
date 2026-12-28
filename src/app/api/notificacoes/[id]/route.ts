import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { error } = await supabase
    .from("notificacoes")
    .update({ lida: true, lida_em: new Date().toISOString() })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("perfil_id", ctx.userId);

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível atualizar notificação." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
