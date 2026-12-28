import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const fecharSchema = z.object({
  barbeiroId: z.string().uuid(),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observacoes: z.string().trim().max(240).optional(),
});

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = fecharSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados de período inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fechar_semana_comissao", {
    p_barbeiro_id: parsed.data.barbeiroId,
    p_periodo_inicio: parsed.data.inicio,
    p_periodo_fim: parsed.data.fim,
    p_observacoes: parsed.data.observacoes ?? null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("SEMANA_JA_PAGA")) {
      return NextResponse.json(
        { error: "Esta semana já está marcada como paga." },
        { status: 409 }
      );
    }
    if (msg.includes("fechar_semana_comissao")) {
      return NextResponse.json(
        { error: "Execute a migration 0008_fechamento_semanal.sql no Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Não foi possível fechar a semana." }, { status: 400 });
  }

  return NextResponse.json(data);
}
