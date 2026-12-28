import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { CustoFixo } from "@/types/database";

const createSchema = z.object({
  nome: z.string().trim().min(2, "Informe um nome com pelo menos 2 letras.").max(80),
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
    .default("outros"),
  valor_mensal_centavos: z
    .number()
    .int()
    .positive("Informe um valor mensal maior que zero.")
    .max(100_000_000),
  observacao: z.string().trim().max(200).nullable().optional(),
  ativo: z.boolean().optional(),
});

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    (err.message ?? "").toLowerCase().includes("custos_fixos")
  );
}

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
    .from("custos_fixos")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ativo", { ascending: false })
    .order("valor_mensal_centavos", { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({
        custos: [],
        totalMensalCentavos: 0,
        migrationPendente: true,
      });
    }
    return NextResponse.json(
      { error: "Não foi possível carregar os custos fixos." },
      { status: 500 }
    );
  }

  const custos = (data ?? []) as CustoFixo[];
  const totalMensalCentavos = custos
    .filter((c) => c.ativo)
    .reduce((s, c) => s + c.valor_mensal_centavos, 0);

  return NextResponse.json({
    custos,
    totalMensalCentavos,
    migrationPendente: false,
  });
}

export async function POST(request: Request) {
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

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os campos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("custos_fixos")
    .insert({
      barbearia_id: ctx.barbearia.id,
      nome: parsed.data.nome,
      categoria: parsed.data.categoria,
      valor_mensal_centavos: parsed.data.valor_mensal_centavos,
      observacao: parsed.data.observacao || null,
      ativo: parsed.data.ativo ?? true,
    })
    .select("*")
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0009_custos_fixos.sql no SQL Editor do Supabase antes de salvar custos.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível adicionar o custo fixo." },
      { status: 500 }
    );
  }

  return NextResponse.json({ custo: data as CustoFixo }, { status: 201 });
}
