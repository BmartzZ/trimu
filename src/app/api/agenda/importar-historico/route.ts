import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseCsvContent,
} from "@/lib/clientes-import";
import { detectHistoricoColumnMapping } from "@/lib/historico-import";
import { localDateTimeToUtcDate } from "@/lib/slots";
import { generateCancelToken } from "@/lib/tokens";
import { formatPhoneBR, normalizePhoneBR } from "@/lib/phone";

const commitItemSchema = z.object({
  chave: z.string().trim().min(5).max(300),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hora: z.string().regex(/^\d{2}:\d{2}$/),
  barbeiro_id: z.string().uuid(),
  cliente_id: z.string().uuid().nullable().optional(),
  cliente_nome_raw: z.string().trim().max(120).optional(),
  cliente_telefone_norm: z.string().trim().max(20).nullable().optional(),
  criar_cliente: z.boolean().optional().default(false),
  servico_id: z.string().uuid().nullable().optional(),
  servico_nome: z.string().trim().min(1).max(160),
  valor_centavos: z.number().int().min(0).max(5_000_000),
  status_agendamento: z.enum(["concluido", "falta", "cancelado", "agendado"]),
  observacoes: z.string().trim().max(500).nullable().optional(),
});

const commitSchema = z.object({
  itens: z.array(commitItemSchema).min(1).max(MAX_IMPORT_ROWS),
});

function excelCellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(value).trim();
  }
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text ?? "").join("").trim();
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return excelCellToString(value.result as ExcelJS.CellValue);
    }
  }
  return "";
}

/**
 * POST /api/agenda/importar-historico
 * Faz parse seguro do CSV/XLSX e devolve cabeçalhos, linhas e mapeamento sugerido.
 * Não grava nada no banco.
 */
export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Não foi possível ler o arquivo enviado." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Selecione um arquivo .csv ou .xlsx válido." }, { status: 400 });
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return NextResponse.json({ error: "Arquivo acima do limite de 5 MB." }, { status: 400 });
  }

  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xls")) {
    return NextResponse.json(
      { error: "Salve o arquivo .xls como .xlsx ou .csv antes de importar." },
      { status: 400 }
    );
  }
  const isCsv = lower.endsWith(".csv") || lower.endsWith(".txt");
  const isXlsx = lower.endsWith(".xlsx");
  if (!isCsv && !isXlsx) {
    return NextResponse.json({ error: "Envie um arquivo .csv ou .xlsx." }, { status: 400 });
  }

  let headers: string[] = [];
  let rows: string[][] = [];

  try {
    const buffer = await file.arrayBuffer();
    if (isCsv) {
      let text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      if ((text.match(/\uFFFD/g) ?? []).length > 3) {
        try {
          text = new TextDecoder("windows-1252").decode(buffer);
        } catch {
          // mantém utf-8
        }
      }
      const parsed = parseCsvContent(text);
      headers = parsed.headers;
      rows = parsed.rows;
    } else {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      const sheet = wb.worksheets[0];
      if (!sheet) {
        return NextResponse.json({ error: "Nenhuma aba encontrada no Excel." }, { status: 400 });
      }
      const allRows: string[][] = [];
      const colCount = Math.max(sheet.columnCount, 1);
      sheet.eachRow({ includeEmpty: false }, (row) => {
        const vals: string[] = [];
        for (let c = 1; c <= colCount; c++) {
          vals.push(excelCellToString(row.getCell(c).value));
        }
        if (vals.some((v) => v.length > 0)) allRows.push(vals);
      });
      if (allRows.length > 0) {
        headers = allRows[0].map((h, idx) => h || `Coluna ${idx + 1}`);
        rows = allRows.slice(1);
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Não foi possível abrir o arquivo. Confirme se não está corrompido." },
      { status: 400 }
    );
  }

  if (headers.length === 0 || rows.length === 0) {
    return NextResponse.json({ error: "Nenhuma linha encontrada na planilha." }, { status: 400 });
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return NextResponse.json(
      { error: `Limite máximo de ${MAX_IMPORT_ROWS} linhas por importação.` },
      { status: 400 }
    );
  }

  return NextResponse.json({
    fileName: file.name,
    headers,
    totalRows: rows.length,
    sampleRows: rows.slice(0, 3),
    rows,
    autoMapping: detectHistoricoColumnMapping(headers),
  });
}

/**
 * PUT /api/agenda/importar-historico
 * Grava em lote com importado_historico = true (NÃO altera faturamento, caixa nem comissões!).
 */
