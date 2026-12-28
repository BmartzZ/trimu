import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { CustoFixo } from "@/types/database";

const updateSchema = z.object({
  nome: z.string().trim().min(2, "Informe um nome válido.").max(80).optional(),
  categoria: z
    .enum([
      "aluguel",
      "contas",
      "internet_sistemas",
      "produtos",
      "marketing",
      "impostos_contabilidade",
      "limpeza",
      "outros",
    ])
    .optional(),
  valor_mensal_centavos: z
    .number()
    .int()
    .positive("Informe um valor maior que zero.")
    .max(100_000_000)
    .optional(),
  observacao: z.string().trim().max(200).nullable().optional(),
  ativo: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custos_fixos")
    .update(parsed.data)
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível atualizar o custo." },
      { status: 500 }
    );
  }
  if (!data) {
    return NextResponse.json(
      { error: "Custo fixo não encontrado." },
      { status: 404 }
    );
  }

  return NextResponse.json({ custo: data as CustoFixo });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase
    .from("custos_fixos")
    .delete()
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (error) {
    return NextResponse.json(
      { error: "Não foi possível excluir o custo." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
