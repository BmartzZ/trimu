import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { MovimentacaoEstoque, TipoServico } from "@/types/database";

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const itemId = searchParams.get("itemId");

  const supabase = await createClient();
  let query = supabase
    .from("movimentacoes_estoque")
    .select(
      "id, barbearia_id, item_id, comanda_id, tipo, quantidade, estoque_antes, estoque_depois, observacao, usuario_id, created_at, item:servicos(nome, tipo)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (itemId) {
    query = query.eq("item_id", itemId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = data ?? [];
  const userIds = Array.from(
    new Set(rows.map((r) => r.usuario_id).filter(Boolean) as string[])
  );
  const userMap = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: perfis } = await supabase
      .from("perfis")
      .select("id, nome")
      .in("id", userIds);
    for (const p of perfis ?? []) {
      userMap.set(p.id, p.nome);
    }
  }

  const movimentacoes: MovimentacaoEstoque[] = rows.map((r) => {
    const itemObj = Array.isArray(r.item) ? r.item[0] : r.item;
    return {
      id: r.id,
      barbearia_id: r.barbearia_id,
      item_id: r.item_id,
      comanda_id: r.comanda_id,
      tipo: r.tipo as MovimentacaoEstoque["tipo"],
      quantidade: r.quantidade,
      estoque_antes: r.estoque_antes,
      estoque_depois: r.estoque_depois,
      observacao: r.observacao,
      usuario_id: r.usuario_id,
      created_at: r.created_at,
      item_nome: (itemObj as { nome?: string } | null)?.nome ?? "Item",
      item_tipo: (itemObj as { tipo?: TipoServico } | null)?.tipo ?? "produto",
      usuario_nome: r.usuario_id ? userMap.get(r.usuario_id) ?? "Usuário" : "Sistema",
    };
  });

  return NextResponse.json({ movimentacoes });
}