export async function PUT(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const parsed = commitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";

  // Valida barbeiros, serviços e clientes existentes da barbearia (multi-tenant estrito)
  const [barbRes, srvRes, cliRes] = await Promise.all([
    supabase
      .from("barbeiros")
      .select("id")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("servicos")
      .select("id, duracao_min")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("clientes")
      .select("id, nome, telefone_normalizado")
      .eq("barbearia_id", ctx.barbearia.id),
  ]);

  const barbSet = new Set((barbRes.data ?? []).map((b) => b.id as string));
  const srvDurMap = new Map(
    (srvRes.data ?? []).map((s) => [s.id as string, Number(s.duracao_min ?? 30)])
  );
  const cliIdByPhone = new Map<string, string>();
  const cliIdByName = new Map<string, string>();
  const cliValidSet = new Set<string>();
  for (const c of cliRes.data ?? []) {
    cliValidSet.add(c.id as string);
    if (c.telefone_normalizado) {
      cliIdByPhone.set(c.telefone_normalizado as string, c.id as string);
    }
    cliIdByName.set(
      (c.nome as string).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
      c.id as string
    );
  }

  let clientesCriados = 0;
  let importados = 0;
  let duplicados = 0;
  const toInsert: Record<string, unknown>[] = [];
  const seenChaves = new Set<string>();

  for (const item of parsed.data.itens) {
    if (!barbSet.has(item.barbeiro_id)) continue;
    if (seenChaves.has(item.chave)) {
      duplicados++;
      continue;
    }
    seenChaves.add(item.chave);

    let clienteId: string | null =
      item.cliente_id && cliValidSet.has(item.cliente_id) ? item.cliente_id : null;

    if (!clienteId && item.criar_cliente) {
      const telNorm = item.cliente_telefone_norm
        ? normalizePhoneBR(item.cliente_telefone_norm)
        : "";
      const nomeLimpo = (item.cliente_nome_raw ?? "Cliente histórico").trim().slice(0, 120);
      const nomeKey = nomeLimpo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

      if (telNorm && cliIdByPhone.has(telNorm)) {
        clienteId = cliIdByPhone.get(telNorm)!;
      } else if (!telNorm && cliIdByName.has(nomeKey)) {
        clienteId = cliIdByName.get(nomeKey)!;
      } else {
        const hasPhone = /^[0-9]{10,15}$/.test(telNorm);
        const { data: novoCli } = await supabase
          .from("clientes")
          .insert({
            barbearia_id: ctx.barbearia.id,
            nome: nomeLimpo || "Cliente histórico",
            telefone_whatsapp: hasPhone ? (formatPhoneBR(telNorm) || telNorm) : "",
            telefone_normalizado: hasPhone ? telNorm : null,
            sem_contato: !hasPhone,
            origem_inicial: "nao_informada",
            observacoes: "Criado via importação de histórico",
          })
          .select("id")
          .maybeSingle();

        if (novoCli?.id) {
          clienteId = novoCli.id as string;
          cliValidSet.add(clienteId);
          if (hasPhone) cliIdByPhone.set(telNorm, clienteId);
          cliIdByName.set(nomeKey, clienteId);
          clientesCriados++;
        }
      }
    }

    if (!clienteId) continue;

    const duracao = item.servico_id
      ? (srvDurMap.get(item.servico_id) ?? 30)
      : 30;
    const inicioDate = localDateTimeToUtcDate(item.data, item.hora, fuso);
    const fimDate = new Date(inicioDate.getTime() + duracao * 60_000);
    const valorReais = Number((item.valor_centavos / 100).toFixed(2));

    toInsert.push({
      barbearia_id: ctx.barbearia.id,
      barbeiro_id: item.barbeiro_id,
      cliente_id: clienteId,
      servico_id: item.servico_id && srvDurMap.has(item.servico_id) ? item.servico_id : null,
      servico_nome_snapshot: item.servico_nome,
      preco_servico_centavos: item.valor_centavos,
      duracao_min: duracao,
      inicio: inicioDate.toISOString(),
      fim: fimDate.toISOString(),
      status: item.status_agendamento,
      canal_agendamento: "manual",
      origem_cliente: "nao_informada",
      forma_pagamento: "outro",
      valor_extras_centavos: 0,
      valor_total_centavos: item.status_agendamento === "concluido" ? item.valor_centavos : 0,
      valor_tabela: valorReais,
      desconto: 0,
      valor_pago: item.status_agendamento === "concluido" ? valorReais : 0,
      gorjeta: 0,
      comissao_servico_centavos: 0,
      comissao_extras_centavos: 0,
      comissao_total_centavos: 0,
      comissao_calculada: 0,
      token_cancelamento_hash: generateCancelToken().hash,
      sobreposto_permitido: true,
      observacoes: item.observacoes ?? null,
      obs_comanda: "Importado de histórico (não afeta caixa/comissões)",
      importado_historico: true,
      historico_chave_importacao: item.chave,
    });
  }

  const BATCH = 200;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const chunk = toInsert.slice(i, i + BATCH);
    const { data: inserted, error } = await supabase
      .from("agendamentos")
      .upsert(chunk, {
        onConflict: "barbearia_id,historico_chave_importacao",
        ignoreDuplicates: true,
      })
      .select("id");

    if (error) {
      return NextResponse.json(
        {
          error:
            (error.message ?? "").includes("historico_chave_importacao")
              ? "Execute a migration 0027_prompt12_historico_e_vales.sql no SQL Editor do Supabase."
              : (error.message ?? "Erro ao salvar histórico."),
        },
        { status: 500 }
      );
    }
    const insertedCount = inserted?.length ?? 0;
    importados += insertedCount;
    duplicados += Math.max(0, chunk.length - insertedCount);
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "agendamentos",
    entidade_id: ctx.barbearia.id,
    acao: "historico_importado",
    antes: null,
    depois: { importados, duplicados, clientes_criados: clientesCriados },
    motivo: "Importação de histórico (B6) sem impacto em caixa/comissões",
  });

  return NextResponse.json({
    ok: true,
    importados,
    duplicados,
    clientes_criados: clientesCriados,
  });
}
