import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { barbeariaConfigSchema } from "@/lib/validation/schemas";

const partialBarbeariaSchema = barbeariaConfigSchema.partial().extend({
  expected_updated_at: z.string().optional(),
});

export async function PATCH(request: Request) {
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

  const parsed = partialBarbeariaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const { expected_updated_at, ...d } = parsed.data;
  const updatePayload: Record<string, unknown> = {};

  if (d.nome !== undefined) updatePayload.nome = d.nome;
  if (d.slug !== undefined) updatePayload.slug = d.slug;
  if (d.telefone_whatsapp !== undefined) {
    updatePayload.telefone_whatsapp = d.telefone_whatsapp
      ? normalizePhoneBR(d.telefone_whatsapp)
      : null;
  }
  if (d.endereco !== undefined) updatePayload.endereco = d.endereco || null;
  if (d.intervalo_grade_min !== undefined) {
    updatePayload.intervalo_grade_min = d.intervalo_grade_min;
  }
  if (d.antecedencia_minima_min !== undefined) {
    updatePayload.antecedencia_minima_min = d.antecedencia_minima_min;
  }
  if (d.antecedencia_maxima_dias !== undefined) {
    updatePayload.antecedencia_maxima_dias = d.antecedencia_maxima_dias;
  }
  if (d.dias_cliente_sumido !== undefined) {
    updatePayload.dias_cliente_sumido = d.dias_cliente_sumido;
  }
  if (d.ciclo_pagamento !== undefined) {
    updatePayload.ciclo_pagamento = d.ciclo_pagamento;
  }

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ barbearia: ctx.barbearia, noop: true });
  }

  const supabase = await createClient();

  const runUpdate = async (payload: Record<string, unknown>) => {
    let q = supabase
      .from("barbearias")
      .update(payload)
      .eq("id", ctx.barbearia.id);
    // B10: controle otimista via updated_at
    if (expected_updated_at) {
      q = q.eq("updated_at", expected_updated_at);
    }
    return await q.select("*").maybeSingle();
  };

  let { data: updated, error } = await runUpdate(updatePayload);

  if (
    error &&
    d.ciclo_pagamento &&
    (error.message ?? "").toLowerCase().includes("ciclo_pagamento")
  ) {
    delete updatePayload.ciclo_pagamento;
    if (Object.keys(updatePayload).length > 0) {
      const retry = await runUpdate(updatePayload);
      updated = retry.data;
      error = retry.error;
    } else {
      error = null;
      updated = ctx.barbearia;
    }
  }

  if (error) {
    const msg =
      error.code === "23505"
        ? "Este endereço (slug) já está em uso por outra barbearia."
        : error.message;
    return NextResponse.json(
      { error: msg },
      { status: error.code === "23505" ? 409 : 500 }
    );
  }

  if (!updated && expected_updated_at) {
    return NextResponse.json(
      {
        code: "CONFLITO_VERSAO",
        error:
          "Outra aba salvou alterações desta barbearia antes de você. Recarregue os dados atuais para evitar sobrescrever.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ barbearia: updated });
}
