import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  resolverTodos: z.boolean().optional(),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx || ctx.perfil.papel !== "dono") {
    return NextResponse.json({ errors: [] });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("system_errors")
    .select("id, origem, rota, mensagem, digest, created_at")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("resolvido", false)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    return NextResponse.json({ errors: [] });
  }

  return NextResponse.json({ errors: data ?? [] });
}

export async function PATCH(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  if (parsed.data.resolverTodos) {
    await supabase
      .from("system_errors")
      .update({ resolvido: true })
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("resolvido", false);
  } else if (parsed.data.id) {
    await supabase
      .from("system_errors")
      .update({ resolvido: true })
      .eq("id", parsed.data.id)
      .eq("barbearia_id", ctx.barbearia.id);
  }

  return NextResponse.json({ ok: true });
}
