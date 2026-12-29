import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { calcularPerdas } from "@/lib/losses";
import {
  addDaysToDateStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type {
  AgendamentoExtra,
  AgendamentoItem,
  Barbeiro,
  BloqueioAgenda,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  Servico,
} from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawData = searchParams.get("data");
  const dataRef =
    rawData && DATE_RE.test(rawData)
      ? rawData
      : getTodayDateStr(ctx.barbearia.fuso_horario);

  const isDono = ctx.perfil.papel === "dono";
  const filtroParam = searchParams.get("barbeiroId");

  const supabase = await createClient();
  const { startIso, endIso } = getUtcRangeForLocalDate(
    dataRef,
    ctx.barbearia.fuso_horario
  );
  const refStartDate = addDaysToDateStr(dataRef, -30, ctx.barbearia.fuso_horario);
  const { startIso: refStartIso } = getUtcRangeForLocalDate(
    refStartDate,
    ctx.barbearia.fuso_horario
  );

  const barberFilterId = !isDono
    ? ctx.barbeiro?.id ?? null
    : filtroParam && filtroParam !== "todos"
      ? filtroParam
      : null;

  if (!isDono && !barberFilterId) {
    return NextResponse.json({
      dataRef,
      fusoHorario: ctx.barbearia.fuso_horario,
      barbeiros: [],
      extrasCatalogo: [],
      agendamentos: [],
      extrasPorAgendamento: {},
      resumo: {
        total_agendados: 0,
        total_concluidos: 0,
        total_faltas: 0,
        total_cancelados: 0,
        faturamento_servicos_centavos: 0,
        faturamento_extras_centavos: 0,
        faturamento_total_centavos: 0,
        comissao_total_centavos: 0,
      },
      perdas: calcularPerdas({
        startDate: dataRef,
        endDate: dataRef,
        timeZone: ctx.barbearia.fuso_horario,
        barbeiroIds: [],
        horariosLoja: [],
        horariosBarbeiros: [],
        bloqueios: [],
        agendamentos: [],
        referenciaConcluidos: [],
        servicosAtivos: [],
      }),
    });
  }

  let barbQuery = supabase
    .from("barbeiros")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("ativo", true)
    .order("ordem", { ascending: true });
  let agsQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbearia_id, barbeiro_id, cliente_id, servico_id, servico_nome_snapshot, preco_servico_centavos, duracao_min, inicio, fim, status, canal_agendamento, origem_cliente, forma_pagamento, comissao_servico_pct_snapshot, comissao_extra_pct_snapshot, comissao_servico_centavos, valor_extras_centavos, comissao_extras_centavos, valor_total_centavos, comissao_total_centavos, cancelado_por, cancelado_em, motivo_cancelamento, concluido_em, falta_marcada_em, observacoes, cliente:clientes(id, nome, telefone_whatsapp, origem_inicial), extras:agendamento_extras(*)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .lt("inicio", endIso)
    .gt("fim", startIso)
    .order("inicio", { ascending: true });
  let horariosBarbeirosQuery = supabase
    .from("horarios_barbeiro")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id);
  let refConcluidosQuery = supabase
    .from("agendamentos")
    .select("preco_servico_centavos, duracao_min")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", refStartIso)
    .lte("inicio", endIso);

  if (barberFilterId) {
    if (!isDono) {
      barbQuery = barbQuery.eq("id", barberFilterId);
    }
    agsQuery = agsQuery.eq("barbeiro_id", barberFilterId);
    horariosBarbeirosQuery = horariosBarbeirosQuery.eq("barbeiro_id", barberFilterId);
    refConcluidosQuery = refConcluidosQuery.eq("barbeiro_id", barberFilterId);
  }

  // Um único Promise.all traz barbeiros, agendamentos (+ extras via join), horários, bloqueios e serviços
  const [
    { data: barbeirosData },
    { data: agendamentosData },
    { data: servicosData },
    { data: horariosLojaData },
    { data: horariosBarbeirosData },
    { data: bloqueiosData },
    { data: refConcluidosData },
    { data: excecoesData },
  ] = await Promise.all([
    barbQuery,
    agsQuery,
    supabase
      .from("servicos")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("ativo", true)
      .order("ordem", { ascending: true }),
    supabase
      .from("horarios_barbearia")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
    horariosBarbeirosQuery,
    supabase
      .from("bloqueios_agenda")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .lt("inicio", endIso)
      .gt("fim", startIso),
    refConcluidosQuery,
    supabase
      .from("excecoes_calendario")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("data", dataRef),
  ]);

  const barbeiros = (barbeirosData ?? []) as Barbeiro[];
  const targetBarberIds = !isDono
    ? ctx.barbeiro
      ? [ctx.barbeiro.id]
      : []
    : filtroParam && filtroParam !== "todos"
      ? barbeiros.filter((b) => b.id === filtroParam).map((b) => b.id)
      : barbeiros.map((b) => b.id);

  const targetIdSet = new Set(targetBarberIds);
  const extrasPorAgendamento: Record<string, AgendamentoExtra[]> = {};
  const agendamentos: AgendamentoItem[] = (agendamentosData ?? [])
    .filter((row) => targetIdSet.has(row.barbeiro_id))
    .map((row) => {
      const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
      const rowExtras = ((row as { extras?: AgendamentoExtra[] }).extras ?? [])
        .slice()
        .sort((a, b) => a.registrado_em.localeCompare(b.registrado_em));
      if (rowExtras.length > 0) {
        extrasPorAgendamento[row.id] = rowExtras;
      }
      const { extras: _ignoredExtras, ...rest } = row as typeof row & {
        extras?: unknown;
      };
      void _ignoredExtras;
      return {
        ...(rest as unknown as Omit<AgendamentoItem, "cliente">),
        cliente: cli ?? null,
      };
    });

  const allServicos = (servicosData ?? []) as Servico[];
  const extrasCatalogo = allServicos.filter(
    (s) => s.tipo === "produto" || s.tipo === "bebida"
  );
  const servicosAtivos = allServicos
    .filter((s) => s.tipo === "servico")
    .map((s) => ({ preco_centavos: s.preco_centavos, duracao_min: s.duracao_min }));

  const concluidos = agendamentos.filter((a) => a.status === "concluido");
  const resumo = {
    total_agendados: agendamentos.filter((a) => a.status === "agendado").length,
    total_concluidos: concluidos.length,
    total_faltas: agendamentos.filter((a) => a.status === "falta").length,
    total_cancelados: agendamentos.filter((a) => a.status === "cancelado").length,
    faturamento_servicos_centavos: concluidos.reduce(
      (s, a) => s + a.preco_servico_centavos,
      0
    ),
    faturamento_extras_centavos: concluidos.reduce(
      (s, a) => s + (a.valor_extras_centavos ?? 0),
      0
    ),
    faturamento_total_centavos: concluidos.reduce(
      (s, a) => s + (a.valor_total_centavos ?? 0),
      0
    ),
    comissao_total_centavos: concluidos.reduce(
      (s, a) => s + (a.comissao_total_centavos ?? 0),
      0
    ),
  };

  const perdas = calcularPerdas({
    startDate: dataRef,
    endDate: dataRef,
    timeZone: ctx.barbearia.fuso_horario,
    barbeiroIds: targetBarberIds,
    horariosLoja: (horariosLojaData ?? []) as HorarioBarbearia[],
    horariosBarbeiros: (horariosBarbeirosData ?? []) as HorarioBarbeiro[],
    bloqueios: (bloqueiosData ?? []) as BloqueioAgenda[],
    excecoes: (excecoesData ?? []) as ExcecaoCalendario[],
    agendamentos: agendamentos.map((a) => ({
      barbeiro_id: a.barbeiro_id,
      inicio: a.inicio,
      fim: a.fim,
      duracao_min: a.duracao_min,
      preco_servico_centavos: a.preco_servico_centavos,
      status: a.status,
    })),
    referenciaConcluidos: (refConcluidosData ?? []) as {
      preco_servico_centavos: number;
      duracao_min: number;
    }[],
    servicosAtivos,
  });

  return NextResponse.json({
    dataRef,
    fusoHorario: ctx.barbearia.fuso_horario,
    barbeiros,
    extrasCatalogo,
    agendamentos,
    extrasPorAgendamento,
    resumo,
    perdas,
  });
}
