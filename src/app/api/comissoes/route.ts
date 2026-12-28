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
      "id, barbeiro_id, inicio, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_servico_pct_snapshot, comissao_extra_pct_snapshot, comissao_servico_centavos, comissao_extras_centavos, comissao_total_centavos, forma_pagamento, origem_cliente, concluido_em, cliente:clientes(nome), extras:agendamento_extras(*)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso)
    .order("inicio", { ascending: true });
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

  // Um único Promise.all traz barbeiros, agendamentos (+ extras via join), histórico e sobreposições
  const [
    { data: barbeirosData },
    { data: agsData },
    { data: histData },
    { data: overlapData },
  ] = await Promise.all([barbQuery, agsQuery, histQuery, overlapQuery]);

  const barbeiros = (barbeirosData ?? []) as Barbeiro[];
  const extras: AgendamentoExtra[] = [];
  const ags = (agsData ?? []).map((row) => {
    const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
    const rowExtras = ((row as { extras?: AgendamentoExtra[] }).extras ?? [])
      .slice()
      .sort((a, b) => a.registrado_em.localeCompare(b.registrado_em));
    extras.push(...rowExtras);
    const { extras: _ignoredExtras, ...rest } = row as typeof row & {
      extras?: unknown;
    };
    void _ignoredExtras;
    return {
      ...rest,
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
          comissao_servico_pct: a.comissao_servico_pct_snapshot,
          comissao_servico_centavos: a.comissao_servico_centavos,
          comissao_extras_centavos: a.comissao_extras_centavos,
          comissao_total_centavos: a.comissao_total_centavos,
          forma_pagamento: a.forma_pagamento,
          origem_cliente: a.origem_cliente,
          status_pagamento: getStatusItem(b.id, a.inicio),
          extras: extrasPorAg.get(a.id) ?? [],
        }));

      const total_servicos_centavos = itens.reduce(
        (s, i) => s + i.preco_servico_centavos,
        0
      );
      const total_extras_centavos = itens.reduce(
        (s, i) => s + i.valor_extras_centavos,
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
      const comissao_total_centavos =
        comissao_servicos_centavos + comissao_extras_centavos;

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
        faturamento_total_centavos:
          total_servicos_centavos + total_extras_centavos,
        comissao_servicos_centavos,
        comissao_extras_centavos,
        comissao_total_centavos,
        comissao_paga_centavos,
        comissao_fechada_centavos,
        comissao_aberta_centavos,
        status_periodo,
        tem_sobreposicao: temSobreposicao,
        fechamento: fechamentoExato,
        itens,
      };
    });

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
        faturamento_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.faturamento_total_centavos,
          0
        ),
        comissao_total_centavos: resumoPorBarbeiro.reduce(
          (s, r) => s + r.comissao_total_centavos,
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
      }
    : null;

  const barbMap = new Map(barbeiros.map((b) => [b.id, b.apelido || b.nome]));

  // Conferência de caixa por forma de pagamento (somente dono)
  const caixaTotalCentavos = totaisLoja?.faturamento_total_centavos ?? 0;
  const resumoCaixa = isDono
    ? {
        total_centavos: caixaTotalCentavos,
        dinheiro_centavos: ags
          .filter((a) => a.forma_pagamento === "dinheiro")
          .reduce((s, a) => s + (a.valor_total_centavos ?? 0), 0),
        por_forma: FORMAS_PAGAMENTO.map((fp) => {
          const items = ags.filter(
            (a) => ((a.forma_pagamento as FormaPagamento | null) ?? "outro") === fp.value
          );
          const valor = items.reduce(
            (s, a) => s + (a.valor_total_centavos ?? 0),
            0
          );
          return {
            forma: fp.value,
            label: fp.label,
            qtd: items.length,
            valor_centavos: valor,
            pct:
              caixaTotalCentavos > 0
                ? Math.round((valor / caixaTotalCentavos) * 100)
                : 0,
          };
        }),
      }
    : null;

  return NextResponse.json({
    isDono,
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
