import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const patchSchema = z.object({
  acao: z.literal("cancelar"),
  motivo: z.string().trim().min(2, "Informe o motivo do cancelamento.").max(300),
});

export async function GET(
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
  const [{ data: vale }, { data: movs }] = await Promise.all([
    supabase
      .from("vales_presente")
      .select("*")
      .eq("id", id)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("movimentacoes_vale_presente")
      .select("id, comanda_id, tipo, valor, observacao, created_at")
      .eq("vale_id", id)
      .eq("barbearia_id", ctx.barbearia.id)
      .order("created_at", { ascending: false }),
  ]);

  if (!vale) {
    return NextResponse.json({ error: "Vale-presente não encontrado." }, { status: 404 });
  }

  return NextResponse.json({
    vale,
    movimentacoes: (movs ?? []).map((m) => ({
      ...m,
      valor_centavos: Math.round(Number(m.valor) * 100),
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Somente o dono pode cancelar vales." }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: vale } = await supabase
    .from("vales_presente")
    .select("*")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!vale) {
    return NextResponse.json({ error: "Vale-presente não encontrado." }, { status: 404 });
  }
  if (vale.status === "cancelado") {
    return NextResponse.json({ error: "Este vale já está cancelado." }, { status: 400 });
  }
  if (Number(vale.saldo_atual) < Number(vale.valor_inicial)) {
    return NextResponse.json(
      { error: "Não é possível cancelar um vale que já teve uso parcial ou total." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await supabase
    .from("vales_presente")
    .update({ status: "cancelado" })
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
    entidade: "vales_presente",
    entidade_id: id,
    acao: "vale_cancelado",
    antes: { status: vale.status, saldo_atual: vale.saldo_atual },
    depois: { status: "cancelado", saldo_atual: updated.saldo_atual },
    motivo: parsed.data.motivo,
  });

  return NextResponse.json({ ok: true, vale: updated });
}
