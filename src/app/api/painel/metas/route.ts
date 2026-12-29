import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const metaSchema = z.object({
  mes_ano: z.string().regex(/^\d{4}-\d{2}$/, "Mês inválido."),
  barbeiro_id: z.string().uuid().nullable().optional(),
  meta_servicos_centavos: z.number().int().min(0).default(0),
  meta_produtos_centavos: z.number().int().min(0).default(0),
  meta_produtos_qtd: z.number().int().min(0).default(0),
  meta_clubes_qtd: z.number().int().min(0).default(0),
});

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = metaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os valores da meta." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();

  let existingQuery = supabase
    .from("metas_mensais")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("mes_ano", d.mes_ano);

  existingQuery = d.barbeiro_id
    ? existingQuery.eq("barbeiro_id", d.barbeiro_id)
    : existingQuery.is("barbeiro_id", null);

  const { data: existing, error: selErr } = await existingQuery.maybeSingle();
  if (selErr) {
    const missing =
      selErr.code === "42P01" ||
      selErr.code === "PGRST205" ||
      (selErr.message ?? "").toLowerCase().includes("metas_mensais");
    return NextResponse.json(
      {
        error: missing
          ? "Execute a migration 0021_prompt8_metas_e_capa.sql no SQL Editor do Supabase."
          : selErr.message,
      },
      { status: 500 }
    );
  }

  const payload = {
    meta_servicos_centavos: d.meta_servicos_centavos,
    meta_produtos_centavos: d.meta_produtos_centavos,
    meta_produtos_qtd: d.meta_produtos_qtd,
    meta_clubes_qtd: d.meta_clubes_qtd,
  };

  const res = existing
    ? await supabase
        .from("metas_mensais")
        .update(payload)
        .eq("id", existing.id)
        .eq("barbearia_id", ctx.barbearia.id)
        .select("*")
        .single()
    : await supabase
        .from("metas_mensais")
        .insert({
          barbearia_id: ctx.barbearia.id,
          mes_ano: d.mes_ano,
          barbeiro_id: d.barbeiro_id ?? null,
          ...payload,
        })
        .select("*")
        .single();

  if (res.error) {
    return NextResponse.json({ error: res.error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "metas_mensais",
    entidade_id: res.data.id,
    acao: "meta_mensal_salva",
    antes: existing
      ? {
          mes_ano: existing.mes_ano,
          barbeiro_id: existing.barbeiro_id,
          meta_servicos_centavos: existing.meta_servicos_centavos,
          meta_produtos_centavos: existing.meta_produtos_centavos,
          meta_produtos_qtd: existing.meta_produtos_qtd,
          meta_clubes_qtd: existing.meta_clubes_qtd,
        }
      : null,
    depois: {
      mes_ano: res.data.mes_ano,
      barbeiro_id: res.data.barbeiro_id,
      ...payload,
    },
    motivo: d.barbeiro_id
      ? `Meta mensal do barbeiro salva (${d.mes_ano})`
      : `Meta mensal geral salva (${d.mes_ano})`,
  });

  return NextResponse.json({ meta: res.data });
}
