import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTodayDateStr } from "@/lib/slots";
import {
  avaliarStatusVale,
  gerarCodigoValePresente,
  type StatusValePresente,
} from "@/lib/vales-presente";

const emitirValeSchema = z.object({
  destinatario_nome: z.string().trim().min(2, "Informe o nome de quem vai receber.").max(120),
  cliente_comprador_id: z.string().uuid().nullable().optional(),
  valor_centavos: z.number().int().positive("Informe um valor maior que R$ 0,00.").max(500_000),
  validade_dias: z.number().int().min(1).max(730).optional().default(90),
  data_venda: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  data_validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  forma_pagamento: z.enum(["pix", "credito", "debito", "dinheiro", "outro"]),
  observacoes: z.string().trim().max(400).nullable().optional(),
});

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const today = getTodayDateStr(fuso);
  const { searchParams } = new URL(request.url);
  const statusFiltro = searchParams.get("status") ?? "todos";
  const busca = (searchParams.get("q") ?? "").trim().toLowerCase();

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vales_presente")
    .select(
      "*, comprador:clientes(id, nome, telefone_whatsapp)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    if (
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      (error.message ?? "").includes("vales_presente")
    ) {
      return NextResponse.json({
        migrationPendente: true,
        vales: [],
        resumo: {
          ativos_qtd: 0,
          saldo_aberto_centavos: 0,
          vendidos_total_centavos: 0,
          resgatados_total_centavos: 0,
        },
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const normalized = (data ?? []).map((row) => {
    const valorInicialCent = Math.round(Number(row.valor_inicial) * 100);
    const saldoCent = Math.round(Number(row.saldo_atual) * 100);
    const statusEfetivo = avaliarStatusVale({
      status: row.status as StatusValePresente,
      saldoCentavos: saldoCent,
      dataValidade: row.data_validade as string,
      todayStr: today,
    });
    const comp = Array.isArray(row.comprador) ? row.comprador[0] : row.comprador;
    return {
      id: row.id as string,
      codigo: row.codigo as string,
      destinatario_nome: row.destinatario_nome as string,
      cliente_comprador_id: (row.cliente_comprador_id as string | null) ?? null,
      comprador_nome: (comp as { nome?: string } | null)?.nome ?? null,
      valor_inicial_centavos: valorInicialCent,
      saldo_atual_centavos: saldoCent,
      data_venda: row.data_venda as string,
      data_validade: row.data_validade as string,
      status: statusEfetivo,
      forma_pagamento: row.forma_pagamento as string,
      observacoes: (row.observacoes as string | null) ?? null,
      created_at: row.created_at as string,
    };
  });

  const ativos = normalized.filter((v) => v.status === "ativo");
  const naoCancelados = normalized.filter((v) => v.status !== "cancelado");
  const resumo = {
    ativos_qtd: ativos.length,
    saldo_aberto_centavos: ativos.reduce((s, v) => s + v.saldo_atual_centavos, 0),
    vendidos_total_centavos: naoCancelados.reduce(
      (s, v) => s + v.valor_inicial_centavos,
      0
    ),
    resgatados_total_centavos: naoCancelados.reduce(
      (s, v) => s + (v.valor_inicial_centavos - v.saldo_atual_centavos),
      0
    ),
  };

  const filtrados = normalized.filter((v) => {
    if (statusFiltro !== "todos" && v.status !== statusFiltro) return false;
    if (busca) {
      const m =
        v.codigo.toLowerCase().includes(busca) ||
        v.destinatario_nome.toLowerCase().includes(busca) ||
        (v.comprador_nome ?? "").toLowerCase().includes(busca);
      if (!m) return false;
    }
    return true;
  });

  return NextResponse.json({
    migrationPendente: false,
    today,
    vales: filtrados,
    resumo,
  });
}

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Somente o dono pode emitir vales-presente." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = emitirValeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const today = getTodayDateStr(fuso);
  const dataVenda = d.data_venda ?? today;
  const dataValidade = d.data_validade ?? addDaysYmd(dataVenda, d.validade_dias);

  if (dataValidade < dataVenda) {
    return NextResponse.json(
      { error: "A validade não pode ser anterior à data de venda." },
      { status: 400 }
    );
  }

  const valorReais = Number((d.valor_centavos / 100).toFixed(2));
  const supabase = await createClient();

  let codigo = gerarCodigoValePresente();
  let created: Record<string, unknown> | null = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: row, error } = await supabase
      .from("vales_presente")
      .insert({
        barbearia_id: ctx.barbearia.id,
        codigo,
        cliente_comprador_id: d.cliente_comprador_id ?? null,
        destinatario_nome: d.destinatario_nome,
        valor_inicial: valorReais,
        saldo_atual: valorReais,
        data_venda: dataVenda,
        data_validade: dataValidade,
        status: "ativo",
        forma_pagamento: d.forma_pagamento,
        observacoes: d.observacoes?.trim() || null,
        criado_por_perfil_id: ctx.userId,
      })
      .select("*")
      .single();

    if (!error && row) {
      created = row as Record<string, unknown>;
      break;
    }
    if (error?.code === "23505") {
      codigo = gerarCodigoValePresente();
      continue;
    }
    lastError = error?.message ?? "Erro ao emitir vale-presente.";
    break;
  }

  if (!created) {
    const msg =
      (lastError ?? "").includes("vales_presente")
        ? "Execute a migration 0027_prompt12_historico_e_vales.sql no SQL Editor do Supabase."
        : (lastError ?? "Não foi possível emitir o vale-presente.");
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  await Promise.all([
    supabase.from("movimentacoes_vale_presente").insert({
      barbearia_id: ctx.barbearia.id,
      vale_id: created.id as string,
      comanda_id: null,
      tipo: "venda",
      valor: valorReais,
      observacao: `Emissão paga (${d.forma_pagamento}) para ${d.destinatario_nome}`,
      usuario_id: ctx.userId,
    }),
    supabase.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.userId,
      entidade: "vales_presente",
      entidade_id: created.id as string,
      acao: "vale_emitido",
      antes: null,
      depois: {
        codigo: created.codigo,
        destinatario_nome: d.destinatario_nome,
        valor: valorReais,
        data_venda: dataVenda,
        data_validade: dataValidade,
        forma_pagamento: d.forma_pagamento,
      },
      motivo: "Venda de vale-presente pago",
    }),
  ]);

  return NextResponse.json({ ok: true, vale: created }, { status: 201 });
}
