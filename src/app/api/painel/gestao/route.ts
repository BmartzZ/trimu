import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToDateStr,
  applyExcecaoCalendario,
  getDayOfWeekFromDateStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
  hhmmToMinutes,
} from "@/lib/slots";
import {
  calcularOcupacaoAgendaPct,
  calcularRitmoMeta,
  calcularVariacaoPct,
  getMonthDateRange,
  getPreviousMesAno,
} from "@/lib/panel-metrics";
import type {
  Barbeiro,
  BloqueioAgenda,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  MetaMensal,
} from "@/types/database";

const MES_RE = /^\d{4}-\d{2}$/;

function calcMinutosDisponiveisBarbeiro(params: {
  barbeiroId: string;
  startDate: string;
  endDate: string;
  fuso: string;
  horariosLoja: HorarioBarbearia[];
  horariosBarbeiros: HorarioBarbeiro[];
  bloqueios: BloqueioAgenda[];
  excecoes: ExcecaoCalendario[];
}): number {
  const {
    barbeiroId,
    startDate,
    endDate,
    fuso,
    horariosLoja,
    horariosBarbeiros,
    bloqueios,
    excecoes,
  } = params;

  const lojaMap = new Map(horariosLoja.map((h) => [h.dia_semana, h]));
  const barbHorMap = new Map(
    horariosBarbeiros
      .filter((h) => h.barbeiro_id === barbeiroId)
      .map((h) => [h.dia_semana, h])
  );
  const excMap = new Map(excecoes.map((e) => [e.data, e]));
  const barbBloqueios = bloqueios.filter(
    (b) => b.barbeiro_id === null || b.barbeiro_id === barbeiroId
  );

  let total = 0;
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 35) {
    const dow = getDayOfWeekFromDateStr(cursor);
    const exc = excMap.get(cursor) ?? null;
    const lojaEff = applyExcecaoCalendario(cursor, lojaMap.get(dow), exc);
    if (lojaEff?.aberto) {
      const isAbertoEspecial = exc?.tipo === "aberto_especial";
      const esc = barbHorMap.get(dow);
      if (isAbertoEspecial || !esc || esc.trabalha) {
        const s =
          !isAbertoEspecial && esc?.hora_inicio
            ? hhmmToMinutes(esc.hora_inicio)
            : hhmmToMinutes(lojaEff.hora_abertura);
        const e =
          !isAbertoEspecial && esc?.hora_fim
            ? hhmmToMinutes(esc.hora_fim)
            : hhmmToMinutes(lojaEff.hora_fechamento);
        if (s !== null && e !== null && e > s) {
          let minsDia = e - s;
          // Desconta almoço/janta apenas em dias normais
          if (!isAbertoEspecial) {
            const pauses: [string | null | undefined, string | null | undefined][] = esc
              ? [
                  [esc.almoco_inicio, esc.almoco_fim],
                  [esc.janta_inicio, esc.janta_fim],
                ]
              : [
                  [lojaEff.intervalo_inicio, lojaEff.intervalo_fim],
                  [lojaEff.janta_inicio, lojaEff.janta_fim],
                ];
            for (const [pi, pf] of pauses) {
              const ps = hhmmToMinutes(pi);
              const pe = hhmmToMinutes(pf);
              if (ps !== null && pe !== null && pe > ps) {
                const overlap = Math.max(0, Math.min(e, pe) - Math.max(s, ps));
                minsDia -= overlap;
              }
            }
          }
          // Desconta bloqueios sobrepostos ao dia
          const { startIso, endIso } = getUtcRangeForLocalDate(cursor, fuso);
          const dayStartMs = new Date(startIso).getTime();
          const dayEndMs = new Date(endIso).getTime();
          for (const bl of barbBloqueios) {
            const bs = new Date(bl.inicio).getTime();
            const be = new Date(bl.fim).getTime();
            const ovMs = Math.max(0, Math.min(dayEndMs, be) - Math.max(dayStartMs, bs));
            if (ovMs > 0) {
              minsDia -= Math.round(ovMs / 60_000);
            }
          }
          total += Math.max(0, minsDia);
        }
      }
    }
    cursor = addDaysToDateStr(cursor, 1, fuso);
    guard += 1;
  }
  return total;
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const today = getTodayDateStr(fuso);
  const currentMes = today.slice(0, 7);
  const { searchParams } = new URL(request.url);
  const mesParam = searchParams.get("mes");
  const mesAno = mesParam && MES_RE.test(mesParam) ? mesParam : currentMes;
  const prevMesAno = getPreviousMesAno(mesAno);

  const curRange = getMonthDateRange(mesAno);
  const prevRange = getMonthDateRange(prevMesAno);
  const curUtcStart = getUtcRangeForLocalDate(curRange.inicio, fuso).startIso;
  const curUtcEnd = getUtcRangeForLocalDate(curRange.fim, fuso).endIso;
  const prevUtcStart = getUtcRangeForLocalDate(prevRange.inicio, fuso).startIso;
  const prevUtcEnd = getUtcRangeForLocalDate(prevRange.fim, fuso).endIso;

  const isMesPassado = mesAno < currentMes;
  const isMesFuturo = mesAno > currentMes;
  const diaAtual = Number(today.slice(8, 10));

  const supabase = await createClient();

  const [
    { data: cfgData },
    { data: barbeirosData },
    { data: agsCurData },
    { data: agsPrevData },
    { data: historicoCliData },
    { data: horariosLojaData },
    { data: horariosBarbData },
    { data: bloqueiosData },
    { data: excecoesData },
    { data: metasData, error: metasErr },
    { data: assinsData },
    { data: servicosEstData },
  ] = await Promise.all([
    supabase
      .from("configuracoes_barbearia")
      .select("clube_ativo, estoque_ativo, clube_dias_alerta_vencimento")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("barbeiros")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true }),
    supabase
      .from("agendamentos")
      .select(
        "id, barbeiro_id, cliente_id, duracao_min, inicio, fim, status, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_total_centavos, motivo_ajuste, extras:agendamento_extras(tipo_item, quantidade, valor_centavos)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .gte("inicio", curUtcStart)
      .lt("inicio", curUtcEnd),
    supabase
      .from("agendamentos")
      .select(
        "id, barbeiro_id, cliente_id, duracao_min, inicio, fim, status, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_total_centavos, motivo_ajuste, extras:agendamento_extras(tipo_item, quantidade, valor_centavos)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .gte("inicio", prevUtcStart)
      .lt("inicio", prevUtcEnd),
    supabase
      .from("agendamentos")
      .select("cliente_id, inicio")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("status", "concluido")
      .lt("inicio", curUtcEnd)
      .order("inicio", { ascending: true }),
    supabase
      .from("horarios_barbearia")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("horarios_barbeiro")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("bloqueios_agenda")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .lt("inicio", curUtcEnd)
      .gt("fim", prevUtcStart),
    supabase
      .from("excecoes_calendario")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .gte("data", prevRange.inicio)
      .lte("data", curRange.fim),
    supabase
      .from("metas_mensais")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("mes_ano", mesAno),
    supabase
      .from("assinaturas_clube")
      .select(
        "id, cliente_id, status, data_pagamento, data_vencimento, barbeiro_vendedor_id, valor_pago, cliente:clientes(nome, telefone_whatsapp, sem_contato), plano:planos_clube(nome)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .neq("status", "cancelada"),
    supabase
      .from("servicos")
      .select("id, nome, tipo, estoque_atual, estoque_minimo, controlar_estoque, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .in("tipo", ["produto", "bebida"])
      .eq("ativo", true),
  ]);

  const clubeAtivo = Boolean(cfgData?.clube_ativo ?? false);
  const estoqueAtivo = Boolean(cfgData?.estoque_ativo ?? false);
  const diasAlertaClube = Number(cfgData?.clube_dias_alerta_vencimento ?? 5);
  const metasMigrationPendente = Boolean(
    metasErr &&
      (metasErr.code === "42P01" ||
        metasErr.code === "PGRST205" ||
        (metasErr.message ?? "").toLowerCase().includes("metas_mensais"))
  );

  // Primeira visita concluída de cada cliente (p/ retenção %)
  const primeiraVisitaPorCli = new Map<string, string>();
  for (const h of historicoCliData ?? []) {
    if (!primeiraVisitaPorCli.has(h.cliente_id)) {
      primeiraVisitaPorCli.set(h.cliente_id, h.inicio);
    }
  }

  const barbeiros = (barbeirosData ?? []) as Barbeiro[];
  const agsCur = agsCurData ?? [];
  const agsPrev = agsPrevData ?? [];
  const horariosLoja = (horariosLojaData ?? []) as HorarioBarbearia[];
  const horariosBarb = (horariosBarbData ?? []) as HorarioBarbeiro[];
  const bloqueios = (bloqueiosData ?? []) as BloqueioAgenda[];
  const excecoes = (excecoesData ?? []) as ExcecaoCalendario[];
  const assins = assinsData ?? [];
  const metasRows = metasMigrationPendente ? [] : ((metasData ?? []) as MetaMensal[]);

  type AgRow = (typeof agsCur)[number];

  function calcStatsPeriodo(
    barbeiroId: string,
    ags: AgRow[],
    range: { inicio: string; fim: string },
    utcStart: string
  ) {
    const mine = ags.filter((a) => a.barbeiro_id === barbeiroId);
    const concluidos = mine.filter((a) => a.status === "concluido");
    const faltas = mine.filter((a) => a.status === "falta").length;
    const cancelamentos = mine.filter((a) => a.status === "cancelado").length;
    const faturamentoCentavos = concluidos.reduce(
      (s, a) => s + (a.valor_total_centavos ?? 0),
      0
    );
    const comissaoCentavos = concluidos.reduce(
      (s, a) => s + (a.comissao_total_centavos ?? 0),
      0
    );
    const ticketMedioCentavos =
      concluidos.length > 0 ? Math.round(faturamentoCentavos / concluidos.length) : 0;

    let servicosCentavos = 0;
    let produtosCentavos = 0;
    let produtosQtd = 0;
    for (const a of concluidos) {
      const extList = ((a as {
        extras?: { tipo_item?: string; quantidade?: number; valor_centavos?: number }[];
      }).extras ?? []);
      const servBruto = a.preco_servico_centavos ?? 0;
      const extBruto = a.valor_extras_centavos ?? 0;
      const tabela = servBruto + extBruto;
      const pago = a.valor_total_centavos ?? 0;
      if (a.motivo_ajuste === "visita_clube" && pago < tabela) {
        const pagoExt = Math.min(pago, extBruto);
        servicosCentavos += Math.max(0, pago - pagoExt);
      } else if (tabela > 0 && pago < tabela) {
        const pagoExt = Math.round((extBruto * pago) / tabela);
        servicosCentavos += Math.max(0, pago - pagoExt);
      } else {
        servicosCentavos += Math.max(0, pago - extBruto);
      }
      for (const ex of extList) {
        if ((ex.tipo_item ?? "produto") === "produto") {
          produtosQtd += Number(ex.quantidade ?? 1);
          produtosCentavos += Number(ex.valor_centavos ?? 0);
        }
      }
    }

    const clubesVendidosQtd = clubeAtivo
      ? assins.filter(
          (as) =>
            as.barbeiro_vendedor_id === barbeiroId &&
            as.data_pagamento >= range.inicio &&
            as.data_pagamento <= range.fim
        ).length
      : 0;

    const cliSet = new Set(concluidos.map((a) => a.cliente_id));
    let recorrentes = 0;
    for (const cid of cliSet) {
      const prim = primeiraVisitaPorCli.get(cid);
      if (prim && prim < utcStart) recorrentes += 1;
    }
    const retencaoPct =
      cliSet.size > 0 ? Number(((recorrentes / cliSet.size) * 100).toFixed(1)) : 0;

    const minutosOcupados = mine
      .filter((a) => a.status === "agendado" || a.status === "concluido")
      .reduce((s, a) => s + Number(a.duracao_min ?? 30), 0);
    const minutosDisponiveis = calcMinutosDisponiveisBarbeiro({
      barbeiroId,
      startDate: range.inicio,
      endDate: range.fim,
      fuso,
      horariosLoja,
      horariosBarbeiros: horariosBarb,
      bloqueios,
      excecoes,
    });
    const ocupacaoPct = calcularOcupacaoAgendaPct(minutosOcupados, minutosDisponiveis);

    return {
      faturamento_centavos: faturamentoCentavos,
      servicos_centavos: servicosCentavos,
      atendimentos_concluidos: concluidos.length,
      ticket_medio_centavos: ticketMedioCentavos,
      comissao_centavos: comissaoCentavos,
      faltas,
      cancelamentos,
      produtos_qtd: produtosQtd,
      produtos_centavos: produtosCentavos,
      clubes_qtd: clubesVendidosQtd,
      retencao_pct: retencaoPct,
      clientes_unicos: cliSet.size,
      clientes_recorrentes: recorrentes,
      ocupacao_pct: ocupacaoPct,
      minutos_ocupados: minutosOcupados,
      minutos_disponiveis: minutosDisponiveis,
    };
  }

  const barbeirosExibidos = barbeiros.filter(
    (b) =>
      b.ativo ||
      agsCur.some((a) => a.barbeiro_id === b.id) ||
      agsPrev.some((a) => a.barbeiro_id === b.id)
  );

  const evolucaoBarbeiros = barbeirosExibidos.map((b) => {
    const cur = calcStatsPeriodo(b.id, agsCur, curRange, curUtcStart);
    const prev = calcStatsPeriodo(b.id, agsPrev, prevRange, prevUtcStart);
    return {
      barbeiro: {
        id: b.id,
        nome: b.apelido || b.nome,
        nome_completo: b.nome,
        cor_agenda: b.cor_agenda,
        foto_url: b.foto_url ?? null,
        ativo: b.ativo,
      },
      atual: cur,
      anterior: prev,
      variacao: {
        faturamento_pct: calcularVariacaoPct(
          cur.faturamento_centavos,
          prev.faturamento_centavos
        ),
        atendimentos_pct: calcularVariacaoPct(
          cur.atendimentos_concluidos,
          prev.atendimentos_concluidos
        ),
        ticket_medio_pct: calcularVariacaoPct(
          cur.ticket_medio_centavos,
          prev.ticket_medio_centavos
        ),
        comissao_pct: calcularVariacaoPct(
          cur.comissao_centavos,
          prev.comissao_centavos
        ),
        faltas_pct: calcularVariacaoPct(cur.faltas, prev.faltas),
        cancelamentos_pct: calcularVariacaoPct(
          cur.cancelamentos,
          prev.cancelamentos
        ),
        produtos_centavos_pct: calcularVariacaoPct(
          cur.produtos_centavos,
          prev.produtos_centavos
        ),
        produtos_qtd_pct: calcularVariacaoPct(
          cur.produtos_qtd,
          prev.produtos_qtd
        ),
        clubes_qtd_pct: calcularVariacaoPct(cur.clubes_qtd, prev.clubes_qtd),
        retencao_pct: calcularVariacaoPct(cur.retencao_pct, prev.retencao_pct),
        ocupacao_pct: calcularVariacaoPct(cur.ocupacao_pct, prev.ocupacao_pct),
      },
    };
  });

  // Totais gerais p/ Metas Mensais
  const totalServicosCur = evolucaoBarbeiros.reduce(
    (s, r) => s + r.atual.servicos_centavos,
    0
  );
  const totalProdutosCentCur = evolucaoBarbeiros.reduce(
    (s, r) => s + r.atual.produtos_centavos,
    0
  );
  const totalProdutosQtdCur = evolucaoBarbeiros.reduce(
    (s, r) => s + r.atual.produtos_qtd,
    0
  );
  const totalClubesCur = clubeAtivo
    ? assins.filter(
        (as) =>
          as.data_pagamento >= curRange.inicio &&
          as.data_pagamento <= curRange.fim
      ).length
    : 0;

  const metaGeralRow = metasRows.find((m) => m.barbeiro_id === null) ?? null;
  const metaGeral = {
    meta_servicos_centavos: metaGeralRow?.meta_servicos_centavos ?? 0,
    meta_produtos_centavos: metaGeralRow?.meta_produtos_centavos ?? 0,
    meta_produtos_qtd: metaGeralRow?.meta_produtos_qtd ?? 0,
    meta_clubes_qtd: metaGeralRow?.meta_clubes_qtd ?? 0,
    servicos: calcularRitmoMeta({
      realizado: totalServicosCur,
      meta: metaGeralRow?.meta_servicos_centavos ?? 0,
      diaAtual,
      totalDiasMes: curRange.totalDias,
      isMesPassado,
      isMesFuturo,
    }),
    produtos_valor: calcularRitmoMeta({
      realizado: totalProdutosCentCur,
      meta: metaGeralRow?.meta_produtos_centavos ?? 0,
      diaAtual,
      totalDiasMes: curRange.totalDias,
      isMesPassado,
      isMesFuturo,
    }),
    produtos_qtd: calcularRitmoMeta({
      realizado: totalProdutosQtdCur,
      meta: metaGeralRow?.meta_produtos_qtd ?? 0,
      diaAtual,
      totalDiasMes: curRange.totalDias,
      isMesPassado,
      isMesFuturo,
    }),
    clubes: calcularRitmoMeta({
      realizado: totalClubesCur,
      meta: metaGeralRow?.meta_clubes_qtd ?? 0,
      diaAtual,
      totalDiasMes: curRange.totalDias,
      isMesPassado,
      isMesFuturo,
    }),
  };

  const metasPorBarbeiro = barbeirosExibidos
    .filter((b) => b.ativo)
    .map((b) => {
      const mRow = metasRows.find((m) => m.barbeiro_id === b.id) ?? null;
      const ev = evolucaoBarbeiros.find((e) => e.barbeiro.id === b.id)!;
      return {
        barbeiro_id: b.id,
        barbeiro_nome: b.apelido || b.nome,
        cor_agenda: b.cor_agenda,
        foto_url: b.foto_url ?? null,
        meta_servicos_centavos: mRow?.meta_servicos_centavos ?? 0,
        meta_produtos_centavos: mRow?.meta_produtos_centavos ?? 0,
        meta_produtos_qtd: mRow?.meta_produtos_qtd ?? 0,
        meta_clubes_qtd: mRow?.meta_clubes_qtd ?? 0,
        servicos: calcularRitmoMeta({
          realizado: ev.atual.servicos_centavos,
          meta: mRow?.meta_servicos_centavos ?? 0,
          diaAtual,
          totalDiasMes: curRange.totalDias,
          isMesPassado,
          isMesFuturo,
        }),
        produtos_valor: calcularRitmoMeta({
          realizado: ev.atual.produtos_centavos,
          meta: mRow?.meta_produtos_centavos ?? 0,
          diaAtual,
          totalDiasMes: curRange.totalDias,
          isMesPassado,
          isMesFuturo,
        }),
        produtos_qtd: calcularRitmoMeta({
          realizado: ev.atual.produtos_qtd,
          meta: mRow?.meta_produtos_qtd ?? 0,
          diaAtual,
          totalDiasMes: curRange.totalDias,
          isMesPassado,
          isMesFuturo,
        }),
        clubes: calcularRitmoMeta({
          realizado: ev.atual.clubes_qtd,
          meta: mRow?.meta_clubes_qtd ?? 0,
          diaAtual,
          totalDiasMes: curRange.totalDias,
          isMesPassado,
          isMesFuturo,
        }),
      };
    });

  // Central de Avisos acionável
  const limitDateClube = addDaysToDateStr(today, diasAlertaClube, fuso);
  const clubeVencendo = clubeAtivo
    ? assins
        .filter(
          (a) =>
            (a.status === "ativa" || a.status === "vencida") &&
            a.data_vencimento >= addDaysToDateStr(today, -15, fuso) &&
            a.data_vencimento <= limitDateClube
        )
        .map((a) => {
          const cli = (Array.isArray(a.cliente) ? a.cliente[0] : a.cliente) as {
            nome?: string;
            telefone_whatsapp?: string;
            sem_contato?: boolean;
          } | null;
          const pl = (Array.isArray(a.plano) ? a.plano[0] : a.plano) as {
            nome?: string;
          } | null;
          const [ty, tm, td] = today.split("-").map(Number);
          const [vy, vm, vd] = a.data_vencimento.split("-").map(Number);
          const diasParaVencer = Math.round(
            (Date.UTC(vy, vm - 1, vd) - Date.UTC(ty, tm - 1, td)) / 86_400_000
          );
          const firstNome = (cli?.nome ?? "Cliente").split(" ")[0];
          const semContato = Boolean(cli?.sem_contato) || !cli?.telefone_whatsapp;
          const mensagem =
            diasParaVencer < 0
              ? `Olá ${firstNome}! Seu plano ${pl?.nome ?? "do Clube"} na ${ctx.barbearia.nome} venceu em ${a.data_vencimento.split("-").reverse().join("/")}. Quer renovar agora para continuar aproveitando?`
              : diasParaVencer === 0
                ? `Olá ${firstNome}! Seu plano ${pl?.nome ?? "do Clube"} na ${ctx.barbearia.nome} vence hoje. Vamos renovar?`
                : `Olá ${firstNome}! Passando para avisar que seu plano ${pl?.nome ?? "do Clube"} na ${ctx.barbearia.nome} vence em ${diasParaVencer} dia(s) (${a.data_vencimento.split("-").reverse().join("/")}). Deseja renovar?`;
          return {
            id: a.id as string,
            cliente_nome: cli?.nome ?? "Cliente",
            cliente_telefone: semContato ? null : (cli?.telefone_whatsapp ?? null),
            sem_contato: semContato,
            plano_nome: pl?.nome ?? "Clube",
            data_vencimento: a.data_vencimento as string,
            dias_para_vencer: diasParaVencer,
            mensagem_whatsapp: mensagem,
          };
        })
        .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)
    : [];

  const estoqueBaixo = estoqueAtivo
    ? (servicosEstData ?? [])
        .filter(
          (s) =>
            Boolean(s.controlar_estoque) &&
            Number(s.estoque_atual ?? 0) <= Number(s.estoque_minimo ?? 0)
        )
        .map((s) => ({
          id: s.id as string,
          nome: s.nome as string,
          tipo: s.tipo as string,
          estoque_atual: Number(s.estoque_atual ?? 0),
          estoque_minimo: Number(s.estoque_minimo ?? 0),
        }))
    : [];

  const barbeirosAtrasados = metasPorBarbeiro
    .filter(
      (m) =>
        m.servicos.status === "atrasado" ||
        m.produtos_valor.status === "atrasado" ||
        m.produtos_qtd.status === "atrasado" ||
        (clubeAtivo && m.clubes.status === "atrasado")
    )
    .map((m) => {
      const areas: string[] = [];
      if (m.servicos.status === "atrasado") areas.push("Serviços");
      if (m.produtos_valor.status === "atrasado" || m.produtos_qtd.status === "atrasado") {
        areas.push("Produtos");
      }
      if (clubeAtivo && m.clubes.status === "atrasado") areas.push("Clube");
      return {
        barbeiro_id: m.barbeiro_id,
        barbeiro_nome: m.barbeiro_nome,
        areas,
        servicos_pct: m.servicos.pctRealizado,
        esperado_pct: m.servicos.pctEsperado,
      };
    });

  return NextResponse.json({
    mesAno,
    prevMesAno,
    clubeAtivo,
    estoqueAtivo,
    metasMigrationPendente,
    evolucaoBarbeiros,
    metas: {
      geral: metaGeral,
      porBarbeiro: metasPorBarbeiro,
    },
    centralAvisos: {
      clubeVencendo,
      estoqueBaixo,
      barbeirosAtrasados,
    },
  });
}
