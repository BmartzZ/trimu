import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const updatePrivacidadeSchema = z.object({
  compartilhar_faturamento: z.boolean(),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .select(
      "compartilhar_faturamento, compartilhar_faturamento_updated_at, compartilhar_faturamento_updated_by"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Fallback seguro: se a linha ainda não existir, retorna sempre false.
  return NextResponse.json({
    compartilhar_faturamento: data?.compartilhar_faturamento ?? false,
    compartilhar_faturamento_updated_at:
      data?.compartilhar_faturamento_updated_at ?? null,
    compartilhar_faturamento_updated_by:
      data?.compartilhar_faturamento_updated_by ?? null,
  });
}

export async function PATCH(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = updatePrivacidadeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Informe um valor válido (sim ou não)." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("configuracoes_barbearia")
    .update({
      compartilhar_faturamento: parsed.data.compartilhar_faturamento,
    })
    .eq("barbearia_id", ctx.barbearia.id)
    .select(
      "compartilhar_faturamento, compartilhar_faturamento_updated_at, compartilhar_faturamento_updated_by"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    compartilhar_faturamento: data.compartilhar_faturamento,
    compartilhar_faturamento_updated_at:
      data.compartilhar_faturamento_updated_at,
    compartilhar_faturamento_updated_by:
      data.compartilhar_faturamento_updated_by,
  });
}
