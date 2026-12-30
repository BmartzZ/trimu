import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToDateStr,
  getMondayOfWeekStr,
  getMonthCalendarDays,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type {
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
  const rawModo = searchParams.get("modo");
  const modo = rawModo === "semana" ? "semana" : rawModo === "mes" ? "mes" : "dia";
  const rawData = searchParams.get("data");
  const dataRef =
    rawData && DATE_RE.test(rawData)
      ? rawData
      : getTodayDateStr(ctx.barbearia.fuso_horario);

  const isDono = ctx.perfil.papel === "dono";
  const barbeiroFiltroParam = searchParams.get("barbeiroId");

  const supabase = await createClient();

  let startDate = dataRef;
  let endDate = dataRef;
  if (modo === "semana") {
    startDate = getMondayOfWeekStr(dataRef, ctx.barbearia.fuso_horario);
    endDate = addDaysToDateStr(startDate, 6, ctx.barbearia.fuso_horario);
  } else if (modo === "mes") {
    const grid = getMonthCalendarDays(dataRef, ctx.barbearia.fuso_horario);
    startDate = grid.days[0];
    endDate = grid.days[grid.days.length - 1];
  }

  const { startIso } = getUtcRangeForLocalDate(startDate, ctx.barbearia.fuso_horario);
  const { endIso } = getUtcRangeForLocalDate(endDate, ctx.barbearia.fuso_horario);

  // Barbeiro só pode ver a própria cadeira
  let barbeiroIdsFiltro: string[] | null = null;
  if (!isDono) {
    if (!ctx.barbeiro) {
      return NextResponse.json({
        modo,
        dataRef,
        startDate,
        endDate,
        fusoHorario: ctx.barbearia.fuso_horario,
        intervaloGradeMin: ctx.barbearia.intervalo_grade_min,
        barbeiros: [],
        servicos: [],
        horariosLoja: [],
        horariosBarbeiros: [],
        bloqueios: [],
        excecoesCalendario: [],
        agendamentos: [],
        faltasPorCliente: {},
        limiteFaltasAlerta: 2,
      });
    }
    barbeiroIdsFiltro = [ctx.barbeiro.id];
  } else if (barbeiroFiltroParam && barbeiroFiltroParam !== "todos") {
    barbeiroIdsFiltro = [barbeiroFiltroParam];
  }

  let barbQuery = supabase
    .from("barbeiros")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ordem", { ascending: true });

  if (!isDono && ctx.barbeiro) {
    barbQuery = barbQuery.eq("id", ctx.barbeiro.id);
  }

  let agQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbearia_id, barbeiro_id, cliente_id, servico_id, servico_nome_snapshot, preco_servico_centavos, duracao_min, inicio, fim, status, canal_agendamento, origem_cliente, forma_pagamento, valor_extras_centavos, valor_total_centavos, cancelado_por, cancelado_em, motivo_cancelamento, observacoes, cliente:clientes(id, nome, telefone_whatsapp)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .lt("inicio", endIso)
    .gt("fim", startIso)
    .order("inicio", { ascending: true });

  if (barbeiroIdsFiltro) {
    agQuery = agQuery.in("barbeiro_id", barbeiroIdsFiltro);
  }

  let horBarbQuery = supabase
    .from("horarios_barbeiro")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id);

  if (barbeiroIdsFiltro) {
    horBarbQuery = horBarbQuery.in("barbeiro_id", barbeiroIdsFiltro);
  }

  const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000).toISOString();
  let faltasQuery = supabase
    .from("agendamentos")
    .select("cliente_id")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "falta")
    .gte("inicio", ninetyDaysAgo)
    .limit(2000);

  if (barbeiroIdsFiltro) {
    faltasQuery = faltasQuery.in("barbeiro_id", barbeiroIdsFiltro);
  }

  const [
    { data: barbeiros },
    { data: servicos },
    { data: horariosLoja },
    { data: horariosBarbeiros },
    { data: bloqueios },
    { data: agendamentos },
    { data: excecoesCalendario },
    { data: cfgRow },
    { data: faltasData },
  ] = await Promise.all([
    barbQuery,
    supabase
      .from("servicos")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true)
      .order("ordem", { ascending: true }),
    supabase
      .from("horarios_barbearia")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
    horBarbQuery,
    supabase
      .from("bloqueios_agenda")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .lt("inicio", endIso)
      .gt("fim", startIso)
      .order("inicio", { ascending: true }),
    agQuery,
    supabase
      .from("excecoes_calendario")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .gte("data", startDate)
      .lte("data", endDate),
    supabase
      .from("configuracoes_barbearia")
      .select("limite_faltas_alerta")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle<{ limite_faltas_alerta: number }>(),
    faltasQuery,
  ]);

  const bloqueiosFiltrados = ((bloqueios ?? []) as BloqueioAgenda[]).filter((bl) => {
    if (!barbeiroIdsFiltro) return true;
    return bl.barbeiro_id === null || barbeiroIdsFiltro.includes(bl.barbeiro_id);
  });

  const normalizedAgs: AgendamentoItem[] = (agendamentos ?? []).map((row) => {
    const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
    return {
      ...(row as unknown as Omit<AgendamentoItem, "cliente">),
      cliente: cli ?? null,
    };
  });

  // C8: Contagem de faltas nos últimos 90 dias (já buscada em paralelo, sem waterfall!)
  const limiteFaltasAlerta = Number(cfgRow?.limite_faltas_alerta ?? 2);
  const faltasPorCliente: Record<string, number> = {};
  const clienteIdSet = new Set(
    normalizedAgs.map((a) => a.cliente_id).filter(Boolean)
  );
  if (clienteIdSet.size > 0 && limiteFaltasAlerta > 0) {
    for (const f of (faltasData ?? []) as { cliente_id: string }[]) {
      if (clienteIdSet.has(f.cliente_id)) {
        faltasPorCliente[f.cliente_id] = (faltasPorCliente[f.cliente_id] ?? 0) + 1;
      }
    }
  }

  // #9: Exibe barbeiros ativos + inativos que tenham atendimento no período consultado
  const idsComAtendimento = new Set(normalizedAgs.map((a) => a.barbeiro_id));
  const barbeirosVisiveis = ((barbeiros ?? []) as Barbeiro[]).filter(
    (b) => b.ativo || idsComAtendimento.has(b.id)
  );

  return NextResponse.json({
    modo,
    dataRef,
    startDate,
    endDate,
    fusoHorario: ctx.barbearia.fuso_horario,
    intervaloGradeMin: ctx.barbearia.intervalo_grade_min,
    barbeiros: barbeirosVisiveis,
    servicos: (servicos ?? []) as Servico[],
    horariosLoja: (horariosLoja ?? []) as HorarioBarbearia[],
    horariosBarbeiros: (horariosBarbeiros ?? []) as HorarioBarbeiro[],
    bloqueios: bloqueiosFiltrados,
    excecoesCalendario: (excecoesCalendario ?? []) as ExcecaoCalendario[],
    agendamentos: normalizedAgs,
    faltasPorCliente,
    limiteFaltasAlerta,
  });
}
