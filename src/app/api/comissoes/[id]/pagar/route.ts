import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(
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
  const { data, error } = await supabase.rpc("marcar_fechamento_pago", {
    p_fechamento_id: id,
  });

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível marcar como pago." },
      { status: 400 }
    );
  }

  return NextResponse.json(data);
}
