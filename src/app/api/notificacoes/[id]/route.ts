import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { error: "Identificador de notificação inválido." },
      { status: 400 }
    );
  }

  let lida = true;
  try {
    const text = await request.text();
    if (text) {
      const body = JSON.parse(text) as { lida?: unknown };
      if (typeof body.lida === "boolean") {
        lida = body.lida;
      }
    }
  } catch {
    // corpo vazio ou opcional -> assume lida = true
  }

  const lidaEm = lida ? new Date().toISOString() : null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("notificacoes")
    .update({ lida, lida_em: lidaEm })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("perfil_id", ctx.userId)
    .select("id, lida, lida_em")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível atualizar notificação." },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Notificação não encontrada." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    notificacao: data,
  });
}
