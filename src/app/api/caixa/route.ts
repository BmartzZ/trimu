import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTodayDateStr, getUtcRangeForLocalDate } from "@/lib/slots";
import {
  calcularConferenciaCaixa,
  emptyMapaValoresCaixa,
  FORMAS_PAGAMENTO_COMANDA,
  toFormaPagamentoComanda,
  type FormaPagamentoComanda,
  type MapaValoresCaixa,
} from "@/lib/items-and-cash";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const valoresSchema = z.object({
  pix: z.number().int().min(0).default(0),
  credito: z.number().int().min(0).default(0),
  debito: z.number().int().min(0).default(0),
  dinheiro: z.number().int().min(0).default(0),
  vale_presente: z.number().int().min(0).default(0),
  outro: z.number().int().min(0).default(0),
});

const fecharCaixaSchema = z.object({
  data: z.string().regex(DATE_RE, "Data inválida."),
  valores_conferidos: valoresSchema,
  gorjetas_conferidas_centavos: z.number().int().min(0).optional(),
  observacoes: z.string().trim().max(500).optional().nullable(),
});

async function computeDiaCaixa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  barbeariaId: string,
  dataStr: string,
  fuso: string,
  incluirHistorico = false
) {
  const { startIso, endIso } = getUtcRangeForLocalDate(dataStr, fuso);

  let agsQ = supabase
    .from("agendamentos")
    .select(
      "id, barbeiro_id, inicio, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, valor_tabela, desconto, gorjeta, gorjeta_forma, forma_pagamento, motivo_ajuste, obs_comanda, status, importado_historico, cliente:clientes(nome), extras:agendamento_extras(id, descricao, tipo_item, quantidade, valor_centavos, comissao_centavos)"
    )
    .eq("barbearia_id", barbeariaId)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso)
    .order("inicio", { ascending: true });
  if (!incluirHistorico) {
    agsQ = agsQ.eq("importado_historico", false);
  }

  const [
    { data: agsData, error: agsErr },
    { data: barbData },
    { data: fechData },
    { data: cfgClube },
    { data: clubeData },
    { data: valesVendidosData, error: valesVendErr },
  ] = await Promise.all([
    agsQ,
    supabase
      .from("barbeiros")
      .select("id, nome, apelido")
      .eq("barbearia_id", barbeariaId),
    supabase
      .from("fechamentos_caixa")
      .select("*")
      .eq("barbearia_id", barbeariaId)
      .eq("data", dataStr)
      .maybeSingle(),
    supabase
      .from("configuracoes_barbearia")
      .select("clube_ativo")
      .eq("barbearia_id", barbeariaId)
      .maybeSingle(),
    supabase
      .from("assinaturas_clube")
      .select(
        "id, data_pagamento, valor_pago, forma_pagamento, status, created_at, barbeiro_vendedor_id, cliente:clientes(nome), plano:planos_clube(nome)"
      )
      .eq("barbearia_id", barbeariaId)
      .eq("data_pagamento", dataStr)
      .neq("status", "cancelada")
      .order("created_at", { ascending: true }),
    supabase
      .from("vales_presente")
      .select("id, codigo, destinatario_nome, valor_inicial, forma_pagamento, created_at, status")
      .eq("barbearia_id", barbeariaId)
      .eq("data_venda", dataStr)
      .neq("status", "cancelado")
      .order("created_at", { ascending: true }),
  ]);

  if (agsErr) {
    throw new Error(agsErr.message);
  }

  const ags = agsData ?? [];
  const agIds = ags.map((a) => a.id);

  let pagamentosRows: { comanda_id: string; forma: string; valor: number }[] = [];
  const valeUsadoPorComanda = new Map<string, number>();
  if (agIds.length > 0) {
    const [{ data: pgData, error: pgErr }, { data: movValeData, error: movValeErr }] =
      await Promise.all([
        supabase
          .from("pagamentos_comanda")
          .select("comanda_id, forma, valor")
          .eq("barbearia_id", barbeariaId)
          .in("comanda_id", agIds),
        supabase
          .from("movimentacoes_vale_presente")
          .select("comanda_id, tipo, valor")
          .eq("barbearia_id", barbeariaId)
          .in("comanda_id", agIds)
          .in("tipo", ["uso", "estorno"]),
      ]);
    if (!pgErr && pgData) {
      pagamentosRows = pgData.map((p) => ({
        comanda_id: p.comanda_id as string,
        forma: p.forma as string,
        valor: Number(p.valor),
      }));
    }
    if (!movValeErr && movValeData) {
      for (const mv of movValeData) {
        const cid = mv.comanda_id as string | null;
        if (!cid) continue;
        const delta = Math.round(Number(mv.valor ?? 0) * 100) * (mv.tipo === "uso" ? 1 : -1);
        valeUsadoPorComanda.set(cid, Math.max(0, (valeUsadoPorComanda.get(cid) ?? 0) + delta));
      }
    }
  }

  const pagPorComanda = new Map<
    string,
    { forma: FormaPagamentoComanda; valor_centavos: number }[]
  >();
  for (const p of pagamentosRows) {
    const f = toFormaPagamentoComanda(p.forma);
    const valCent = Math.round(p.valor * 100);
    pagPorComanda.set(p.comanda_id, [
      ...(pagPorComanda.get(p.comanda_id) ?? []),
      { forma: f, valor_centavos: valCent },
    ]);
  }

  const esperadoPorForma: MapaValoresCaixa = emptyMapaValoresCaixa();
  const qtdPorForma: MapaValoresCaixa = emptyMapaValoresCaixa();

  let servicosCentavos = 0;
  let produtosCentavos = 0;
  let bebidasCentavos = 0;
  let clubeCentavos = 0;
    let gorjetasCentavos = 0;
  let totalRecebidoCentavos = 0;
  let totalDescontosCentavos = 0;
  let valesVendidosCentavos = 0;
  let valesAbatidosCentavos = 0;
  let comandasZeradasQtd = 0;
  let comandasDescontoQtd = 0;

  const barbMap = new Map(
    (barbData ?? []).map((b) => [b.id as string, (b.apelido || b.nome) as string])
  );

  const comandas = ags.map((a) => {
    const cli = Array.isArray(a.cliente) ? a.cliente[0] : a.cliente;
    const extrasList = (
      (a as {
        extras?: {
          id: string;
          descricao: string;
          tipo_item?: string;
          quantidade?: number;
          valor_centavos: number;
          comissao_centavos: number;
        }[];
      }).extras ?? []
    );

    const valServBruto = a.preco_servico_centavos ?? 0;
    const valProdBruto = extrasList
      .filter((e) => (e.tipo_item ?? "produto") !== "bebida")
      .reduce((s, e) => s + (e.valor_centavos ?? 0), 0);
    const valBebBruto = extrasList
      .filter((e) => e.tipo_item === "bebida")
      .reduce((s, e) => s + (e.valor_centavos ?? 0), 0);

    const pagoCent = a.valor_total_centavos ?? 0;
    const tabelaCent = valServBruto + valProdBruto + valBebBruto;
    const descCent = Math.max(
      Math.round(Number(a.desconto ?? 0) * 100),
      Math.max(0, tabelaCent - pagoCent)
    );
    const gorjCent = Math.round(Number(a.gorjeta ?? 0) * 100);

    // #3/#8: Alocação correta por comanda (visita_clube quita produtos/bebidas primeiro; serviço = R$ 0,00)
    const extrasBruto = valProdBruto + valBebBruto;
    if (a.motivo_ajuste === "visita_clube" && pagoCent < tabelaCent) {
      const pagoExtras = Math.min(pagoCent, extrasBruto);
      const pagoServ = Math.max(0, pagoCent - pagoExtras);
      if (extrasBruto > 0 && pagoExtras < extrasBruto) {
        const b = Math.round((valBebBruto * pagoExtras) / extrasBruto);
        const p = Math.max(0, pagoExtras - b);
        produtosCentavos += p;
        bebidasCentavos += b;
      } else {
        produtosCentavos += valProdBruto;
        bebidasCentavos += valBebBruto;
      }
      servicosCentavos += pagoServ;
    } else if (tabelaCent > 0 && pagoCent < tabelaCent) {
      const fator = pagoCent / tabelaCent;
      const p = Math.round(valProdBruto * fator);
      const b = Math.round(valBebBruto * fator);
      const sv = Math.max(0, pagoCent - p - b);
      servicosCentavos += sv;
      produtosCentavos += p;
      bebidasCentavos += b;
    } else {
      servicosCentavos += Math.max(0, pagoCent - valProdBruto - valBebBruto);
      produtosCentavos += valProdBruto;
      bebidasCentavos += valBebBruto;
    }

    gorjetasCentavos += gorjCent;
    // B14 Regra 5.6: valor abatido de vale-presente já entrou no caixa na data_venda — NÃO soma de novo!
    const valeAbatidoComanda = Math.min(pagoCent, valeUsadoPorComanda.get(a.id as string) ?? 0);
    const pagoNovoComanda = Math.max(0, pagoCent - valeAbatidoComanda);
    valesAbatidosCentavos += valeAbatidoComanda;
    totalRecebidoCentavos += pagoNovoComanda;
    totalDescontosCentavos += descCent;

    if (pagoCent === 0) comandasZeradasQtd += 1;
    else if (descCent > 0 || a.motivo_ajuste) comandasDescontoQtd += 1;

    const pgsComanda = pagPorComanda.get(a.id) ?? [];
    const effectivePgs =
      pgsComanda.length > 0
        ? pgsComanda
        : pagoCent > 0
          ? [
              {
                forma: toFormaPagamentoComanda(a.forma_pagamento),
                valor_centavos: pagoCent,
              },
            ]
          : [];

    for (const pg of effectivePgs) {
      // Não duplica valor pago via vale_presente já contabilizado na venda do vale
      if (pg.forma === "vale_presente" && valeAbatidoComanda > 0) continue;
      esperadoPorForma[pg.forma] += pg.valor_centavos;
      qtdPorForma[pg.forma] += 1;
    }

    return {
      id: a.id as string,
      inicio: a.inicio as string,
      barbeiro_nome: barbMap.get(a.barbeiro_id as string) ?? "—",
      cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
      servico_nome: a.servico_nome_snapshot as string,
      valor_tabela_centavos: tabelaCent,
      desconto_centavos: descCent,
      valor_pago_centavos: pagoCent,
      vale_abatido_centavos: valeAbatidoComanda,
      importado_historico: Boolean((a as { importado_historico?: boolean }).importado_historico),
      gorjeta_centavos: gorjCent,
      gorjeta_forma: (a.gorjeta_forma as string | null) ?? null,
      motivo_ajuste: (a.motivo_ajuste as string | null) ?? null,
      obs_comanda: (a.obs_comanda as string | null) ?? null,
      pagamentos: effectivePgs,
      extras: extrasList,
    };
  });

  // #2: Soma mensalidades do Clube pagas nesta data ao Caixa diário!
  const clubeAtivo = Boolean(cfgClube?.clube_ativo ?? false);
  const pagamentosClube = (clubeAtivo ? (clubeData ?? []) : []).map((a) => {
    const cli = Array.isArray(a.cliente) ? a.cliente[0] : a.cliente;
    const pl = Array.isArray(a.plano) ? a.plano[0] : a.plano;
    const valCent = Math.round(Number(a.valor_pago ?? 0) * 100);
    const forma = toFormaPagamentoComanda(a.forma_pagamento);
    if (valCent > 0) {
      clubeCentavos += valCent;
      totalRecebidoCentavos += valCent;
      esperadoPorForma[forma] += valCent;
      qtdPorForma[forma] += 1;
    }
    return {
      id: a.id as string,
      cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
      plano_nome: (pl as { nome?: string } | null)?.nome ?? "Plano Clube",
      vendedor_nome: a.barbeiro_vendedor_id
        ? (barbMap.get(a.barbeiro_vendedor_id as string) ?? "—")
        : "Barbearia / Dono",
      valor_pago_centavos: valCent,
      forma,
      created_at: a.created_at as string,
    };
  });

  // B14 Regra 5.6: Venda do vale-presente pago entra UMA VEZ no caixa na data_venda
  const valesVendidos = (!valesVendErr && valesVendidosData ? valesVendidosData : []).map((v) => {
    const valCent = Math.round(Number(v.valor_inicial ?? 0) * 100);
    const forma = toFormaPagamentoComanda(v.forma_pagamento);
    if (valCent > 0) {
      valesVendidosCentavos += valCent;
      totalRecebidoCentavos += valCent;
      esperadoPorForma[forma] += valCent;
      qtdPorForma[forma] += 1;
    }
    return {
      id: v.id as string,
      codigo: v.codigo as string,
      destinatario_nome: v.destinatario_nome as string,
      valor_inicial_centavos: valCent,
      forma,
      created_at: v.created_at as string,
    };
  });

  const porForma = FORMAS_PAGAMENTO_COMANDA.map((f) => ({
    forma: f.value,
    label: f.label,
    qtd: qtdPorForma[f.value],
    esperado_centavos: esperadoPorForma[f.value],
  }));

  let conferidoPorNome: string | null = null;
  if (fechData?.conferido_por_perfil_id) {
    const { data: perf } = await supabase
      .from("perfis")
      .select("nome")
      .eq("id", fechData.conferido_por_perfil_id)
      .maybeSingle();
    conferidoPorNome = perf?.nome ?? null;
  }

  return {
    data: dataStr,
    resumo: {
      total_comandas: comandas.length,
      total_recebido_centavos: totalRecebidoCentavos,
      servicos_centavos: servicosCentavos,
      produtos_centavos: produtosCentavos,
      bebidas_centavos: bebidasCentavos,
      clube_centavos: clubeCentavos,
      clube_qtd: pagamentosClube.length,
      vales_vendidos_centavos: valesVendidosCentavos,
      vales_vendidos_qtd: valesVendidos.length,
      vales_abatidos_centavos: valesAbatidosCentavos,
      gorjetas_centavos: gorjetasCentavos,
      total_descontos_centavos: totalDescontosCentavos,
      comandas_zeradas_qtd: comandasZeradasQtd,
      comandas_desconto_qtd: comandasDescontoQtd,
    },
    esperadoPorForma,
    porForma,
    comandas,
    pagamentosClube,
    valesVendidos,
    conferencia: fechData
      ? {
          id: fechData.id as string,
          data: fechData.data as string,
          valores_esperados: fechData.valores_esperados as Record<string, number>,
          valores_conferidos: fechData.valores_conferidos as Record<string, number>,
          diferenca_total: Number(fechData.diferenca_total),
          observacoes: (fechData.observacoes as string | null) ?? null,
          conferido_em: fechData.conferido_em as string,
          conferido_por_nome: conferidoPorNome,
        }
      : null,
  };
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const fuso = ctx.barbearia.fuso_horario;
  const { searchParams } = new URL(request.url);
  const dataParam = searchParams.get("data");
  const incluirHistorico = searchParams.get("incluirHistorico") === "1";
  const dataStr =
    dataParam && DATE_RE.test(dataParam) ? dataParam : getTodayDateStr(fuso);

  try {
    const supabase = await createClient();
    const payload = await computeDiaCaixa(
      supabase,
      ctx.barbearia.id,
      dataStr,
      fuso,
      incluirHistorico
    );
    return NextResponse.json({ ...payload, fusoHorario: fuso, incluirHistorico });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao carregar caixa.";
    if (msg.includes("fechamentos_caixa") || msg.includes("gorjeta_forma")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0017_prompt6_produtos_estoque_caixa.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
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

  const parsed = fecharCaixaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const fuso = ctx.barbearia.fuso_horario;

  try {
    const dia = await computeDiaCaixa(supabase, ctx.barbearia.id, parsed.data.data, fuso);
    const calc = calcularConferenciaCaixa({
      esperado: dia.esperadoPorForma,
      conferido: parsed.data.valores_conferidos,
      gorjetasEsperadasCentavos: dia.resumo.gorjetas_centavos,
      gorjetasConferidasCentavos:
        parsed.data.gorjetas_conferidas_centavos ?? dia.resumo.gorjetas_centavos,
    });

    const valoresEsperadosJson: Record<string, number> = {
      ...dia.esperadoPorForma,
      gorjetas: dia.resumo.gorjetas_centavos,
      total: calc.totalEsperadoCentavos,
    };
    const valoresConferidosJson: Record<string, number> = {
      ...parsed.data.valores_conferidos,
      gorjetas:
        parsed.data.gorjetas_conferidas_centavos ?? dia.resumo.gorjetas_centavos,
      total: calc.totalConferidoCentavos,
    };

    const { data: before } = await supabase
      .from("fechamentos_caixa")
      .select("valores_conferidos, diferenca_total, observacoes")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("data", parsed.data.data)
      .maybeSingle();

    const difReais = Number((calc.diferencaTotalCentavos / 100).toFixed(2));
    const { data: saved, error } = await supabase
      .from("fechamentos_caixa")
      .upsert(
        {
          barbearia_id: ctx.barbearia.id,
          data: parsed.data.data,
          valores_esperados: valoresEsperadosJson,
          valores_conferidos: valoresConferidosJson,
          diferenca_total: difReais,
          observacoes: parsed.data.observacoes?.trim() || null,
          conferido_por_perfil_id: ctx.userId,
          conferido_em: new Date().toISOString(),
        },
        { onConflict: "barbearia_id,data" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await supabase.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      entidade: "fechamentos_caixa",
      entidade_id: saved.id,
      acao: before ? "caixa_reconferido" : "caixa_conferido",
      antes: before ?? null,
      depois: {
        data: parsed.data.data,
        valores_esperados: valoresEsperadosJson,
        valores_conferidos: valoresConferidosJson,
        diferenca_total: difReais,
      },
      motivo: parsed.data.observacoes?.trim() || "Conferência diária de caixa",
    });

    return NextResponse.json({ ok: true, conferencia: saved, calc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao salvar conferência." },
      { status: 500 }
    );
  }
}
