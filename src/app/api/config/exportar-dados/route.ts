import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Apenas o dono da barbearia pode exportar todos os dados." },
      { status: 403 }
    );
  }

  const rl = await checkRateLimitPersistent({
    key: `export:${ctx.barbearia.id}:${getClientIp(request)}`,
    max: 6,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas exportações seguidas. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const formato = searchParams.get("formato") === "xlsx" ? "xlsx" : "json";
  const barbeariaId = ctx.barbearia.id;
  const admin = createAdminClient();

  const [
    clientes,
    servicos,
    barbeiros,
    horariosBarbearia,
    excecoes,
    agendamentos,
    pagamentos,
    planosClube,
    assinaturasClube,
    visitasClube,
    custosFixos,
    metasMensais,
    auditLogs,
  ] = await Promise.all([
    admin
      .from("clientes")
      .select("id, nome, telefone_whatsapp, email, origem_inicial, sem_contato, observacoes, ativo, created_at")
      .eq("barbearia_id", barbeariaId)
      .order("created_at", { ascending: false }),
    admin
      .from("servicos")
      .select("id, nome, tipo, categoria_padrao, duracao_min, preco_centavos, preco_custo, comissao_valor_fixo, estoque_atual, estoque_minimo, ativo, created_at")
      .eq("barbearia_id", barbeariaId)
      .order("ordem", { ascending: true }),
    admin
      .from("barbeiros")
      .select("id, nome, apelido, telefone_whatsapp, comissao_servico_pct, comissao_extra_pct, ativo, data_entrada, data_saida, created_at")
      .eq("barbearia_id", barbeariaId)
      .order("ordem", { ascending: true }),
    admin
      .from("horarios_barbearia")
      .select("dia_semana, aberto, hora_abertura, hora_fechamento, intervalo_inicio, intervalo_fim")
      .eq("barbearia_id", barbeariaId)
      .order("dia_semana", { ascending: true }),
    admin
      .from("excecoes_calendario")
      .select("data, tipo, hora_inicio, hora_fim, motivo")
      .eq("barbearia_id", barbeariaId)
      .order("data", { ascending: false }),
    admin
      .from("agendamentos")
      .select("id, barbeiro_id, cliente_id, servico_nome_snapshot, inicio, fim, duracao_min, status, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, valor_tabela, desconto, valor_pago, gorjeta, motivo_ajuste, forma_pagamento, origem_cliente, observacoes, created_at")
      .eq("barbearia_id", barbeariaId)
      .order("inicio", { ascending: false })
      .limit(5000),
    admin
      .from("pagamentos_comanda")
      .select("comanda_id, forma, valor, created_at")
      .eq("barbearia_id", barbeariaId)
      .limit(5000),
    admin
      .from("planos_clube")
      .select("id, nome, valor_mensal, validade_dias, ativo, created_at")
      .eq("barbearia_id", barbeariaId),
    admin
      .from("assinaturas_clube")
      .select("id, cliente_id, plano_id, status, valor_pago, data_pagamento, data_vencimento, created_at")
      .eq("barbearia_id", barbeariaId),
    admin
      .from("visitas_clube")
      .select("id, assinatura_id, comanda_id, barbeiro_atendente_id, data_visita")
      .eq("barbearia_id", barbeariaId),
    admin
      .from("custos_fixos")
      .select("id, nome, categoria, valor_mensal_centavos, ativo, created_at")
      .eq("barbearia_id", barbeariaId),
    admin
      .from("metas_mensais")
      .select("mes_ano, barbeiro_id, meta_servicos_centavos, meta_produtos_centavos, meta_clubes_qtd")
      .eq("barbearia_id", barbeariaId),
    admin
      .from("audit_logs")
      .select("entidade, entidade_id, acao, usuario_nome_snapshot, motivo, created_at")
      .eq("barbearia_id", barbeariaId)
      .order("created_at", { ascending: false })
      .limit(3000),
  ]);

  const hoje = new Date().toISOString().slice(0, 10);
  const slugSafe = ctx.barbearia.slug.replace(/[^a-z0-9-]/gi, "-");

  const payload = {
    exportado_em: new Date().toISOString(),
    barbearia: {
      id: ctx.barbearia.id,
      nome: ctx.barbearia.nome,
      slug: ctx.barbearia.slug,
      fuso_horario: ctx.barbearia.fuso_horario,
    },
    clientes: clientes.error ? [] : (clientes.data ?? []),
    servicos_produtos_bebidas: servicos.error ? [] : (servicos.data ?? []),
    barbeiros: barbeiros.error ? [] : (barbeiros.data ?? []),
    horarios_barbearia: horariosBarbearia.error ? [] : (horariosBarbearia.data ?? []),
    excecoes_calendario: excecoes.error ? [] : (excecoes.data ?? []),
    agendamentos_comandas: agendamentos.error ? [] : (agendamentos.data ?? []),
    pagamentos_comanda: pagamentos.error ? [] : (pagamentos.data ?? []),
    planos_clube: planosClube.error ? [] : (planosClube.data ?? []),
    assinaturas_clube: assinaturasClube.error ? [] : (assinaturasClube.data ?? []),
    visitas_clube: visitasClube.error ? [] : (visitasClube.data ?? []),
    custos_fixos: custosFixos.error ? [] : (custosFixos.data ?? []),
    metas_mensais: metasMensais.error ? [] : (metasMensais.data ?? []),
    audit_logs: auditLogs.error ? [] : (auditLogs.data ?? []),
  };

  // Audita a exportação
  await admin.from("audit_logs").insert({
    barbearia_id: barbeariaId,
    usuario_id: ctx.userId,
    usuario_nome_snapshot: ctx.perfil.nome,
    entidade: "barbearias",
    entidade_id: barbeariaId,
    acao: "dados_exportados",
    depois: { formato, qtd_clientes: payload.clientes.length, qtd_agendamentos: payload.agendamentos_comandas.length },
    motivo: `Exportação completa de dados (${formato.toUpperCase()})`,
  });

  if (formato === "json") {
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="trimu-backup-${slugSafe}-${hoje}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Excel multi-abas usando exceljs já instalado
  const wb = new ExcelJS.Workbook();
  wb.creator = "Trimmu";
  wb.created = new Date();

  const addSheet = (name: string, rows: Record<string, unknown>[]) => {
    const ws = wb.addWorksheet(name.slice(0, 31));
    if (rows.length === 0) {
      ws.addRow(["Sem registros"]);
      return;
    }
    const keys = Object.keys(rows[0]);
    ws.columns = keys.map((k) => ({ header: k, key: k, width: 20 }));
    ws.getRow(1).font = { bold: true };
    for (const r of rows) {
      const normalized: Record<string, unknown> = {};
      for (const k of keys) {
        const v = r[k];
        normalized[k] = typeof v === "object" && v !== null ? JSON.stringify(v) : v;
      }
      ws.addRow(normalized);
    }
  };

  addSheet("Clientes", payload.clientes as Record<string, unknown>[]);
  addSheet("Servicos e Produtos", payload.servicos_produtos_bebidas as Record<string, unknown>[]);
  addSheet("Barbeiros", payload.barbeiros as Record<string, unknown>[]);
  addSheet("Agendamentos", payload.agendamentos_comandas as Record<string, unknown>[]);
  addSheet("Pagamentos", payload.pagamentos_comanda as Record<string, unknown>[]);
  addSheet("Clube Assinaturas", payload.assinaturas_clube as Record<string, unknown>[]);
  addSheet("Custos Fixos", payload.custos_fixos as Record<string, unknown>[]);
  addSheet("Auditoria", payload.audit_logs as Record<string, unknown>[]);

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="trimu-backup-${slugSafe}-${hoje}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
