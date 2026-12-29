import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const putSchema = z.object({
  modo_rodizio: z.enum(["menos_atendimentos", "fila_ordem"]).optional(),
  ordens_fila: z
    .array(
      z.object({
        barbeiro_id: z.string().uuid(),
        ordem_fila_rodizio: z.number().int().min(0).max(9999),
      })
    )
    .optional(),
  vinculos: z
    .array(
      z.object({
        barbeiro_id: z.string().uuid(),
        servico_id: z.string().uuid(),
        habilitado: z.boolean(),
        duracao_min_custom: z.number().int().min(5).max(480).nullable(),
      })
    )
    .optional(),
});

function isMissingMigrationError(msg: string | undefined): boolean {
  if (!msg) return false;
  return (
    msg.includes("barbeiro_servicos") ||
    msg.includes("modo_rodizio") ||
    msg.includes("ordem_fila_rodizio") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const supabase = await createClient();
  const [vinculosRes, servicosRes, barbeirosRes, cfgRes] = await Promise.all([
    supabase
      .from("barbeiro_servicos")
      .select("barbeiro_id, servico_id, habilitado, duracao_min_custom")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("servicos")
      .select("id, nome, duracao_min, preco_centavos, categoria_padrao, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico")
      .order("ordem", { ascending: true }),
    supabase
      .from("barbeiros")
      .select("id, nome, apelido, ativo, ordem, ordem_fila_rodizio, ultima_atribuicao_rodizio_em")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true }),
    supabase
      .from("configuracoes_barbearia")
      .select("modo_rodizio")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
  ]);

  const migrationPendente =
    isMissingMigrationError(vinculosRes.error?.message) ||
    isMissingMigrationError(cfgRes.error?.message) ||
    isMissingMigrationError(barbeirosRes.error?.message);

  // Fallback caso 0022 ainda não tenha sido executada
  let barbeiros = barbeirosRes.data ?? [];
  if (barbeirosRes.error && isMissingMigrationError(barbeirosRes.error.message)) {
    const fb = await supabase
      .from("barbeiros")
      .select("id, nome, apelido, ativo, ordem")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true });
    barbeiros = (fb.data ?? []).map((b, i) => ({
      ...b,
      ordem_fila_rodizio: i,
      ultima_atribuicao_rodizio_em: null,
    }));
  }

  return NextResponse.json({
    migrationPendente,
    modo_rodizio:
      (cfgRes.data as { modo_rodizio?: string } | null)?.modo_rodizio === "fila_ordem"
        ? "fila_ordem"
        : "menos_atendimentos",
    barbeiros,
    servicos: servicosRes.data ?? [],
    vinculos: vinculosRes.error ? [] : (vinculosRes.data ?? []),
  });
}

export async function PUT(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Apenas o dono pode configurar serviços e rodízio." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const admin = createAdminClient();

  if (d.modo_rodizio) {
    const { error } = await admin
      .from("configuracoes_barbearia")
      .update({ modo_rodizio: d.modo_rodizio })
      .eq("barbearia_id", ctx.barbearia.id);
    if (error) {
      if (isMissingMigrationError(error.message)) {
        return NextResponse.json(
          { error: "Execute a migration 0022_prompt9_agenda_e_publico.sql no SQL Editor do Supabase." },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: "Erro ao salvar modo de rodízio." }, { status: 500 });
    }
  }

  if (d.ordens_fila && d.ordens_fila.length > 0) {
    for (const item of d.ordens_fila) {
      const { error } = await admin
        .from("barbeiros")
        .update({ ordem_fila_rodizio: item.ordem_fila_rodizio })
        .eq("id", item.barbeiro_id)
        .eq("barbearia_id", ctx.barbearia.id);
      if (error && isMissingMigrationError(error.message)) {
        return NextResponse.json(
          { error: "Execute a migration 0022_prompt9_agenda_e_publico.sql no SQL Editor do Supabase." },
          { status: 500 }
        );
      }
    }
  }

  if (d.vinculos && d.vinculos.length > 0) {
    const rows = d.vinculos.map((v) => ({
      barbearia_id: ctx.barbearia.id,
      barbeiro_id: v.barbeiro_id,
      servico_id: v.servico_id,
      habilitado: v.habilitado,
      duracao_min_custom: v.duracao_min_custom,
    }));

    const { error } = await admin
      .from("barbeiro_servicos")
      .upsert(rows, { onConflict: "barbeiro_id,servico_id" });

    if (error) {
      if (isMissingMigrationError(error.message)) {
        return NextResponse.json(
          { error: "Execute a migration 0022_prompt9_agenda_e_publico.sql no SQL Editor do Supabase." },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: "Erro ao salvar serviços do barbeiro." }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
