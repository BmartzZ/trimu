import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Servico } from "@/types/database";

const movSchema = z.object({
  item_id: z.string().uuid(),
  tipo: z.enum(["entrada", "ajuste_contagem"]),
  quantidade: z.coerce.number().int(),
  observacao: z.string().trim().max(300).optional().nullable(),
});

const patchSchema = z.union([
  z.object({
    modo: z.literal("toggle_modulo"),
    estoque_ativo: z.boolean(),
  }),
  z.object({
    modo: z.literal("config_item"),
    item_id: z.string().uuid(),
    controlar_estoque: z.boolean(),
    estoque_minimo: z.coerce.number().int().min(0),
    expected_updated_at: z.string().optional(),
  }),
]);

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const [{ data: cfg }, { data: itens, error }] = await Promise.all([
    supabase
      .from("configuracoes_barbearia")
      .select("estoque_ativo, updated_at")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("servicos")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .in("tipo", ["produto", "bebida"])
      .order("tipo", { ascending: true })
      .order("nome", { ascending: true }),
  ]);

  if (error) {
    if (error.message?.includes("estoque_atual") || error.message?.includes("bebida")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no SQL Editor do Supabase.",
          migrationPendente: true,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const list = (itens ?? []) as Servico[];
  const controlados = list.filter((i) => i.ativo && i.controlar_estoque);
  const estoqueBaixo = controlados.filter(
    (i) => (i.estoque_atual ?? 0) <= (i.estoque_minimo ?? 0)
  );
  const valorCustoCentavos = controlados.reduce((sum, i) => {
    const qty = Math.max(0, i.estoque_atual ?? 0);
    const custoCent = Math.round(Number(i.preco_custo ?? 0) * 100);
    return sum + qty * custoCent;
  }, 0);

  return NextResponse.json({
    estoqueAtivo: Boolean(cfg?.estoque_ativo ?? false),
    itens: list,
    resumo: {
      total_itens: list.filter((i) => i.ativo).length,
      controlados: controlados.length,
      estoque_baixo: estoqueBaixo.length,
      valor_custo_centavos: valorCustoCentavos,
    },
  });
}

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

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  if (parsed.data.modo === "toggle_modulo") {
    const { data: before } = await supabase
      .from("configuracoes_barbearia")
      .select("estoque_ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle();

    const { error } = await supabase
      .from("configuracoes_barbearia")
      .update({ estoque_ativo: parsed.data.estoque_ativo })
      .eq("barbearia_id", ctx.barbearia.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await supabase.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      entidade: "configuracoes_barbearia",
      entidade_id: ctx.barbearia.id,
      acao: "estoque_modulo_alterado",
      antes: { estoque_ativo: Boolean(before?.estoque_ativo ?? false) },
      depois: { estoque_ativo: parsed.data.estoque_ativo },
      motivo: parsed.data.estoque_ativo
        ? "Controle de estoque ativado"
        : "Controle de estoque desativado",
    });

    return NextResponse.json({ ok: true, estoqueAtivo: parsed.data.estoque_ativo });
  }

  let query = supabase
    .from("servicos")
    .update({
      controlar_estoque: parsed.data.controlar_estoque,
      estoque_minimo: parsed.data.estoque_minimo,
    })
    .eq("id", parsed.data.item_id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (parsed.data.expected_updated_at) {
    query = query.eq("updated_at", parsed.data.expected_updated_at);
  }

  const { data: servico, error } = await query.select("*").maybeSingle();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!servico && parsed.data.expected_updated_at) {
    return NextResponse.json(
      {
        code: "CONFLITO_VERSAO",
        error: "Outra aba alterou este item. Recarregue antes de salvar.",
      },
      { status: 409 }
    );
  }
  if (!servico) {
    return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ servico });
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

  const parsed = movSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Movimentação inválida." },
      { status: 400 }
    );
  }

  if (parsed.data.tipo === "entrada" && parsed.data.quantidade <= 0) {
    return NextResponse.json(
      { error: "A entrada precisa ser maior que zero." },
      { status: 400 }
    );
  }
  if (parsed.data.tipo === "ajuste_contagem" && parsed.data.quantidade < 0) {
    return NextResponse.json(
      { error: "A contagem de estoque não pode ser negativa." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("movimentar_estoque", {
    p_item_id: parsed.data.item_id,
    p_tipo: parsed.data.tipo,
    p_quantidade: parsed.data.quantidade,
    p_observacao: parsed.data.observacao ?? null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("movimentar_estoque")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    if (msg.includes("QUANTIDADE_INVALIDA")) {
      return NextResponse.json({ error: "Quantidade inválida." }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Não foi possível registrar a movimentação." },
      { status: 400 }
    );
  }

  return NextResponse.json(data, { status: 201 });
}
