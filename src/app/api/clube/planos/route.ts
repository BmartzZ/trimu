import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const planoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do plano.").max(100),
  descricao: z.string().trim().max(300).nullable().optional(),
  valor_mensal: z.coerce.number().positive("O valor mensal deve ser maior que zero."),
  validade_dias: z.coerce.number().int().min(1).max(365).default(30),
  servicos_incluidos: z.array(z.string().uuid()).default([]),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const [{ data: planos, error }, { data: servicos }] = await Promise.all([
    supabase
      .from("planos_clube")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ativo", { ascending: false })
      .order("valor_mensal", { ascending: false }),
    supabase
      .from("servicos")
      .select("id, nome, preco_centavos, tipo, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true)
      .order("ordem", { ascending: true }),
  ]);

  if (error) {
    const missingTable =
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      error.message.includes("does not exist");
    return NextResponse.json(
      {
        error: missingTable
          ? "Execute a migration 0018_prompt7_minimo_e_clube.sql no SQL Editor do Supabase."
          : error.code === "42501"
            ? "Sem permissão nas tabelas do Clube — execute a migration 0019_grants_tabelas_0017_0018.sql no Supabase."
            : error.message,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    planos: (planos ?? []).map((p) => ({
      ...p,
      valor_mensal: Number(p.valor_mensal),
      servicos_incluidos: Array.isArray(p.servicos_incluidos)
        ? p.servicos_incluidos
        : [],
    })),
    servicos: servicos ?? [],
  });
}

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

  const parsed = planoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados do plano inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: plano, error } = await supabase
    .from("planos_clube")
    .insert({
      barbearia_id: ctx.barbearia.id,
      nome: parsed.data.nome,
      descricao: parsed.data.descricao || null,
      valor_mensal: Number(parsed.data.valor_mensal.toFixed(2)),
      validade_dias: parsed.data.validade_dias,
      servicos_incluidos: parsed.data.servicos_incluidos,
      ativo: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "planos_clube",
    entidade_id: plano.id,
    acao: "plano_criado",
    antes: null,
    depois: {
      nome: plano.nome,
      valor_mensal: Number(plano.valor_mensal),
      validade_dias: plano.validade_dias,
      servicos_incluidos: plano.servicos_incluidos,
    },
    motivo: `Plano "${plano.nome}" criado`,
  });

  return NextResponse.json(
    { plano: { ...plano, valor_mensal: Number(plano.valor_mensal) } },
    { status: 201 }
  );
}
