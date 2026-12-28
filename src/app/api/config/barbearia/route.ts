import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { barbeariaConfigSchema } from "@/lib/validation/schemas";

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

  const parsed = barbeariaConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();

  const updatePayload: Record<string, unknown> = {
    nome: d.nome,
    slug: d.slug,
    telefone_whatsapp: d.telefone_whatsapp ? normalizePhoneBR(d.telefone_whatsapp) : null,
    endereco: d.endereco || null,
    intervalo_grade_min: d.intervalo_grade_min,
    antecedencia_minima_min: d.antecedencia_minima_min,
    antecedencia_maxima_dias: d.antecedencia_maxima_dias,
    dias_cliente_sumido: d.dias_cliente_sumido,
  };
  if (d.ciclo_pagamento) {
    updatePayload.ciclo_pagamento = d.ciclo_pagamento;
  }

  let { data: updated, error } = await supabase
    .from("barbearias")
    .update(updatePayload)
    .eq("id", ctx.barbearia.id)
    .select("*")
    .single();

  // Fallback gracioso caso a migration 0010 ainda não tenha sido executada
  if (
    error &&
    d.ciclo_pagamento &&
    (error.message ?? "").toLowerCase().includes("ciclo_pagamento")
  ) {
    delete updatePayload.ciclo_pagamento;
    const retry = await supabase
      .from("barbearias")
      .update(updatePayload)
      .eq("id", ctx.barbearia.id)
      .select("*")
      .single();
    updated = retry.data;
    error = retry.error;
  }

  if (error) {
    const msg = error.code === "23505"
      ? "Este endereço (slug) já está em uso por outra barbearia."
      : error.message;
    return NextResponse.json({ error: msg }, { status: error.code === "23505" ? 409 : 500 });
  }

  return NextResponse.json({ barbearia: updated });
}
