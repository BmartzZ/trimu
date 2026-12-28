import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();

  let query = supabase
    .from("bloqueios_agenda")
    .delete()
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (ctx.perfil.papel !== "dono") {
    if (!ctx.barbeiro) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    query = query.eq("barbeiro_id", ctx.barbeiro.id);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
