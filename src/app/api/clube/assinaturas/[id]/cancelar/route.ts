import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const cancelarSchema = z.object({
  motivo: z.string().trim().max(240).optional().nullable(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = cancelarSchema.safeParse(body);
  const motivoLimpo = parsed.success
    ? parsed.data.motivo?.trim() || null
    : null;

  const supabase = await createClient();
  const { data: atual } = await supabase
    .from("assinaturas_clube")
    .select("id, status, cliente_id, plano_id, valor_pago, data_vencimento, observacoes")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!atual) {
    return NextResponse.json(
      { error: "Assinatura não encontrada." },
      { status: 404 }
    );
  }

  if (atual.status === "cancelada") {
    return NextResponse.json({ ok: true, assinatura: atual });
  }

  const novaObs = motivoLimpo
    ? [atual.observacoes, `Cancelada: ${motivoLimpo}`].filter(Boolean).join(" | ")
    : atual.observacoes;

  const { data: updated, error } = await supabase
    .from("assinaturas_clube")
    .update({
      status: "cancelada",
      observacoes: novaObs || null,
    })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "assinaturas_clube",
    entidade_id: id,
    acao: "clube_assinatura_cancelada",
    antes: {
      status: atual.status,
      data_vencimento: atual.data_vencimento,
      valor_pago: atual.valor_pago,
    },
    depois: {
      status: "cancelada",
      motivo: motivoLimpo,
    },
    motivo: motivoLimpo || "Assinante removido do ciclo do Clube",
  });

  return NextResponse.json({ ok: true, assinatura: updated });
}
