import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToDateStr,
  getMondayOfWeekStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import { FORMAS_PAGAMENTO } from "@/lib/constants";
import {
  calcularMinimoGarantidoMensal,
  calcularRateioClubeExato,
  type BaseMinimoGarantido,
} from "@/lib/club-and-minimum";
import type {
  AgendamentoExtra,
  Barbeiro,
  FormaPagamento,
  PapelUsuario,
} from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface FechamentoRow {
  id: string;
  barbearia_id: string;
  barbeiro_id: string;
  periodo_inicio: string;
  periodo_fim: string;
  qtd_atendimentos: number;
  total_servicos_centavos: number;
  total_extras_centavos: number;
  comissao_servicos_centavos: number;
  comissao_extras_centavos: number;
  comissao_total_centavos: number;
  status: "fechado" | "pago";
  fechado_em: string;
  pago_em: string | null;
  observacoes: string | null;
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const incluirHistorico = searchParams.get("incluirHistorico") === "1";
  const fuso = ctx.barbearia.fuso_horario;
  const today = getTodayDateStr(fuso);
  const defaultInicio = getMondayOfWeekStr(today, fuso);
  const defaultFim = addDaysToDateStr(defaultInicio, 6, fuso);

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
      { error: "A data inicial deve ser menor ou igual à final." },
      { status: 400 }
    );
  }

  const isDono = ctx.perfil.papel === "dono";
  const supabase = await createClient();

  const { startIso } = getUtcRangeForLocalDate(inicio, fuso);
  const { endIso } = getUtcRangeForLocalDate(fim, fuso);

  const barberFilterId = !isDono ? ctx.barbeiro?.id ?? null : null;
  if (!isDono && !barberFilterId) {
    return NextResponse.json({
      isDono,
      inicio,
      fim,
      fusoHorario: fuso,
      resumoPorBarbeiro: [],
      totaisLoja: null,
      resumoCaixa: null,
      historicoFechamentos: [],
    });
  }

  let barbQuery = supabase
    .from("barbeiros")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ordem", { ascending: true });
  let agsQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbeiro_id, inicio, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, gorjeta, motivo_ajuste, comissao_servico_pct_snapshot, comissao_extra_pct_snapshot, comissao_servico_centavos, comissao_extras_centavos, comissao_total_centavos, forma_pagamento, origem_cliente, concluido_em, importado_historico, cliente:clientes(nome), extras:agendamento_extras(*), pagamentos:pagamentos_comanda(forma, valor)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso)
    .order("inicio", { ascending: true });
  if (!incluirHistorico) {
    agsQuery = agsQuery.eq("importado_historico", false);
  }
  let histQuery = supabase
    .from("fechamentos_comissao")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("periodo_inicio", { ascending: false })
    .order("fechado_em", { ascending: false })
    .limit(40);
  let overlapQuery = supabase
    .from("fechamentos_comissao")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .lte("periodo_inicio", fim)
    .gte("periodo_fim", inicio);

  if (barberFilterId) {
    barbQuery = barbQuery.eq("id", barberFilterId);
    agsQuery = agsQuery.eq("barbeiro_id", barberFilterId);
    histQuery = histQuery.eq("barbeiro_id", barberFilterId);
    overlapQuery = overlapQuery.eq("barbeiro_id", barberFilterId);
  }

  // Um único Promise.all traz barbeiros, agendamentos (+ extras e pagamentos), histórico, sobreposições e configs Clube/Mínimo
  const [
    { data: barbeirosData },
    { data: agsData },
    { data: histData },
    { data: overlapData },
    { data: cfgClubeMin },
    { data: assinsClubeData },
    { data: visitasClubeData },
    { data: valesVendidosData, error: valesVendErr },
    { data: movValesData, error: movValesErr },
  ] = await Promise.all([
    barbQuery,
    agsQuery,
    histQuery,
    overlapQuery,
    supabase
      .from("configuracoes_barbearia")
      .select(
        "clube_ativo, clube_divisao_por_visitas, minimo_garantido_ativo, minimo_garantido_base"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("assinaturas_clube")
      .select(
        "id, status, data_pagamento, data_vencimento, barbeiro_vendedor_id, valor_pago, forma_pagamento, comissao_total_centavos, divisao_por_visitas_snapshot"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .neq("status", "cancelada")
      .or(
        `and(data_pagamento.gte.${inicio},data_pagamento.lte.${fim}),and(data_vencimento.gte.${inicio},data_vencimento.lte.${fim})`
      ),
    supabase
      .from("visitas_clube")
      .select("assinatura_id, barbeiro_atendente_id")
      .eq("barbearia_id", ctx.barbearia.id),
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

  const clubeAtivo = Boolean(cfgClubeMin?.clube_ativo ?? false);
  const minimoModuloAtivo = Boolean(cfgClubeMin?.minimo_garantido_ativo ?? false);
  const minimoBase: BaseMinimoGarantido =
    cfgClubeMin?.minimo_garantido_base === "so_servicos"
      ? "so_servicos"
      : "servicos_produtos_clube";

  // Verifica se o período selecionado é um mês calendário completo (p/ aplicar mínimo mensal)
  const [sy, sm, sd] = inicio.split("-").map(Number);
  const [ey, em, ed] = fim.split("-").map(Number);
  const ultimoDiaMes = new Date(Date.UTC(sy, sm, 0)).getUTCDate();
  const isMesCheio = sy === ey && sm === em && sd === 1 && ed === ultimoDiaMes;

  // Comissão do Clube por barbeiro (fechada vs prévia em aberto)
  const clubeComissaoFechadaPorBarb = new Map<string, number>();
  const clubePreviaPorBarb = new Map<string, number>();
  if (clubeAtivo && assinsClubeData) {
    const visitasPorAssin = new Map<string, Map<string, number>>();
    for (const v of visitasClubeData ?? []) {
      const m = visitasPorAssin.get(v.assinatura_id) ?? new Map<string, number>();
      m.set(v.barbeiro_atendente_id, (m.get(v.barbeiro_atendente_id) ?? 0) + 1);
      visitasPorAssin.set(v.assinatura_id, m);
    }

    for (const a of assinsClubeData) {
      const totalCom = Number(a.comissao_total_centavos ?? 0);
      if (totalCom <= 0) continue;

      if (!a.divisao_por_visitas_snapshot) {
        if (
          a.barbeiro_vendedor_id &&
          a.data_pagamento >= inicio &&
          a.data_pagamento <= fim
        ) {
          clubeComissaoFechadaPorBarb.set(
            a.barbeiro_vendedor_id,
            (clubeComissaoFechadaPorBarb.get(a.barbeiro_vendedor_id) ?? 0) +
              totalCom
          );
        }
      } else {
        const encerrado =
          a.status === "renovada" ||
          a.status === "vencida" ||
          a.data_vencimento < today;
        const pertencaPeriodo = encerrado
          ? a.data_vencimento >= inicio && a.data_vencimento <= fim
          : a.data_pagamento >= inicio && a.data_pagamento <= fim;
        if (!pertencaPeriodo) continue;

        const contagemMap = visitasPorAssin.get(a.id) ?? new Map<string, number>();
        const shares = calcularRateioClubeExato({
          comissaoTotalCentavos: totalCom,
          visitasPorBarbeiro: Array.from(contagemMap.entries()).map(
            ([barbeiroId, visitas]) => ({ barbeiroId, visitas })
          ),
          barbeiroVendedorId: a.barbeiro_vendedor_id ?? null,
        });

        for (const s of shares) {
          if (encerrado) {
            clubeComissaoFechadaPorBarb.set(
              s.barbeiroId,
              (clubeComissaoFechadaPorBarb.get(s.barbeiroId) ?? 0) +
                s.comissaoCentavos
            );
          } else {
            clubePreviaPorBarb.set(
              s.barbeiroId,
              (clubePreviaPorBarb.get(s.barbeiroId) ?? 0) + s.comissaoCentavos
            );
          }
        }
      }
    }
  }

  const barbeiros = (barbeirosData ?? []) as Barbeiro[];
  const extras: AgendamentoExtra[] = [];
  const ags = (agsData ?? []).map((row) => {
    const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
    const rowExtras = ((row as { extras?: AgendamentoExtra[] }).extras ?? [])
      .slice()
      .sort((a, b) => a.registrado_em.localeCompare(b.registrado_em));
    const rowPagamentos = (
      (row as { pagamentos?: { forma: string; valor: number }[] }).pagamentos ?? []
    );
    extras.push(...rowExtras);
    const {
      extras: _ignoredExtras,
      pagamentos: _ignoredPgs,
      ...rest
    } = row as typeof row & {
      extras?: unknown;
      pagamentos?: unknown;
    };
    void _ignoredExtras;
    void _ignoredPgs;
    return {
      ...rest,
      pagamentos: rowPagamentos,
      gorjeta_centavos: Math.round(Number(row.gorjeta ?? 0) * 100),
      cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
    };
  });

  const localDateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const agInicioMap = new Map<string, string>(
    ags.map((a) => [a.id, localDateFmt.format(new Date(a.inicio))])
  );

  // Enriquece extras com autor (respeitando RLS de perfis) e indicador "lançado depois"
  const authorIds = Array.from(
    new Set(extras.map((ex) => ex.registrado_por_perfil_id).filter(Boolean))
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

  const extrasPorAg = new Map<string, AgendamentoExtra[]>();
  for (const ex of extras) {
    const author = authorMap.get(ex.registrado_por_perfil_id);
    const agDay = agInicioMap.get(ex.agendamento_id);
    const regDay = localDateFmt.format(new Date(ex.registrado_em));
    const enriched: AgendamentoExtra = {
      ...ex,
      registrado_por_nome:
        author?.nome ??
        (ex.registrado_por_perfil_id === ctx.userId
          ? ctx.perfil.nome
          : "Gestor / outro"),
      registrado_por_papel: author?.papel ?? null,
      lancado_depois: Boolean(agDay && regDay > agDay),
    };
    extrasPorAg.set(ex.agendamento_id, [
      ...(extrasPorAg.get(ex.agendamento_id) ?? []),
      enriched,
    ]);
  }

  const historicoFechamentos = (histData ?? []) as FechamentoRow[];
  const fechamentoExatoMap = new Map<string, FechamentoRow>();
  for (const fc of historicoFechamentos) {
    if (fc.periodo_inicio === inicio && fc.periodo_fim === fim) {
      fechamentoExatoMap.set(fc.barbeiro_id, fc);
    }
  }

  const fechamentosOverlap = (overlapData ?? []) as FechamentoRow[];

  function getStatusItem(barbeiroId: string, inicioIso: string): "pago" | "fechado" | "aberto" {
    const localDay = localDateFmt.format(new Date(inicioIso));
    let matched: "pago" | "fechado" | "aberto" = "aberto";
    for (const fc of fechamentosOverlap) {
      if (fc.barbeiro_id !== barbeiroId) continue;
      if (localDay >= fc.periodo_inicio && localDay <= fc.periodo_fim) {
        if (fc.status === "pago") return "pago";
        matched = "fechado";
      }
    }
    return matched;
  }

  const resumoPorBarbeiro = barbeiros
    .filter((b) => {
      const hasAgs = ags.some((a) => a.barbeiro_id === b.id);
      const hasFech = fechamentoExatoMap.has(b.id) || fechamentosOverlap.some((fc) => fc.barbeiro_id === b.id);
      return b.ativo || hasAgs || hasFech;
    })
    .map((b) => {
      const itens = ags
        .filter((a) => a.barbeiro_id === b.id)
        .map((a) => ({
          id: a.id,
          inicio: a.inicio,
          cliente_nome: a.cliente_nome,
          servico_nome: a.servico_nome_snapshot,
          preco_servico_centavos: a.preco_servico_centavos,
          valor_extras_centavos: a.valor_extras_centavos,
          valor_total_centavos: a.valor_total_centavos,
          gorjeta_centavos: a.gorjeta_centavos,
          comissao_servico_pct: a.comissao_servico_pct_snapshot,
          comissao_servico_centavos: a.comissao_servico_centavos,
          comissao_extras_centavos: a.comissao_extras_centavos,
          comissao_total_centavos: a.comissao_total_centavos,
          forma_pagamento: a.forma_pagamento,
          origem_cliente: a.origem_cliente,
          status_pagamento: getStatusItem(b.id, a.inicio),
          extras: extrasPorAg.get(a.id) ?? [],
        }));

      const gorjetas_centavos = itens.reduce(
        (s, i) => s + (i.gorjeta_centavos ?? 0),
        0
      );

      const total_servicos_centavos = itens.reduce((s, i) => {
        const servBruto = i.preco_servico_centavos ?? 0;
        const extBruto = i.valor_extras_centavos ?? 0;
        const tabela = servBruto + extBruto;
        const pago = i.valor_total_centavos ?? 0;
        const agMotivo = ags.find((a) => a.id === i.id)?.motivo_ajuste;
        if (agMotivo === "visita_clube" && pago < tabela) {
          const pagoExt = Math.min(pago, extBruto);
          return s + Math.max(0, pago - pagoExt);
        }
        if (tabela > 0 && pago < tabela) {
          const pagoExt = Math.round((extBruto * pago) / tabela);
          return s + Math.max(0, pago - pagoExt);
        }
        return s + Math.max(0, pago - extBruto);
      }, 0);
      const total_extras_centavos = itens.reduce((s, i) => {
        const servBruto = i.preco_servico_centavos ?? 0;
        const extBruto = i.valor_extras_centavos ?? 0;
        const tabela = servBruto + extBruto;
        const pago = i.valor_total_centavos ?? 0;
        const agMotivo = ags.find((a) => a.id === i.id)?.motivo_ajuste;
        if (agMotivo === "visita_clube" && pago < tabela) {
          return s + Math.min(pago, extBruto);
        }
        if (tabela > 0 && pago < tabela) {
          return s + Math.round((extBruto * pago) / tabela);
        }
        return s + extBruto;
      }, 0);
      // #7: Total recebido soma o valor efetivamente pago nas comandas (bate 100% com o Caixa diário)
      const faturamento_total_centavos = itens.reduce(
        (s, i) => s + (i.valor_total_centavos ?? 0),
        0
      );
      const comissao_servicos_centavos = itens.reduce(
        (s, i) => s + i.comissao_servico_centavos,
        0
      );
      const comissao_extras_centavos = itens.reduce(
        (s, i) => s + i.comissao_extras_centavos,
        0
      );
      const clube_comissao_centavos = clubeComissaoFechadaPorBarb.get(b.id) ?? 0;
      const clube_previa_aberto_centavos = clubePreviaPorBarb.get(b.id) ?? 0;
      const comissao_subtotal_centavos =
        comissao_servicos_centavos +
        comissao_extras_centavos +
        clube_comissao_centavos;

      const minCalc = calcularMinimoGarantidoMensal({
        moduloAtivo: minimoModuloAtivo && isMesCheio,
        barbeiroMinimoAtivo: Boolean(b.minimo_garantido_ativo),
        minimoValorCentavos: Math.round(
          Number(b.minimo_garantido_valor ?? 0) * 100
        ),
        base: minimoBase,
        comissaoServicosCentavos: comissao_servicos_centavos,
        comissaoProdutosCentavos: comissao_extras_centavos,
        comissaoClubeCentavos: clube_comissao_centavos,
      });

      const comissao_total_centavos = minCalc.totalFinalCentavos;

      const comissao_paga_centavos = itens
        .filter((i) => i.status_pagamento === "pago")
        .reduce((s, i) => s + i.comissao_total_centavos, 0);
      const comissao_fechada_centavos = itens
        .filter((i) => i.status_pagamento === "fechado")
        .reduce((s, i) => s + i.comissao_total_centavos, 0);
      const comissao_aberta_centavos = itens
        .filter((i) => i.status_pagamento === "aberto")
        .reduce((s, i) => s + i.comissao_total_centavos, 0);

      const fechamentoExato = fechamentoExatoMap.get(b.id) ?? null;
      const temSobreposicao = fechamentosOverlap.some(
        (fc) =>
          fc.barbeiro_id === b.id &&
          !(fc.periodo_inicio === inicio && fc.periodo_fim === fim)
      );

      // Status agregado inteligente (funciona em semana, mês ou período personalizado!)
      let status_periodo: "pago" | "parcial" | "fechado" | "aberto" = "aberto";
      if (fechamentoExato) {
        status_periodo = fechamentoExato.status === "pago" ? "pago" : "fechado";
      } else if (itens.length > 0) {
        if (comissao_aberta_centavos === 0 && comissao_fechada_centavos === 0 && comissao_paga_centavos > 0) {
          status_periodo = "pago";
        } else if (comissao_paga_centavos > 0) {
          status_periodo = "parcial";
        } else if (comissao_aberta_centavos === 0 && comissao_fechada_centavos > 0) {
          status_periodo = "fechado";
        }
      }

      return {
        barbeiro: {
          id: b.id,
          nome: b.nome,
          apelido: b.apelido,
          cor_agenda: b.cor_agenda,
          comissao_servico_pct: Number(b.comissao_servico_pct),
          comissao_extra_pct:
            b.comissao_extra_pct === null ? null : Number(b.comissao_extra_pct),
          ativo: b.ativo,
        },
        qtd_atendimentos: itens.length,
        total_servicos_centavos,
        total_extras_centavos,
        faturamento_total_centavos,
        comissao_servicos_centavos,
        comissao_extras_centavos,
        clube_comissao_centavos,
        clube_previa_aberto_centavos,
        comissao_subtotal_centavos,
        minimo_garantido: {
          modulo_ativo: minimoModuloAtivo,
          barbeiro_ativo: Boolean(b.minimo_garantido_ativo),
          mes_cheio: isMesCheio,
          base: minimoBase,
          minimo_valor_centavos: Math.round(
            Number(b.minimo_garantido_valor ?? 0) * 100
          ),
          aplicado: minCalc.aplicado,
          complemento_centavos: minCalc.complementoCentavos,
        },
        comissao_total_centavos,
        gorjetas_centavos,
        comissao_paga_centavos,
        comissao_fechada_centavos,
        comissao_aberta_centavos,
        status_periodo,
        tem_sobreposicao: temSobreposicao,
        fechamento: fechamentoExato,
        itens,
      };
    });

  // #2 e #7: Inclui mensalidades do Clube pagas no período no Total recebido e Conferência de caixa
  const clubeRecebidoPeriodoCentavos =
    clubeAtivo && assinsClubeData
      ? assinsClubeData
          .filter((a) => a.data_pagamento >= inicio && a.data_pagamento <= fim)
          .reduce((s, a) => s + Math.round(Number(a.valor_pago ?? 0) * 100), 0)
      : 0;

  // B14 Regra 5.6: Vales vendidos entram uma vez no faturamento/caixa da loja; usos em comandas são abatidos (comissão do barbeiro continua integral!)
  const valesVendidosPeriodoCentavos =
    isDono && !valesVendErr
      ? (valesVendidosData ?? []).reduce(
          (s, v) => s + Math.round(Number(v.valor_inicial ?? 0) * 100),
          0
        )
      : 0;
  let valesAbatidosPeriodoCentavos = 0;
  const valeUsadoPorComandaCom = new Map<string, number>();
  if (isDono && !movValesErr) {
    const agIdSet = new Set(ags.map((a) => a.id));
    for (const mv of movValesData ?? []) {
      const cid = mv.comanda_id as string | null;
      if (!cid || !agIdSet.has(cid)) continue;
      const delta = Math.round(Number(mv.valor ?? 0) * 100) * (mv.tipo === "uso" ? 1 : -1);
      valesAbatidosPeriodoCentavos += delta;
      valeUsadoPorComandaCom.set(cid, Math.max(0, (valeUsadoPorComandaCom.get(cid) ?? 0) + delta));
    }
    valesAbatidosPeriodoCentavos = Math.max(0, valesAbatidosPeriodoCentavos);
  }

  const totaisLoja = isDono
    ? {
        qtd_atendimentos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.qtd_atendimentos,
          0
        ),
        total_servicos_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.total_servicos_centavos,
          0
        ),
        total_extras_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.total_extras_centavos,
          0
        ),
        clube_receita_centavos: clubeRecebidoPeriodoCentavos,
        vales_vendidos_centavos: valesVendidosPeriodoCentavos,
        vales_abatidos_centavos: valesAbatidosPeriodoCentavos,
        faturamento_total_centavos:
          Math.max(
            0,
            resumoPorBarbeiro.reduce(
              (s, r) => s + r.faturamento_total_centavos,
              0
            ) - valesAbatidosPeriodoCentavos
          ) +
          clubeRecebidoPeriodoCentavos +
          valesVendidosPeriodoCentavos,
        comissao_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.comissao_total_centavos,
          0
        ),
        clube_comissao_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + (r.clube_comissao_centavos ?? 0),
          0
        ),
        minimo_complemento_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + (r.minimo_garantido?.complemento_centavos ?? 0),
          0
        ),
        comissao_paga_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.comissao_paga_centavos,
          0
        ),
        comissao_restante_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.comissao_fechada_centavos + r.comissao_aberta_centavos,
          0
        ),
        gorjetas_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + (r.gorjetas_centavos ?? 0),
          0
        ),
      }
    : null;

  const barbMap = new Map(barbeiros.map((b) => [b.id, b.apelido || b.nome]));

  // Conferência de caixa por forma de pagamento (split-aware via pagamentos_comanda + gorjetas separadas)
  const caixaTotalCentavos = totaisLoja?.faturamento_total_centavos ?? 0;
  const gorjetasTotalLoja = resumoPorBarbeiro.reduce(
    (s, r) => s + (r.gorjetas_centavos ?? 0),
    0
  );
  const caixaPorFormaMap = new Map<FormaPagamento, { qtd: number; valor: number }>();
  for (const fp of FORMAS_PAGAMENTO) {
    caixaPorFormaMap.set(fp.value, { qtd: 0, valor: 0 });
  }
  for (const a of ags) {
    const valeAbatido = valeUsadoPorComandaCom.get(a.id) ?? 0;
    const pgs = a.pagamentos ?? [];
    if (pgs.length > 0 && (a.valor_total_centavos ?? 0) > 0) {
      for (const pg of pgs) {
        if (pg.forma === "vale_presente" && valeAbatido > 0) continue;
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
        const cur = caixaPorFormaMap.get(legacyKey) ?? { qtd: 0, valor: 0 };
        cur.qtd += 1;
        cur.valor += Math.round(Number(pg.valor ?? 0) * 100);
        caixaPorFormaMap.set(legacyKey, cur);
      }
    } else if ((a.valor_total_centavos ?? 0) > 0) {
      const key = (a.forma_pagamento as FormaPagamento | null) ?? "outro";
      if (key === "vale_presente" && valeAbatido > 0) continue;
      const cur = caixaPorFormaMap.get(key) ?? { qtd: 0, valor: 0 };
      cur.qtd += 1;
      cur.valor += a.valor_total_centavos ?? 0;
      caixaPorFormaMap.set(key, cur);
    }
  }
  if (isDono && !valesVendErr && valesVendidosData) {
    for (const v of valesVendidosData) {
      const valCent = Math.round(Number(v.valor_inicial ?? 0) * 100);
      if (valCent <= 0) continue;
      const f = v.forma_pagamento as string | null;
      const legacyKey: FormaPagamento =
        f === "credito"
          ? "cartao_credito"
          : f === "debito"
            ? "cartao_debito"
            : f === "pix" || f === "dinheiro"
              ? (f as FormaPagamento)
              : "outro";
      const cur = caixaPorFormaMap.get(legacyKey) ?? { qtd: 0, valor: 0 };
      cur.qtd += 1;
      cur.valor += valCent;
      caixaPorFormaMap.set(legacyKey, cur);
    }
  }
  if (clubeAtivo && assinsClubeData) {
    for (const a of assinsClubeData) {
      if (a.data_pagamento < inicio || a.data_pagamento > fim) continue;
      const valCent = Math.round(Number(a.valor_pago ?? 0) * 100);
      if (valCent <= 0) continue;
      const f = (a as { forma_pagamento?: string }).forma_pagamento;
      const legacyKey: FormaPagamento =
        f === "credito"
          ? "cartao_credito"
          : f === "debito"
            ? "cartao_debito"
            : f === "pix" || f === "dinheiro" || f === "vale_presente"
              ? (f as FormaPagamento)
              : "outro";
      const cur = caixaPorFormaMap.get(legacyKey) ?? { qtd: 0, valor: 0 };
      cur.qtd += 1;
      cur.valor += valCent;
      caixaPorFormaMap.set(legacyKey, cur);
    }
  }
  const resumoCaixa = isDono
    ? {
        total_centavos: caixaTotalCentavos,
        gorjetas_total_centavos: gorjetasTotalLoja,
        dinheiro_centavos: caixaPorFormaMap.get("dinheiro")?.valor ?? 0,
        por_forma: FORMAS_PAGAMENTO.map((fp) => {
          const st = caixaPorFormaMap.get(fp.value) ?? { qtd: 0, valor: 0 };
          return {
            forma: fp.value,
            label: fp.label,
            qtd: st.qtd,
            valor_centavos: st.valor,
            pct:
              caixaTotalCentavos > 0
                ? Math.round((st.valor / caixaTotalCentavos) * 100)
                : 0,
          };
        }),
      }
    : null;

  return NextResponse.json({
    isDono,
    incluirHistorico,
    inicio,
    fim,
    fusoHorario: fuso,
    resumoPorBarbeiro,
    totaisLoja,
    resumoCaixa,
    historicoFechamentos: historicoFechamentos.map((fc) => ({
      ...fc,
      barbeiro_nome: barbMap.get(fc.barbeiro_id) ?? "Barbeiro",
    })),
  });
}
