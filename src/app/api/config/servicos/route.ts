import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { servicoSchema } from "@/lib/validation/schemas";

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

  const parsed = servicoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados do serviço." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();

  const { count } = await supabase
    .from("servicos")
    .select("id", { count: "exact", head: true })
    .eq("barbearia_id", ctx.barbearia.id);

  const { data: servico, error } = await supabase
    .from("servicos")
    .insert({
      barbearia_id: ctx.barbearia.id,
      nome: d.nome,
      descricao: d.descricao || null,
      tipo: d.tipo,
      duracao_min: d.duracao_min,
      preco_centavos: d.preco_centavos,
      preco_custo: d.tipo === "servico" ? 0 : Number((d.preco_custo ?? 0).toFixed(2)),
      comissao_valor_fixo:
        d.tipo === "produto" && d.comissao_valor_fixo !== null && d.comissao_valor_fixo !== undefined
          ? Number(d.comissao_valor_fixo.toFixed(2))
          : null,
      estoque_minimo: d.tipo === "servico" ? 0 : d.estoque_minimo ?? 0,
      controlar_estoque: d.tipo === "servico" ? false : Boolean(d.controlar_estoque),
      disponivel_online: d.tipo === "servico" ? d.disponivel_online : false,
      ordem: (count ?? 0) + 1,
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
    entidade: "servicos",
    entidade_id: servico.id,
    acao: "servico_criado",
    antes: null,
    depois: {
      nome: servico.nome,
      tipo: servico.tipo,
      preco_centavos: servico.preco_centavos,
      preco_custo: servico.preco_custo,
      comissao_valor_fixo: servico.comissao_valor_fixo,
    },
    motivo: `Item "${servico.nome}" criado no catálogo`,
  });

  return NextResponse.json({ servico }, { status: 201 });
}
