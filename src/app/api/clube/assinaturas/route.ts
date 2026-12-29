import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTodayDateStr } from "@/lib/slots";
import {
  buildMensagemRenovacaoClube,
  calcularComissaoClubeHalfUp,
  calcularDataVencimentoClube,
  calcularRateioClubeExato,
  diffDaysDateStr,
} from "@/lib/club-and-minimum";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const createAssinaturaSchema = z.object({
  cliente_id: z.string().uuid("Selecione um cliente."),
  plano_id: z.string().uuid("Selecione um plano."),
  data_pagamento: z.string().regex(DATE_RE, "Informe uma data de pagamento válida."),
  barbeiro_vendedor_id: z.string().uuid().nullable().optional(),
  valor_pago: z.coerce.number().min(0).optional(),
  forma_pagamento: z
    .enum(["pix", "credito", "debito", "dinheiro", "outro"])
    .default("pix"),
  observacoes: z.string().trim().max(300).nullable().optional(),
  confirmar_duplicidade: z.boolean().optional().default(false),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const todayStr = getTodayDateStr(ctx.barbearia.fuso_horario);

  const [
    { data: cfg },
    { data: assinsData, error },
    { data: visitasData },
    { data: barbeirosData },
    { data: planosData },
    { data: clientesData },
  ] = await Promise.all([
    supabase
      .from("configuracoes_barbearia")
      .select(
        "clube_ativo, clube_divisao_por_visitas, clube_dias_alerta_vencimento, clube_comissao_pct_padrao"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("assinaturas_clube")
      .select(
        "*, cliente:clientes(id, nome, telefone_whatsapp, sem_contato), plano:planos_clube(id, nome, valor_mensal, validade_dias)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .order("data_vencimento", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(400),
    supabase
      .from("visitas_clube")
      .select("id, assinatura_id, comanda_id, barbeiro_atendente_id, data_visita")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("barbeiros")
      .select("id, nome, apelido, cor_agenda, comissao_servico_pct, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true }),
    supabase
      .from("planos_clube")
      .select("id, nome, valor_mensal, validade_dias, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("nome", { ascending: true }),
    supabase
      .from("clientes")
      .select("id, nome, telefone_whatsapp, sem_contato")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("nome", { ascending: true })
      .limit(1000),
  ]);

  if (error) {
    const missingTable =
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      error.message.includes("does not exist");
    return NextResponse.json(
      {
        error: missingTable
          ? "Execute a migration 0018_prompt7_minimo_e_clube.sql no SQL Editor do Supabase."
          : error.code === "42501"
            ? "Sem permissão nas tabelas do Clube — execute a migration 0019_grants_tabelas_0017_0018.sql no Supabase."
            : error.message,
      },
      { status: 500 }
    );
  }

  const diasAlerta = Number(cfg?.clube_dias_alerta_vencimento ?? 5);
  const barbMap = new Map(
    (barbeirosData ?? []).map((b) => [b.id as string, (b.apelido || b.nome) as string])
  );

  const visitasPorAssinatura = new Map<
    string,
    { barbeiro_atendente_id: string; data_visita: string }[]
  >();
  for (const v of visitasData ?? []) {
    const arr = visitasPorAssinatura.get(v.assinatura_id) ?? [];
    arr.push({
      barbeiro_atendente_id: v.barbeiro_atendente_id,
      data_visita: v.data_visita,
    });
    visitasPorAssinatura.set(v.assinatura_id, arr);
  }

  const assinaturas = (assinsData ?? []).map((row) => {
    const cli = (Array.isArray(row.cliente) ? row.cliente[0] : row.cliente) as {
      id: string;
      nome: string;
      telefone_whatsapp: string;
      sem_contato?: boolean;
    } | null;
    const pl = (Array.isArray(row.plano) ? row.plano[0] : row.plano) as {
      id: string;
      nome: string;
      valor_mensal: number;
      validade_dias: number;
    } | null;

    const visitasList = visitasPorAssinatura.get(row.id) ?? [];
    const contagemMap = new Map<string, number>();
    for (const v of visitasList) {
      contagemMap.set(
        v.barbeiro_atendente_id,
        (contagemMap.get(v.barbeiro_atendente_id) ?? 0) + 1
      );
    }

    const visitasPorBarbeiro = Array.from(contagemMap.entries()).map(
      ([barbeiroId, visitas]) => ({
        barbeiroId,
        visitas,
      })
    );

    const diasParaVencer = diffDaysDateStr(todayStr, row.data_vencimento);
    const statusEfetivo =
      row.status === "ativa" && diasParaVencer < 0 ? "vencida" : row.status;

    const cicloEncerrado =
      statusEfetivo === "vencida" || statusEfetivo === "renovada";

    const rateio = row.divisao_por_visitas_snapshot
      ? calcularRateioClubeExato({
          comissaoTotalCentavos: row.comissao_total_centavos ?? 0,
          visitasPorBarbeiro,
          barbeiroVendedorId: row.barbeiro_vendedor_id ?? null,
        }).map((s) => ({
          ...s,
          barbeiro_nome: barbMap.get(s.barbeiroId) ?? "Barbeiro",
        }))
      : row.barbeiro_vendedor_id
        ? [
            {
              barbeiroId: row.barbeiro_vendedor_id as string,
              barbeiro_nome: barbMap.get(row.barbeiro_vendedor_id) ?? "Barbeiro",
              visitas: visitasList.length,
              comissaoCentavos: row.comissao_total_centavos ?? 0,
            },
          ]
        : [];

    const pertoDeVencer =
      statusEfetivo === "ativa" &&
      diasParaVencer >= 0 &&
      diasParaVencer <= diasAlerta;
    const vencidaRecente =
      statusEfetivo === "vencida" && diasParaVencer >= -30;

    return {
      ...row,
      valor_pago: Number(row.valor_pago),
      status_efetivo: statusEfetivo,
      dias_para_vencer: diasParaVencer,
      perto_de_vencer: pertoDeVencer,
      vencida_recente: vencidaRecente,
      ciclo_encerrado: cicloEncerrado,
      qtd_visitas: visitasList.length,
      cliente_nome: cli?.nome ?? "Cliente",
      cliente_telefone: cli?.telefone_whatsapp ?? "",
      cliente_sem_contato: Boolean(cli?.sem_contato),
      plano_nome: pl?.nome ?? "Plano",
      plano_validade_dias: pl?.validade_dias ?? 30,
      vendedor_nome: row.barbeiro_vendedor_id
        ? barbMap.get(row.barbeiro_vendedor_id) ?? "—"
        : "Barbearia / Dono",
      rateio,
      mensagem_whatsapp: buildMensagemRenovacaoClube({
        clienteNome: cli?.nome ?? "Cliente",
        planoNome: pl?.nome ?? "Clube",
        dataVencimento: row.data_vencimento,
        nomeBarbearia: ctx.barbearia.nome,
        vencido: statusEfetivo === "vencida",
      }),
    };
  });

  const alertas = assinaturas
    .filter((a) => a.perto_de_vencer || a.vencida_recente)
    .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer);

  return NextResponse.json({
    todayStr,
    diasAlerta,
    assinaturas,
    alertas,
    barbeiros: barbeirosData ?? [],
    planos: (planosData ?? []).map((p) => ({
      ...p,
      valor_mensal: Number(p.valor_mensal),
    })),
    clientes: clientesData ?? [],
    resumo: {
      ativas: assinaturas.filter((a) => a.status_efetivo === "ativa").length,
      vencendo: assinaturas.filter((a) => a.perto_de_vencer).length,
      vencidas: assinaturas.filter((a) => a.status_efetivo === "vencida").length,
      receita_ativa_centavos: assinaturas
        .filter((a) => a.status_efetivo === "ativa")
        .reduce((s, a) => s + Math.round(a.valor_pago * 100), 0),
    },
  });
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

  const parsed = createAssinaturaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();

  const [{ data: plano }, { data: cfg }, { data: ativaExistente }, { data: vendedor }] =
    await Promise.all([
      supabase
        .from("planos_clube")
        .select("id, nome, valor_mensal, validade_dias, ativo")
        .eq("id", d.plano_id)
        .eq("barbearia_id", ctx.barbearia.id)
        .maybeSingle(),
      supabase
        .from("configuracoes_barbearia")
        .select("clube_divisao_por_visitas, clube_comissao_pct_padrao")
        .eq("barbearia_id", ctx.barbearia.id)
        .maybeSingle(),
      supabase
        .from("assinaturas_clube")
        .select("id, data_pagamento, data_vencimento, plano:planos_clube(nome)")
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("cliente_id", d.cliente_id)
        .eq("status", "ativa")
        .gte("data_vencimento", d.data_pagamento)
        .order("data_vencimento", { ascending: false })
        .limit(1)
        .maybeSingle(),
      d.barbeiro_vendedor_id
        ? supabase
            .from("barbeiros")
            .select("id, comissao_servico_pct")
            .eq("id", d.barbeiro_vendedor_id)
            .eq("barbearia_id", ctx.barbearia.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  if (!plano || !plano.ativo) {
    return NextResponse.json(
      { error: "Plano não encontrado ou inativo." },
      { status: 404 }
    );
  }

  // Regra 5.4 (sem repetição): bloqueia cobrança duplicada no período ativo sem confirmação explícita!
  if (ativaExistente && !d.confirmar_duplicidade) {
    const plObj = Array.isArray(ativaExistente.plano)
      ? ativaExistente.plano[0]
      : ativaExistente.plano;
    return NextResponse.json(
      {
        code: "ASSINATURA_ATIVA_EXISTENTE",
        error: `Este cliente já possui assinatura ativa (${(plObj as { nome?: string } | null)?.nome ?? "Clube"}) até ${ativaExistente.data_vencimento.split("-").reverse().join("/")}. Confirme se deseja renovar antecipadamente ou cobrar nova mensalidade.`,
        existente: ativaExistente,
      },
      { status: 409 }
    );
  }

  const valorPagoReais =
    d.valor_pago !== undefined ? Number(d.valor_pago.toFixed(2)) : Number(plano.valor_mensal);
  const valorPagoCentavos = Math.round(valorPagoReais * 100);
  const vencimentoStr = calcularDataVencimentoClube(
    d.data_pagamento,
    plano.validade_dias ?? 30
  );

  const pctSnapshot =
    cfg?.clube_comissao_pct_padrao !== null &&
    cfg?.clube_comissao_pct_padrao !== undefined
      ? Number(cfg.clube_comissao_pct_padrao)
      : vendedor
        ? Number(vendedor.comissao_servico_pct ?? 0)
        : 0;

  const comissaoCentavos = calcularComissaoClubeHalfUp(
    valorPagoCentavos,
    pctSnapshot
  );

  // Se havia assinatura ativa e o dono confirmou explicitamente, marca a anterior como 'renovada'
  if (ativaExistente && d.confirmar_duplicidade) {
    await supabase
      .from("assinaturas_clube")
      .update({ status: "renovada" })
      .eq("id", ativaExistente.id)
      .eq("barbearia_id", ctx.barbearia.id);
  }

  const { data: created, error } = await supabase
    .from("assinaturas_clube")
    .insert({
      barbearia_id: ctx.barbearia.id,
      cliente_id: d.cliente_id,
      plano_id: d.plano_id,
      data_pagamento: d.data_pagamento,
      data_vencimento: vencimentoStr,
      barbeiro_vendedor_id: d.barbeiro_vendedor_id ?? null,
      status: "ativa",
      valor_pago: valorPagoReais,
      forma_pagamento: d.forma_pagamento,
      comissao_total_centavos: comissaoCentavos,
      comissao_pct_snapshot: pctSnapshot,
      divisao_por_visitas_snapshot: Boolean(cfg?.clube_divisao_por_visitas ?? false),
      renovada_de_id: ativaExistente?.id ?? null,
      observacoes: d.observacoes || null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "assinaturas_clube",
    entidade_id: created.id,
    acao: ativaExistente ? "clube_renovado_confirmado" : "clube_assinatura_criada",
    antes: ativaExistente ?? null,
    depois: {
      cliente_id: d.cliente_id,
      plano_id: d.plano_id,
      data_pagamento: d.data_pagamento,
      data_vencimento: vencimentoStr,
      valor_pago: valorPagoReais,
      comissao_total_centavos: comissaoCentavos,
    },
    motivo: ativaExistente
      ? "Renovação/duplicidade confirmada explicitamente pelo administrador"
      : "Nova assinatura do Clube",
  });

  return NextResponse.json({ assinatura: created }, { status: 201 });
}
