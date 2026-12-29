import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const patchTaxasSchema = z.object({
  imposto_percentual: z.coerce.number().min(0).max(50).optional(),
  taxa_cartao_percentual: z.coerce.number().min(0).max(30).optional(),
  descontar_taxas_antes_comissao: z.boolean().optional(),
  pin_bloqueio_min: z.coerce.number().int().min(1).max(1440).optional(),
  expected_updated_at: z.string().optional(),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .select(
      "imposto_percentual, taxa_cartao_percentual, descontar_taxas_antes_comissao, pin_bloqueio_min, updated_at"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (error) {
    // Fallback gracioso caso pin_bloqueio_min ainda aguarde a migration 0016
    if ((error.message ?? "").includes("pin_bloqueio_min")) {
      const { data: retry } = await supabase
        .from("configuracoes_barbearia")
        .select(
          "imposto_percentual, taxa_cartao_percentual, descontar_taxas_antes_comissao, updated_at"
        )
        .eq("barbearia_id", ctx.barbearia.id)
        .maybeSingle();
      return NextResponse.json({
        imposto_percentual: Number(retry?.imposto_percentual ?? 0),
        taxa_cartao_percentual: Number(retry?.taxa_cartao_percentual ?? 0),
        descontar_taxas_antes_comissao: Boolean(
          retry?.descontar_taxas_antes_comissao ?? false
        ),
        pin_bloqueio_min: 15,
        updated_at: retry?.updated_at ?? null,
        migrationPendente: true,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    imposto_percentual: Number(data?.imposto_percentual ?? 0),
    taxa_cartao_percentual: Number(data?.taxa_cartao_percentual ?? 0),
    descontar_taxas_antes_comissao: Boolean(
      data?.descontar_taxas_antes_comissao ?? false
    ),
    pin_bloqueio_min: Number(
      (data as { pin_bloqueio_min?: number } | null)?.pin_bloqueio_min ?? 15
    ),
    updated_at: data?.updated_at ?? null,
    migrationPendente: false,
  });
}

export async function PATCH(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = patchTaxasSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Valores inválidos." },
      { status: 400 }
    );
  }

  const { expected_updated_at, ...changes } = parsed.data;
  if (Object.keys(changes).length === 0) {
    return NextResponse.json({ ok: true, noop: true });
  }

  const supabase = await createClient();
  let query = supabase
    .from("configuracoes_barbearia")
    .update(changes)
    .eq("barbearia_id", ctx.barbearia.id);

  // B10: controle otimista para não sobrescrever alteração de outra aba
  if (expected_updated_at) {
    query = query.eq("updated_at", expected_updated_at);
  }

  const { data: updated, error } = await query
    .select(
      "imposto_percentual, taxa_cartao_percentual, descontar_taxas_antes_comissao, pin_bloqueio_min, updated_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!updated && expected_updated_at) {
    return NextResponse.json(
      {
        code: "CONFLITO_VERSAO",
        error:
          "Outra aba salvou configurações antes de você. Recarregue os dados atuais para evitar sobrescrever.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({
    imposto_percentual: Number(updated?.imposto_percentual ?? 0),
    taxa_cartao_percentual: Number(updated?.taxa_cartao_percentual ?? 0),
    descontar_taxas_antes_comissao: Boolean(
      updated?.descontar_taxas_antes_comissao ?? false
    ),
    pin_bloqueio_min: Number(
      (updated as { pin_bloqueio_min?: number } | null)?.pin_bloqueio_min ?? 15
    ),
    updated_at: updated?.updated_at ?? null,
  });
}
