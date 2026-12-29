import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type {
  AgendamentoEvento,
  AgendamentoExtra,
  AgendamentoItem,
  PapelUsuario,
  Servico,
} from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();

  let agQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbearia_id, barbeiro_id, cliente_id, servico_id, servico_nome_snapshot, preco_servico_centavos, duracao_min, inicio, fim, status, canal_agendamento, origem_cliente, forma_pagamento, comissao_servico_pct_snapshot, comissao_extra_pct_snapshot, comissao_servico_centavos, valor_extras_centavos, comissao_extras_centavos, valor_total_centavos, comissao_total_centavos, cancelado_por, cancelado_em, motivo_cancelamento, concluido_em, falta_marcada_em, agendado_em, faltou_em, remarcado_em, fechado_em, reaberto_em, valor_tabela, desconto, valor_pago, gorjeta, gorjeta_forma, comissao_calculada, comissao_ajustada, motivo_ajuste, obs_comanda, importado_historico, observacoes, cliente:clientes(id, nome, telefone_whatsapp, origem_inicial)"
    )
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (ctx.perfil.papel !== "dono") {
    if (!ctx.barbeiro) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    agQuery = agQuery.eq("barbeiro_id", ctx.barbeiro.id);
  }

  const { data: row, error } = await agQuery.maybeSingle();
  if (error || !row) {
    return NextResponse.json(
      { error: "Agendamento não encontrado." },
      { status: 404 }
    );
  }

  const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
  const agendamento: AgendamentoItem = {
    ...(row as unknown as Omit<AgendamentoItem, "cliente">),
    cliente: cli ?? null,
  };

  const [
    { data: extras },
    { data: eventos },
    { data: extrasCatalogo },
    { data: barb },
    { data: barbeirosAtivos },
    { data: pagamentosData },
  ] = await Promise.all([
    supabase
      .from("agendamento_extras")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("agendamento_id", id)
      .order("registrado_em", { ascending: true }),
    supabase
      .from("agendamento_eventos")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("agendamento_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("servicos")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .in("tipo", ["produto", "bebida"])
      .eq("ativo", true)
      .order("tipo", { ascending: false })
      .order("ordem", { ascending: true }),
    supabase
      .from("barbeiros")
      .select("comissao_servico_pct, comissao_extra_pct")
      .eq("id", agendamento.barbeiro_id)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("barbeiros")
      .select("id, nome, apelido, cor_agenda, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("ativo", true)
      .order("ordem", { ascending: true }),
    supabase
      .from("pagamentos_comanda")
      .select("id, forma, valor")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("comanda_id", id)
      .order("created_at", { ascending: true }),
  ]);

  const pctServico = Number(
    agendamento.comissao_servico_pct_snapshot ?? barb?.comissao_servico_pct ?? 0
  );
  const pctExtra = Number(
    agendamento.comissao_extra_pct_snapshot ??
      barb?.comissao_extra_pct ??
      pctServico
  );

  const extrasRaw = (extras ?? []) as AgendamentoExtra[];
  const authorIds = Array.from(
    new Set(extrasRaw.map((ex) => ex.registrado_por_perfil_id).filter(Boolean))
  );
  const authorMap = new Map<string, { nome: string; papel: PapelUsuario }>();
  if (authorIds.length > 0) {
    const { data: perfisData } = await supabase
      .from("perfis")
      .select("id, nome, papel")
      .in("id", authorIds);
    for (const p of perfisData ?? []) {
      authorMap.set(p.id, {
        nome: p.nome,
        papel: p.papel as PapelUsuario,
      });
    }
  }

  const localDateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: ctx.barbearia.fuso_horario,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const agDay = localDateFmt.format(new Date(agendamento.inicio));

  const enrichedExtras: AgendamentoExtra[] = extrasRaw.map((ex) => {
    const author = authorMap.get(ex.registrado_por_perfil_id);
    const regDay = localDateFmt.format(new Date(ex.registrado_em));
    return {
      ...ex,
      registrado_por_nome:
        author?.nome ??
        (ex.registrado_por_perfil_id === ctx.userId
          ? ctx.perfil.nome
          : "Gestor / outro"),
      registrado_por_papel: author?.papel ?? null,
      lancado_depois: regDay > agDay,
    };
  });

  return NextResponse.json({
    agendamento,
    extras: enrichedExtras,
    eventos: (eventos ?? []) as AgendamentoEvento[],
    extrasCatalogo: (extrasCatalogo ?? []) as Servico[],
    barbeirosAtivos: barbeirosAtivos ?? [],
    pagamentos: (pagamentosData ?? []).map((p) => ({
      id: p.id as string,
      forma: p.forma as string,
      valor: Number(p.valor),
    })),
    isDono: ctx.perfil.papel === "dono",
    comissaoPreview: {
      pctServico,
      pctExtra,
    },
  });
}
