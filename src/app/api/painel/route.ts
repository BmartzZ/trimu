import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { calcularPerdas } from "@/lib/losses";
import { calcularBreakdownLucroB9 } from "@/lib/profit-b9";
import {
  calcularMinimoGarantidoMensal,
  calcularRateioClubeExato,
  type BaseMinimoGarantido,
} from "@/lib/club-and-minimum";
import {
  calcularCustosFixosPeriodo,
  FORMAS_PAGAMENTO,
  ORIGENS_CLIENTE,
} from "@/lib/constants";
import {
  addDaysToDateStr,
  formatDateShortPt,
  formatWeekdayShortPt,
  getMinutesOfDayInTz,
  getMondayOfWeekStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type {
  Barbeiro,
  BloqueioAgenda,
  ExcecaoCalendario,
  FormaPagamento,
  HorarioBarbearia,
  HorarioBarbeiro,
  OrigemCliente,
  Servico,
  StatusAgendamento,
} from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetweenDateStr(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const msA = Date.UTC(ay, am - 1, ad);
  const msB = Date.UTC(by, bm - 1, bd);
  return Math.round((msB - msA) / 86_400_000);
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const fuso = ctx.barbearia.fuso_horario;
  const today = getTodayDateStr(fuso);
  const defaultInicio = getMondayOfWeekStr(today, fuso);
  const defaultFim = addDaysToDateStr(defaultInicio, 6, fuso);

  const { searchParams } = new URL(request.url);
  const incluirHistorico = searchParams.get("incluirHistorico") === "1";
  const inicio =
    searchParams.get("inicio") && DATE_RE.test(searchParams.get("inicio")!)
      ? searchParams.get("inicio")!
      : defaultInicio;
  const fim =
    searchParams.get("fim") && DATE_RE.test(searchParams.get("fim")!)
      ? searchParams.get("fim")!
      : defaultFim;

  if (inicio > fim) {
    return NextResponse.json(
      { error: "Período inválido." },
      { status: 400 }
    );
  }

  const isDono = ctx.perfil.papel === "dono";
  const supabase = await createClient();

  const spanDays = Math.min(Math.max(daysBetweenDateStr(inicio, fim) + 1, 1), 370);
  const granularity: "dia" | "mes" = spanDays > 62 ? "mes" : "dia";
  const prevFim = addDaysToDateStr(inicio, -1, fuso);
  const prevInicio = addDaysToDateStr(prevFim, -(spanDays - 1), fuso);

  const { startIso } = getUtcRangeForLocalDate(inicio, fuso);
  const { endIso } = getUtcRangeForLocalDate(fim, fuso);
  const { startIso: prevStartIso } = getUtcRangeForLocalDate(prevInicio, fuso);
  const { endIso: prevEndIso } = getUtcRangeForLocalDate(prevFim, fuso);
  const refStartIso = getUtcRangeForLocalDate(
    addDaysToDateStr(today, -30, fuso),
    fuso
  ).startIso;

  const barberFilterId = !isDono ? ctx.barbeiro?.id ?? null : null;
  if (!isDono && !barberFilterId) {
    return NextResponse.json({
      isDono,
      inicio,
      fim,
      prevInicio,
      prevFim,
      granularity,
      diasClienteSumido: ctx.barbearia.dias_cliente_sumido,
      kpis: {
        faturamento_total_centavos: 0,
        faturamento_servicos_centavos: 0,
        faturamento_extras_centavos: 0,
        faturamento_anterior_centavos: 0,
        comissao_total_centavos: 0,
        margem_loja_centavos: 0,
        lucro_liquido_centavos: null,
        margem_liquida_pct: null,
        qtd_concluidos: 0,
        qtd_concluidos_anterior: 0,
        total_agendamentos_periodo: 0,
        taxa_conclusao_pct: 0,
        ticket_medio_centavos: 0,
      },
      custosFixos: null,
      perdas: calcularPerdas({
        startDate: inicio,
        endDate: fim,
        timeZone: fuso,
        barbeiroIds: [],
        horariosLoja: [],
        horariosBarbeiros: [],
        bloqueios: [],
        agendamentos: [],
        referenciaConcluidos: [],
        servicosAtivos: [],
      }),
      perdasInicioLimitado: false,
      perdasDataInicio: inicio,
      porOrigem: [],
      porPagamento: [],
      porTurno: [],
      serieDiaria: [],
      origensPendentes: { total: 0, itens: [] },
      comandasAjustadas: {
        total_qtd: 0,
        total_desconto_centavos: 0,
        por_motivo: [],
        itens: [],
        barbeiros: [],
      },
      retencao: { novos: 0, recorrentes: 0, sumidos_total: 0, sumidos: [] },
      rankingBarbeiros: null,
    });
  }

  let barbQuery = supabase
    .from("barbeiros")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ordem", { ascending: true });
  let agsPeriodoQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbeiro_id, cliente_id, inicio, fim, duracao_min, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_servico_centavos, comissao_extras_centavos, comissao_total_centavos, valor_tabela, desconto, valor_pago, gorjeta, motivo_ajuste, obs_comanda, status, origem_cliente, forma_pagamento, importado_historico, cliente:clientes(nome), pagamentos:pagamentos_comanda(forma, valor)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .gte("inicio", startIso)
    .lt("inicio", endIso);
  let agsPrevQuery = supabase
    .from("agendamentos")
    .select("valor_total_centavos, status")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", prevStartIso)
    .lt("inicio", prevEndIso);
  let historicoQuery = supabase
    .from("agendamentos")
    .select(
      "cliente_id, barbeiro_id, servico_nome_snapshot, preco_servico_centavos, duracao_min, inicio, cliente:clientes(id, nome, telefone_whatsapp)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .order("inicio", { ascending: true });
  if (!incluirHistorico) {
    agsPeriodoQuery = agsPeriodoQuery.eq("importado_historico", false);
    agsPrevQuery = agsPrevQuery.eq("importado_historico", false);
    historicoQuery = historicoQuery.eq("importado_historico", false);
  }
  let horariosBarbeirosQuery = supabase
    .from("horarios_barbeiro")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id);

  if (barberFilterId) {
    barbQuery = barbQuery.eq("id", barberFilterId);
    agsPeriodoQuery = agsPeriodoQuery.eq("barbeiro_id", barberFilterId);
    agsPrevQuery = agsPrevQuery.eq("barbeiro_id", barberFilterId);
    historicoQuery = historicoQuery.eq("barbeiro_id", barberFilterId);
    horariosBarbeirosQuery = horariosBarbeirosQuery.eq("barbeiro_id", barberFilterId);
  }

  // Todas as queries em um único Promise.all (elimina waterfall após getSessionContext)
  const [
    { data: barbeirosData },
    { data: agsPeriodoData },
    { data: agsPrevData },
    { data: historicoConcluidosData },
    { data: horariosLojaData },
    { data: horariosBarbeirosData },
    { data: bloqueiosData },
    { data: servicosData },
    { data: excecoesData },
    custosFixosResult,
    configTaxasResult,
    assinsClubeResult,
    visitasClubeResult,
    valesVendidosResult,
    movValesPeriodoResult,
  ] = await Promise.all([
    barbQuery,
    agsPeriodoQuery,
    agsPrevQuery,
    historicoQuery,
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
    supabase
      .from("servicos")
      .select("preco_centavos, duracao_min, tipo, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true),
    supabase
      .from("excecoes_calendario")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .gte("data", inicio)
      .lte("data", fim),
    isDono
      ? supabase
          .from("custos_fixos")
          .select("valor_mensal_centavos, ativo")
          .eq("barbearia_id", ctx.barbearia.id)
          .eq("ativo", true)
      : Promise.resolve({ data: null, error: null }),
    isDono
      ? supabase
          .from("configuracoes_barbearia")
          .select(
            "imposto_percentual, taxa_cartao_percentual, descontar_taxas_antes_comissao, clube_ativo, minimo_garantido_ativo, minimo_garantido_base"
          )
          .eq("barbearia_id", ctx.barbearia.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    isDono
      ? supabase
          .from("assinaturas_clube")
          .select(
            "id, status, data_pagamento, data_vencimento, barbeiro_vendedor_id, valor_pago, forma_pagamento, comissao_total_centavos, divisao_por_visitas_snapshot"
          )
          .eq("barbearia_id", ctx.barbearia.id)
          .neq("status", "cancelada")
          .or(
            `and(data_pagamento.gte.${inicio},data_pagamento.lte.${fim}),and(data_vencimento.gte.${inicio},data_vencimento.lte.${fim})`
          )
      : Promise.resolve({ data: null, error: null }),
    isDono
      ? supabase
          .from("visitas_clube")
          .select("assinatura_id, barbeiro_atendente_id")
          .eq("barbearia_id", ctx.barbearia.id)
      : Promise.resolve({ data: null, error: null }),
    isDono
      ? supabase
          .from("vales_presente")
          .select("valor_inicial, forma_pagamento")
          .eq("barbearia_id", ctx.barbearia.id)
          .neq("status", "cancelado")
          .gte("data_venda", inicio)
          .lte("data_venda", fim)
      : Promise.resolve({ data: null, error: null }),
    isDono
      ? supabase
          .from("movimentacoes_vale_presente")
          .select("comanda_id, tipo, valor")
          .eq("barbearia_id", ctx.barbearia.id)
          .in("tipo", ["uso", "estorno"])
          .gte("created_at", startIso)
          .lt("created_at", endIso)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const barbeiros = (barbeirosData ?? []) as Barbeiro[];
  const ativosBarbeiroIds = barbeiros.filter((b) => b.ativo).map((b) => b.id);
  const allTargetIds = !isDono
    ? ctx.barbeiro
      ? [ctx.barbeiro.id]
      : []
    : barbeiros.map((b) => b.id);

  if (allTargetIds.length === 0) {
    return NextResponse.json({
      isDono,
      inicio,
      fim,
      prevInicio,
      prevFim,
      granularity,
      diasClienteSumido: ctx.barbearia.dias_cliente_sumido,
      kpis: {
        faturamento_total_centavos: 0,
        faturamento_servicos_centavos: 0,
        faturamento_extras_centavos: 0,
        faturamento_anterior_centavos: 0,
        comissao_total_centavos: 0,
        margem_loja_centavos: 0,
        lucro_liquido_centavos: isDono ? 0 : null,
        margem_liquida_pct: isDono ? 0 : null,
        qtd_concluidos: 0,
        qtd_concluidos_anterior: 0,
        total_agendamentos_periodo: 0,
        taxa_conclusao_pct: 0,
        ticket_medio_centavos: 0,
      },
      custosFixos: null,
      perdas: calcularPerdas({
        startDate: inicio,
        endDate: fim,
        timeZone: fuso,
        barbeiroIds: [],
        horariosLoja: [],
        horariosBarbeiros: [],
        bloqueios: [],
        agendamentos: [],
        referenciaConcluidos: [],
        servicosAtivos: [],
      }),
      perdasInicioLimitado: false,
      perdasDataInicio: inicio,
      porOrigem: [],
      porPagamento: [],
      porTurno: [],
      serieDiaria: [],
      origensPendentes: { total: 0, itens: [] },
      comandasAjustadas: {
        total_qtd: 0,
        total_desconto_centavos: 0,
        por_motivo: [],
        itens: [],
        barbeiros: [],
      },
      retencao: { novos: 0, recorrentes: 0, sumidos_total: 0, sumidos: [] },
      rankingBarbeiros: null,
    });
  }

  const agsPeriodo = agsPeriodoData ?? [];
  const concluidosPeriodo = agsPeriodo.filter((a) => a.status === "concluido");
  const prevConcluidos = agsPrevData ?? [];

  const faturamentoTotal = concluidosPeriodo.reduce(
    (s, a) => s + (a.valor_total_centavos ?? 0),
    0
  );
  const faturamentoDescontosCentavos = concluidosPeriodo.reduce((s, a) => {
    const desc = Math.round(Number(a.desconto ?? 0) * 100);
    if (desc > 0) return s + desc;
    const tabela = a.preco_servico_centavos + (a.valor_extras_centavos ?? 0);
    const pago = a.valor_total_centavos ?? 0;
    return s + Math.max(0, tabela - pago);
  }, 0);
  // #3b/#8: Separação Serviços × Extras calculada comanda a comanda.
  // Em visita_clube, o valor pago quita PRIMEIRO produtos/bebidas/extras (serviço = R$ 0,00).
  let faturamentoServicos = 0;
  let faturamentoExtras = 0;
  for (const a of concluidosPeriodo) {
    const servBruto = a.preco_servico_centavos ?? 0;
    const extBruto = a.valor_extras_centavos ?? 0;
    const tabela = servBruto + extBruto;
    const pago = a.valor_total_centavos ?? 0;
    if (a.motivo_ajuste === "visita_clube" && pago < tabela) {
      const pagoExt = Math.min(pago, extBruto);
      faturamentoExtras += pagoExt;
      faturamentoServicos += Math.max(0, pago - pagoExt);
    } else if (tabela > 0 && pago < tabela) {
      const pagoExt = Math.round((extBruto * pago) / tabela);
      faturamentoExtras += pagoExt;
      faturamentoServicos += Math.max(0, pago - pagoExt);
    } else {
      faturamentoExtras += extBruto;
      faturamentoServicos += Math.max(0, pago - extBruto);
    }
  }
  const comissaoTotal = concluidosPeriodo.reduce(
    (s, a) => s + (a.comissao_total_centavos ?? 0),
    0
  );
  const faturamentoAnterior = prevConcluidos.reduce(
    (s, a) => s + (a.valor_total_centavos ?? 0),
    0
  );

  // Perdas (usa apenas barbeiros ativos para horários vazios)
  const historicoConcluidos = historicoConcluidosData ?? [];
  const refConcluidos30d = historicoConcluidos
    .filter((h) => h.inicio >= refStartIso)
    .map((h) => ({
      preco_servico_centavos: h.preco_servico_centavos,
      duracao_min: h.duracao_min,
    }));

  // Não conta horários ociosos antes da data de criação/início da barbearia no sistema
  const localDayFmtForPerdas = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const createdLocalDate = ctx.barbearia.created_at
    ? localDayFmtForPerdas.format(new Date(ctx.barbearia.created_at))
    : inicio;
  const perdasStartDate = inicio < createdLocalDate ? createdLocalDate : inicio;
  const perdasInicioLimitado = inicio < createdLocalDate;

  const perdas =
    perdasStartDate > fim
      ? {
          qtd_faltas: 0,
          perda_falta_centavos: 0,
          qtd_cancelados: 0,
          perda_cancelamento_bruta_centavos: 0,
          qtd_cancelados_recuperados: 0,
          cancelamento_recuperado_centavos: 0,
          perda_cancelamento_liquida_centavos: 0,
          minutos_vazios: 0,
          slots_vazios: 0,
          ticket_medio_centavos: 0,
          duracao_media_min: 30,
          usou_fallback_servicos: false,
          perda_horario_vazio_centavos: 0,
          perda_total_centavos: 0,
        }
      : calcularPerdas({
          startDate: perdasStartDate,
          endDate: fim,
          timeZone: fuso,
          barbeiroIds: ativosBarbeiroIds,
          horariosLoja: (horariosLojaData ?? []) as HorarioBarbearia[],
          horariosBarbeiros: (horariosBarbeirosData ?? []) as HorarioBarbeiro[],
          bloqueios: (bloqueiosData ?? []) as BloqueioAgenda[],
          excecoes: (excecoesData ?? []) as ExcecaoCalendario[],
          agendamentos: agsPeriodo.map((a) => ({
            barbeiro_id: a.barbeiro_id,
            inicio: a.inicio,
            fim: a.fim,
            duracao_min: a.duracao_min,
            preco_servico_centavos: a.preco_servico_centavos,
            status: a.status as StatusAgendamento,
          })),
          referenciaConcluidos: refConcluidos30d,
          servicosAtivos: (servicosData ?? []) as Pick<
            Servico,
            "preco_centavos" | "duracao_min"
          >[],
        });

  // Faturamento por origem
  const origemMap = new Map<
    OrigemCliente,
    { qtd: number; valor_centavos: number }
  >();
  for (const o of ORIGENS_CLIENTE) {
    origemMap.set(o.value, { qtd: 0, valor_centavos: 0 });
  }
  for (const a of concluidosPeriodo) {
    const key = (a.origem_cliente as OrigemCliente) ?? "nao_informada";
    const cur = origemMap.get(key) ?? { qtd: 0, valor_centavos: 0 };
    cur.qtd += 1;
    cur.valor_centavos += a.valor_total_centavos ?? 0;
    origemMap.set(key, cur);
  }
  const porOrigem = ORIGENS_CLIENTE.map((o) => {
    const stats = origemMap.get(o.value)!;
    return {
      origem: o.value,
      label: o.label,
      short: o.short,
      qtd: stats.qtd,
      valor_centavos: stats.valor_centavos,
      pct:
        faturamentoTotal > 0
          ? Math.round((stats.valor_centavos / faturamentoTotal) * 100)
          : 0,
    };
  });

  // Mix por forma de pagamento (split-aware via pagamentos_comanda; fallback legado)
  const pagMap = new Map<FormaPagamento, { qtd: number; valor_centavos: number }>();
  for (const fp of FORMAS_PAGAMENTO) {
    pagMap.set(fp.value, { qtd: 0, valor_centavos: 0 });
  }
  let baseCartaoCentavos = 0;
  let gorjetasTotalCentavos = 0;
  for (const a of concluidosPeriodo) {
    gorjetasTotalCentavos += Math.round(Number(a.gorjeta ?? 0) * 100);
    const pgs =
      ((a as { pagamentos?: { forma: string; valor: number }[] }).pagamentos ?? []);
    if (pgs.length > 0 && (a.valor_total_centavos ?? 0) > 0) {
      for (const pg of pgs) {
        const legacyKey: FormaPagamento =
          pg.forma === "credito"
            ? "cartao_credito"
            : pg.forma === "debito"
              ? "cartao_debito"
              : pg.forma === "pix" ||
                  pg.forma === "dinheiro" ||
                  pg.forma === "vale_presente"
                ? (pg.forma as FormaPagamento)
                : "outro";
        const valCent = Math.round(Number(pg.valor ?? 0) * 100);
        const cur = pagMap.get(legacyKey) ?? { qtd: 0, valor_centavos: 0 };
        cur.qtd += 1;
        cur.valor_centavos += valCent;
        pagMap.set(legacyKey, cur);
        if (legacyKey === "cartao_credito" || legacyKey === "cartao_debito") {
          baseCartaoCentavos += valCent;
        }
      }
    } else if ((a.valor_total_centavos ?? 0) > 0) {
      const key = (a.forma_pagamento as FormaPagamento | null) ?? "outro";
      const valCent = a.valor_total_centavos ?? 0;
      const cur = pagMap.get(key) ?? { qtd: 0, valor_centavos: 0 };
      cur.qtd += 1;
      cur.valor_centavos += valCent;
      pagMap.set(key, cur);
      if (key === "cartao_credito" || key === "cartao_debito") {
        baseCartaoCentavos += valCent;
      }
    }
  }
  const porPagamento = FORMAS_PAGAMENTO.map((fp) => {
    const stats = pagMap.get(fp.value)!;
    return {
      forma: fp.value,
      label: fp.label,
      qtd: stats.qtd,
      valor_centavos: stats.valor_centavos,
      pct:
        faturamentoTotal > 0
          ? Math.round((stats.valor_centavos / faturamentoTotal) * 100)
          : 0,
    };
  });

  // Distribuição por turno (Manhã / Tarde / Noite)
  const turnoBuckets = {
    manha: { label: "Manhã", faixa: "até 12h", qtd: 0, valor_centavos: 0 },
    tarde: { label: "Tarde", faixa: "12h–18h", qtd: 0, valor_centavos: 0 },
    noite: { label: "Noite", faixa: "após 18h", qtd: 0, valor_centavos: 0 },
  };
  for (const a of concluidosPeriodo) {
    const min = getMinutesOfDayInTz(a.inicio, fuso);
    const key = min < 12 * 60 ? "manha" : min < 18 * 60 ? "tarde" : "noite";
    turnoBuckets[key].qtd += 1;
    turnoBuckets[key].valor_centavos += a.valor_total_centavos ?? 0;
  }
  const porTurno = Object.entries(turnoBuckets).map(([key, t]) => ({
    turno: key,
    ...t,
    pct:
      faturamentoTotal > 0
        ? Math.round((t.valor_centavos / faturamentoTotal) * 100)
        : 0,
  }));

  // Série diária (≤ 62 dias) ou mensal (> 62 dias, ex.: Este ano)
  const localDateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const MONTH_SHORT_PT = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];
  const MONTH_LONG_PT = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];

  let serieDiaria: {
    data: string;
    label: string;
    dataCompleta: string;
    faturamento_centavos: number;
    perdas_centavos: number;
    atendimentos: number;
  }[];

  if (granularity === "mes") {
    const monthlyMap = new Map<
      string,
      { faturamento: number; perdas: number; atendimentos: number }
    >();
    const [sy, sm] = inicio.split("-").map(Number);
    const [ey, em] = fim.split("-").map(Number);
    let y = sy;
    let m = sm;
    let mGuard = 0;
    while ((y < ey || (y === ey && m <= em)) && mGuard < 24) {
      monthlyMap.set(`${y}-${String(m).padStart(2, "0")}`, {
        faturamento: 0,
        perdas: 0,
        atendimentos: 0,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      mGuard += 1;
    }
    for (const a of agsPeriodo) {
      const monthKey = localDateFmt.format(new Date(a.inicio)).slice(0, 7);
      const bucket = monthlyMap.get(monthKey);
      if (!bucket) continue;
      if (a.status === "concluido") {
        bucket.faturamento += a.valor_total_centavos ?? 0;
        bucket.atendimentos += 1;
      } else if (a.status === "falta" || a.status === "cancelado") {
        bucket.perdas += a.preco_servico_centavos ?? 0;
      }
    }
    serieDiaria = Array.from(monthlyMap.entries()).map(([monthKey, vals]) => {
      const [yy, mm] = monthKey.split("-").map(Number);
      const idx = Math.max(0, Math.min(11, mm - 1));
      return {
        data: monthKey,
        label: sy === ey ? MONTH_SHORT_PT[idx] : `${MONTH_SHORT_PT[idx]}/${String(yy).slice(2)}`,
        dataCompleta: `${MONTH_LONG_PT[idx]} de ${yy}`,
        faturamento_centavos: vals.faturamento,
        perdas_centavos: vals.perdas,
        atendimentos: vals.atendimentos,
      };
    });
  } else {
    const dailyMap = new Map<
      string,
      { faturamento: number; perdas: number; atendimentos: number }
    >();
    let dCursor = inicio;
    let dGuard = 0;
    while (dCursor <= fim && dGuard < 62) {
      dailyMap.set(dCursor, { faturamento: 0, perdas: 0, atendimentos: 0 });
      dCursor = addDaysToDateStr(dCursor, 1, fuso);
      dGuard += 1;
    }
    for (const a of agsPeriodo) {
      const dayKey = localDateFmt.format(new Date(a.inicio));
      const bucket = dailyMap.get(dayKey);
      if (!bucket) continue;
      if (a.status === "concluido") {
        bucket.faturamento += a.valor_total_centavos ?? 0;
        bucket.atendimentos += 1;
      } else if (a.status === "falta" || a.status === "cancelado") {
        bucket.perdas += a.preco_servico_centavos ?? 0;
      }
    }
    serieDiaria = Array.from(dailyMap.entries()).map(([dateStr, vals]) => ({
      data: dateStr,
      label:
        spanDays <= 10
          ? formatWeekdayShortPt(dateStr, fuso)
          : formatDateShortPt(dateStr, fuso),
      dataCompleta: formatDateShortPt(dateStr, fuso),
      faturamento_centavos: vals.faturamento,
      perdas_centavos: vals.perdas,
      atendimentos: vals.atendimentos,
    }));
  }

  // Retenção: Novos vs Recorrentes no período + Sumidos históricos
  const barbNameMap = new Map(barbeiros.map((b) => [b.id, b.apelido || b.nome]));
  const clientHistory = new Map<
    string,
    {
      id: string;
      nome: string;
      telefone_whatsapp: string;
      origem_inicial: OrigemCliente;
      primeiraVisitaIso: string;
      ultimaVisitaIso: string;
      ultimoBarbeiro: string;
      ultimoServico: string;
      totalVisitas: number;
    }
  >();

  for (const h of historicoConcluidos) {
    const cli = (Array.isArray(h.cliente) ? h.cliente[0] : h.cliente) as {
      id: string;
      nome: string;
      telefone_whatsapp: string;
      origem_inicial: OrigemCliente;
    } | null;
    if (!cli) continue;

    const existing = clientHistory.get(cli.id);
    if (!existing) {
      clientHistory.set(cli.id, {
        id: cli.id,
        nome: cli.nome,
        telefone_whatsapp: cli.telefone_whatsapp,
        origem_inicial: cli.origem_inicial,
        primeiraVisitaIso: h.inicio,
        ultimaVisitaIso: h.inicio,
        ultimoBarbeiro: barbNameMap.get(h.barbeiro_id) ?? "—",
        ultimoServico: h.servico_nome_snapshot,
        totalVisitas: 1,
      });
    } else {
      existing.ultimaVisitaIso = h.inicio;
      existing.ultimoBarbeiro = barbNameMap.get(h.barbeiro_id) ?? "—";
      existing.ultimoServico = h.servico_nome_snapshot;
      existing.totalVisitas += 1;
    }
  }

  const clientesNoPeriodo = new Set(concluidosPeriodo.map((a) => a.cliente_id));
  let novos = 0;
  let recorrentes = 0;
  for (const cid of clientesNoPeriodo) {
    const hist = clientHistory.get(cid);
    if (!hist) continue;
    if (hist.primeiraVisitaIso >= startIso && hist.primeiraVisitaIso < endIso) {
      novos += 1;
    } else if (hist.primeiraVisitaIso < startIso) {
      recorrentes += 1;
    }
  }

  const nowMs = Date.now();
  const limitDays = ctx.barbearia.dias_cliente_sumido;
  const sumidos = Array.from(clientHistory.values())
    .map((c) => {
      const diasSemVoltar = Math.floor(
        (nowMs - new Date(c.ultimaVisitaIso).getTime()) / 86_400_000
      );
      return {
        id: c.id,
        nome: c.nome,
        telefone_whatsapp: c.telefone_whatsapp,
        dias_sem_voltar: diasSemVoltar,
        ultima_visita_em: c.ultimaVisitaIso,
        ultimo_barbeiro: c.ultimoBarbeiro,
        ultimo_servico: c.ultimoServico,
        total_visitas: c.totalVisitas,
      };
    })
    .filter((c) => c.dias_sem_voltar > limitDays)
    .sort((a, b) => b.dias_sem_voltar - a.dias_sem_voltar);

  // Ranking por barbeiro (somente dono!)
  const rankingBarbeiros = isDono
    ? barbeiros
        .filter((b) => b.ativo || agsPeriodo.some((a) => a.barbeiro_id === b.id))
        .map((b) => {
          const bAgs = agsPeriodo.filter((a) => a.barbeiro_id === b.id);
          const bConc = bAgs.filter((a) => a.status === "concluido");
          return {
            id: b.id,
            nome: b.apelido || b.nome,
            cor_agenda: b.cor_agenda,
            atendimentos: bConc.length,
            faltas: bAgs.filter((a) => a.status === "falta").length,
            extras_centavos: bConc.reduce(
              (s, a) => s + (a.valor_extras_centavos ?? 0),
              0
            ),
            faturamento_centavos: bConc.reduce(
              (s, a) => s + (a.valor_total_centavos ?? 0),
              0
            ),
            comissao_centavos: bConc.reduce(
              (s, a) => s + (a.comissao_total_centavos ?? 0),
              0
            ),
          };
        })
        .sort((a, b) => b.faturamento_centavos - a.faturamento_centavos)
    : null;

  // Atendimentos concluídos sem origem informada (para alerta acionável no painel)
  const semOrigemAgs = concluidosPeriodo.filter(
    (a) => !a.origem_cliente || a.origem_cliente === "nao_informada"
  );
  const origensPendentes = {
    total: semOrigemAgs.length,
    itens: semOrigemAgs.slice(0, 8).map((a) => {
      const cli = Array.isArray(a.cliente) ? a.cliente[0] : a.cliente;
      return {
        id: a.id,
        inicio: a.inicio,
        cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
        servico_nome: a.servico_nome_snapshot,
        barbeiro_nome: barbNameMap.get(a.barbeiro_id) ?? "—",
        forma_pagamento: a.forma_pagamento ?? "pix",
      };
    }),
  };

  // Custos fixos proporcionais e lucro líquido real (somente dono)
  const custosMigrationPendente =
    isDono &&
    Boolean(
      custosFixosResult.error &&
        (custosFixosResult.error.code === "42P01" ||
          custosFixosResult.error.code === "PGRST205" ||
          (custosFixosResult.error.message ?? "")
            .toLowerCase()
            .includes("custos_fixos"))
    );
  const custosRows =
    isDono && !custosFixosResult.error
      ? ((custosFixosResult.data ?? []) as { valor_mensal_centavos: number }[])
      : [];
  const custosTotalMensalCentavos = custosRows.reduce(
    (s, c) => s + (c.valor_mensal_centavos ?? 0),
    0
  );
  const custosCalc = calcularCustosFixosPeriodo({
    totalMensalCentavos: custosTotalMensalCentavos,
    inicio,
    fim,
    spanDays,
  });

  // B9: imposto e taxa de cartão em % (crédito + débito via pagamentos_comanda) com precisão HALF-UP
  const cfgTaxas = (isDono ? configTaxasResult.data : null) as {
    imposto_percentual?: number | string | null;
    taxa_cartao_percentual?: number | string | null;
    descontar_taxas_antes_comissao?: boolean | null;
    clube_ativo?: boolean | null;
    minimo_garantido_ativo?: boolean | null;
    minimo_garantido_base?: string | null;
  } | null;

  const clubeAtivoPainel = Boolean(cfgTaxas?.clube_ativo ?? false);
  const minimoAtivoPainel = Boolean(cfgTaxas?.minimo_garantido_ativo ?? false);
  const minimoBasePainel: BaseMinimoGarantido =
    cfgTaxas?.minimo_garantido_base === "so_servicos"
      ? "so_servicos"
      : "servicos_produtos_clube";

  // Receita do Clube entra UMA ÚNICA VEZ (pela data_pagamento) e nunca duplica visitas R$ 0,00
  let faturamentoClubeCentavos = 0;
  let baseCartaoClubeCentavos = 0;
  const clubeComissaoPorBarb = new Map<string, number>();

  if (isDono && clubeAtivoPainel && !assinsClubeResult.error) {
    const visitasPorAssin = new Map<string, Map<string, number>>();
    for (const v of visitasClubeResult.data ?? []) {
      const m = visitasPorAssin.get(v.assinatura_id) ?? new Map<string, number>();
      m.set(v.barbeiro_atendente_id, (m.get(v.barbeiro_atendente_id) ?? 0) + 1);
      visitasPorAssin.set(v.assinatura_id, m);
    }

    for (const a of assinsClubeResult.data ?? []) {
      if (a.data_pagamento >= inicio && a.data_pagamento <= fim) {
        const valCent = Math.round(Number(a.valor_pago ?? 0) * 100);
        faturamentoClubeCentavos += valCent;
        if (a.forma_pagamento === "credito" || a.forma_pagamento === "debito") {
          baseCartaoClubeCentavos += valCent;
        }
      }
      const totalCom = Number(a.comissao_total_centavos ?? 0);
      if (totalCom <= 0) continue;
      if (!a.divisao_por_visitas_snapshot) {
        if (
          a.barbeiro_vendedor_id &&
          a.data_pagamento >= inicio &&
          a.data_pagamento <= fim
        ) {
          clubeComissaoPorBarb.set(
            a.barbeiro_vendedor_id,
            (clubeComissaoPorBarb.get(a.barbeiro_vendedor_id) ?? 0) + totalCom
          );
        }
      } else {
        const encerrado =
          a.status === "renovada" ||
          a.status === "vencida" ||
          a.data_vencimento < today;
        if (encerrado && a.data_vencimento >= inicio && a.data_vencimento <= fim) {
          const cm = visitasPorAssin.get(a.id) ?? new Map<string, number>();
          const shares = calcularRateioClubeExato({
            comissaoTotalCentavos: totalCom,
            visitasPorBarbeiro: Array.from(cm.entries()).map(
              ([barbeiroId, visitas]) => ({ barbeiroId, visitas })
            ),
            barbeiroVendedorId: a.barbeiro_vendedor_id ?? null,
          });
          for (const s of shares) {
            clubeComissaoPorBarb.set(
              s.barbeiroId,
              (clubeComissaoPorBarb.get(s.barbeiroId) ?? 0) + s.comissaoCentavos
            );
          }
        }
      }
    }
  }

  // Mínimo garantido mensal (desconta UMA ÚNICA VEZ no lucro — nunca soma mínimo + comissão!)
  const [py1, pm1, pd1] = inicio.split("-").map(Number);
  const [py2, pm2, pd2] = fim.split("-").map(Number);
  const lastDayMesPainel = new Date(Date.UTC(py1, pm1, 0)).getUTCDate();
  const isMesCheioPainel =
    py1 === py2 && pm1 === pm2 && pd1 === 1 && pd2 === lastDayMesPainel;

  let minimoComplementoTotalCentavos = 0;
  let comissaoClubeTotalCentavos = 0;
  for (const [, val] of clubeComissaoPorBarb) comissaoClubeTotalCentavos += val;

  if (isDono && minimoAtivoPainel && isMesCheioPainel) {
    for (const b of barbeiros) {
      if (!b.minimo_garantido_ativo) continue;
      const bConc = concluidosPeriodo.filter((a) => a.barbeiro_id === b.id);
      const bServCom = bConc.reduce(
        (s, a) => s + (a.comissao_servico_centavos ?? 0),
        0
      );
      const bProdCom = bConc.reduce(
        (s, a) => s + (a.comissao_extras_centavos ?? 0),
        0
      );
      const bClubeCom = clubeComissaoPorBarb.get(b.id) ?? 0;
      const resMin = calcularMinimoGarantidoMensal({
        moduloAtivo: true,
        barbeiroMinimoAtivo: true,
        minimoValorCentavos: Math.round(
          Number(b.minimo_garantido_valor ?? 0) * 100
        ),
        base: minimoBasePainel,
        comissaoServicosCentavos: bServCom,
        comissaoProdutosCentavos: bProdCom,
        comissaoClubeCentavos: bClubeCom,
      });
      minimoComplementoTotalCentavos += resMin.complementoCentavos;
    }
  }

  // B14 Regra 5.6: Vales-presente vendidos entram UMA VEZ; usos em comandas no período são abatidos (zero dupla contagem!)
  const valesVendidosCentavosPainel =
    isDono && !valesVendidosResult.error
      ? (valesVendidosResult.data ?? []).reduce(
          (s, v) => s + Math.round(Number(v.valor_inicial ?? 0) * 100),
          0
        )
      : 0;
  let valesUsadosNoPeriodoCentavos = 0;
  if (isDono && !movValesPeriodoResult.error) {
    const idsPeriodo = new Set(concluidosPeriodo.map((a) => a.id));
    for (const mv of movValesPeriodoResult.data ?? []) {
      const cid = mv.comanda_id as string | null;
      if (!cid || !idsPeriodo.has(cid)) continue;
      const delta = Math.round(Number(mv.valor ?? 0) * 100) * (mv.tipo === "uso" ? 1 : -1);
      valesUsadosNoPeriodoCentavos += delta;
    }
    valesUsadosNoPeriodoCentavos = Math.max(0, valesUsadosNoPeriodoCentavos);
  }
  const baseCartaoValesCentavos =
    isDono && !valesVendidosResult.error
      ? (valesVendidosResult.data ?? [])
          .filter((v) => v.forma_pagamento === "credito" || v.forma_pagamento === "debito")
          .reduce((s, v) => s + Math.round(Number(v.valor_inicial ?? 0) * 100), 0)
      : 0;

  const faturamentoComClube =
    Math.max(0, faturamentoTotal - valesUsadosNoPeriodoCentavos) +
    faturamentoClubeCentavos +
    valesVendidosCentavosPainel;
  const comissaoComClubeEMinimo =
    comissaoTotal + comissaoClubeTotalCentavos + minimoComplementoTotalCentavos;

  const impostoPct = Number(cfgTaxas?.imposto_percentual ?? 0);
  const taxaCartaoPct = Number(cfgTaxas?.taxa_cartao_percentual ?? 0);
  const descontarTaxasAntesComissao = Boolean(
    cfgTaxas?.descontar_taxas_antes_comissao ?? false
  );

  const b9 = calcularBreakdownLucroB9({
    faturamentoBrutoCentavos: faturamentoComClube,
    baseCartaoCentavos:
      baseCartaoCentavos + baseCartaoClubeCentavos + baseCartaoValesCentavos,
    comissaoOriginalCentavos: comissaoComClubeEMinimo,
    custosFixosPeriodoCentavos: custosCalc.centavos,
    impostoPercentual: impostoPct,
    taxaCartaoPercentual: taxaCartaoPct,
    descontarTaxasAntesComissao,
  });

  const margemBrutaCentavos = faturamentoComClube - b9.comissaoEfetivaCentavos;
  const lucroLiquidoCentavos = isDono ? b9.lucroLiquidoCentavos : null;
  const margemLiquidaPct = isDono ? b9.margemLiquidaPct : 0;

  // Relatório de comandas zeradas / com desconto (Prompt 3)
  const barbNomeMap = new Map(
    barbeiros.map((b) => [b.id, b.apelido || b.nome])
  );
  const ajustadasItens = concluidosPeriodo
    .filter((a) => {
      const tabelaCent = a.preco_servico_centavos + (a.valor_extras_centavos ?? 0);
      const pagoCent = a.valor_total_centavos ?? 0;
      const descCent = Math.round(Number(a.desconto ?? 0) * 100);
      return Boolean(a.motivo_ajuste) || descCent > 0 || pagoCent < tabelaCent;
    })
    .map((a) => {
      const cli = Array.isArray(a.cliente) ? a.cliente[0] : a.cliente;
      const tabelaCent = Math.max(
        Math.round(Number(a.valor_tabela ?? 0) * 100),
        a.preco_servico_centavos + (a.valor_extras_centavos ?? 0)
      );
      const pagoCent = a.valor_total_centavos ?? 0;
      const descCent = Math.max(
        Math.round(Number(a.desconto ?? 0) * 100),
        Math.max(0, tabelaCent - pagoCent)
      );
      return {
        id: a.id,
        inicio: a.inicio,
        barbeiro_id: a.barbeiro_id,
        barbeiro_nome: barbNomeMap.get(a.barbeiro_id) ?? "—",
        cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
        servico_nome: a.servico_nome_snapshot,
        motivo_ajuste: (a.motivo_ajuste as string | null) ?? "outro",
        valor_tabela_centavos: tabelaCent,
        valor_pago_centavos: pagoCent,
        desconto_centavos: descCent,
        comissao_total_centavos: a.comissao_total_centavos ?? 0,
        obs_comanda: (a.obs_comanda as string | null) ?? null,
      };
    })
    .sort((a, b) => b.inicio.localeCompare(a.inicio));

  const motivoResumoMap = new Map<
    string,
    { qtd: number; total_desconto_centavos: number }
  >();
  for (const item of ajustadasItens) {
    const cur = motivoResumoMap.get(item.motivo_ajuste) ?? {
      qtd: 0,
      total_desconto_centavos: 0,
    };
    cur.qtd += 1;
    cur.total_desconto_centavos += item.desconto_centavos;
    motivoResumoMap.set(item.motivo_ajuste, cur);
  }
  const comandasAjustadas = {
    total_qtd: ajustadasItens.length,
    total_desconto_centavos: ajustadasItens.reduce(
      (s, i) => s + i.desconto_centavos,
      0
    ),
    por_motivo: Array.from(motivoResumoMap.entries())
      .map(([motivo, stats]) => ({ motivo, ...stats }))
      .sort((a, b) => b.total_desconto_centavos - a.total_desconto_centavos),
    itens: ajustadasItens.slice(0, 250),
    truncado: ajustadasItens.length > 250,
    barbeiros: barbeiros.map((b) => ({ id: b.id, nome: b.apelido || b.nome })),
  };

  return NextResponse.json({
    isDono,
    incluirHistorico,
    inicio,
    fim,
    prevInicio,
    prevFim,
    granularity,
    diasClienteSumido: limitDays,
    kpis: {
      faturamento_total_centavos: faturamentoComClube,
      faturamento_servicos_centavos: faturamentoServicos,
      faturamento_extras_centavos: faturamentoExtras,
      clube_receita_centavos: faturamentoClubeCentavos,
      vales_vendidos_centavos: valesVendidosCentavosPainel,
      vales_abatidos_centavos: valesUsadosNoPeriodoCentavos,
      minimo_complemento_centavos: minimoComplementoTotalCentavos,
      descontos_centavos: faturamentoDescontosCentavos,
      gorjetas_total_centavos: gorjetasTotalCentavos,
      faturamento_anterior_centavos: faturamentoAnterior,
      comissao_total_centavos: comissaoComClubeEMinimo,
      margem_loja_centavos: Math.max(0, margemBrutaCentavos),
      lucro_liquido_centavos: lucroLiquidoCentavos,
      margem_liquida_pct: isDono ? margemLiquidaPct : null,
      qtd_concluidos: concluidosPeriodo.length,
      qtd_concluidos_anterior: prevConcluidos.length,
      total_agendamentos_periodo: agsPeriodo.length,
      taxa_conclusao_pct:
        agsPeriodo.length > 0
          ? Math.round((concluidosPeriodo.length / agsPeriodo.length) * 100)
          : 0,
      ticket_medio_centavos:
        concluidosPeriodo.length > 0
          ? Math.round(faturamentoTotal / concluidosPeriodo.length)
          : 0,
    },
    custosFixos: isDono
      ? {
          total_mensal_centavos: custosTotalMensalCentavos,
          periodo_centavos: custosCalc.centavos,
          mes_cheio: custosCalc.mesCheio,
          fator_label: custosCalc.fatorLabel,
          qtd_ativos: custosRows.length,
          migration_pendente: custosMigrationPendente,
        }
      : null,
    taxas: isDono
      ? {
          imposto_percentual: impostoPct,
          taxa_cartao_percentual: taxaCartaoPct,
          descontar_taxas_antes_comissao: descontarTaxasAntesComissao,
          base_cartao_centavos: baseCartaoCentavos,
          taxa_cartao_centavos: b9.taxaCartaoCentavos,
          imposto_centavos: b9.impostoCentavos,
          comissao_efetiva_centavos: b9.comissaoEfetivaCentavos,
          economia_comissao_centavos: b9.economiaComissaoTaxasCentavos,
        }
      : null,
    perdas,
    perdasInicioLimitado,
    perdasDataInicio: perdasStartDate,
    porOrigem,
    porPagamento,
    porTurno,
    serieDiaria,
    origensPendentes,
    comandasAjustadas,
    retencao: {
      novos,
      recorrentes,
      sumidos_total: sumidos.length,
      sumidos: sumidos.slice(0, 6),
    },
    rankingBarbeiros,
  });
}
