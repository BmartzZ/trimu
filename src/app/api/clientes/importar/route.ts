import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  detectColumnMapping,
  IMPORT_BATCH_SIZE,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  normalizeOrigemImport,
  parseCsvContent,
} from "@/lib/clientes-import";
import { formatPhoneBR, normalizePhoneBR } from "@/lib/phone";
import { ORIGENS_CLIENTE } from "@/lib/constants";
import type { OrigemCliente } from "@/types/database";

const VALID_ORIGENS = ORIGENS_CLIENTE.map((o) => o.value) as [
  OrigemCliente,
  ...OrigemCliente[],
];

const commitSchema = z.object({
  clientes: z
    .array(
      z.object({
        nome: z.string().trim().min(1).max(120),
        telefone_normalizado: z.string().trim().regex(/^[0-9]{10,15}$/),
        telefone_whatsapp: z.string().trim().max(40).optional(),
        email: z.string().trim().email().max(160).nullable().optional(),
        origem_inicial: z.enum(VALID_ORIGENS).optional(),
        observacoes: z.string().trim().max(500).nullable().optional(),
      })
    )
    .min(1, "Nenhum cliente válido para importar.")
    .max(MAX_IMPORT_ROWS, `Limite máximo de ${MAX_IMPORT_ROWS} linhas por vez.`),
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
 * POST /api/clientes/importar
 * Recebe arquivo .csv ou .xlsx (multipart/form-data), faz o parse seguro no servidor
 * e devolve cabeçalhos, amostra e linhas para a Etapa 2 (mapeamento).
 * NÃO grava nada no banco de dados.
 */
export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Não foi possível ler o arquivo enviado." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Selecione um arquivo .csv ou .xlsx." },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "O arquivo enviado está vazio." },
      { status: 400 }
    );
  }

  if (file.size > MAX_IMPORT_BYTES) {
    return NextResponse.json(
      {
        error:
          "Arquivo muito grande. O limite é de 5 MB por importação (ou divida a lista em partes).",
      },
      { status: 400 }
    );
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".xls")) {
    return NextResponse.json(
      {
        error:
          "Formato .xls antigo detectado. Abra no Excel ou Google Planilhas e salve como .xlsx ou .csv antes de importar.",
      },
      { status: 400 }
    );
  }

  const isCsv = lowerName.endsWith(".csv") || lowerName.endsWith(".txt");
  const isXlsx = lowerName.endsWith(".xlsx");

  if (!isCsv && !isXlsx) {
    return NextResponse.json(
      { error: "Formato não suportado. Envie um arquivo .csv ou .xlsx." },
      { status: 400 }
    );
  }

  let headers: string[] = [];
  let rows: string[][] = [];

  try {
    const buffer = await file.arrayBuffer();

    if (isCsv) {
      let text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      // Se houver muitos caracteres de substituição, tenta windows-1252 (exportações Excel BR antigas)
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
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return NextResponse.json(
          { error: "Nenhuma aba encontrada no arquivo Excel." },
          { status: 400 }
        );
      }

      const allRows: string[][] = [];
      const colCount = Math.max(sheet.columnCount, 1);

      sheet.eachRow({ includeEmpty: false }, (row) => {
        const values: string[] = [];
        for (let c = 1; c <= colCount; c++) {
          values.push(excelCellToString(row.getCell(c).value));
        }
        if (values.some((v) => v.length > 0)) {
          allRows.push(values);
        }
      });

      if (allRows.length > 0) {
        headers = allRows[0].map((h, i) => h || `Coluna ${i + 1}`);
        rows = allRows.slice(1);
      }
    }
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível abrir o arquivo. Confirme se não está corrompido ou protegido por senha.",
      },
      { status: 400 }
    );
  }

  if (headers.length === 0 || rows.length === 0) {
    return NextResponse.json(
      {
        error:
          "Nenhuma linha de cliente encontrada. Confira se o arquivo tem cabeçalho e pelo menos 1 cliente abaixo.",
      },
      { status: 400 }
    );
  }

  if (rows.length > MAX_IMPORT_ROWS) {
    return NextResponse.json(
      {
        error: `A planilha tem ${rows.length} linhas. O limite por vez é de ${MAX_IMPORT_ROWS} linhas — divida o arquivo em partes menores.`,
      },
      { status: 400 }
    );
  }

  const autoMapping = detectColumnMapping(headers);

  return NextResponse.json({
    fileName: file.name,
    headers,
    totalRows: rows.length,
    sampleRows: rows.slice(0, 3),
    rows,
    autoMapping,
  });
}

/**
 * PUT /api/clientes/importar
 * Confirma e salva apenas os clientes novos em lote, sempre vinculados ao
 * barbearia_id da sessão do dono logado (respeitando RLS e idempotência).
 */
export async function PUT(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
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

  // Busca telefones já existentes nesta barbearia para evitar duplicidade
  const { data: existingData, error: existErr } = await supabase
    .from("clientes")
    .select("telefone_normalizado")
    .eq("barbearia_id", ctx.barbearia.id);

  if (existErr) {
    return NextResponse.json(
      { error: "Erro ao conferir clientes já cadastrados." },
      { status: 500 }
    );
  }

  const existingSet = new Set(
    (existingData ?? []).map((c) => c.telefone_normalizado)
  );
  const seenInBatch = new Set<string>();

  const toInsert: {
    barbearia_id: string;
    nome: string;
    telefone_whatsapp: string;
    telefone_normalizado: string;
    email: string | null;
    origem_inicial: OrigemCliente;
    observacoes: string | null;
  }[] = [];

  let duplicados = 0;

  for (const item of parsed.data.clientes) {
    const normalized = normalizePhoneBR(item.telefone_normalizado);
    if (!normalized || normalized.length < 10 || normalized.length > 15) {
      continue;
    }
    if (existingSet.has(normalized) || seenInBatch.has(normalized)) {
      duplicados++;
      continue;
    }
    seenInBatch.add(normalized);

    const displayPhone =
      formatPhoneBR(normalized) || item.telefone_whatsapp || normalized;

    toInsert.push({
      barbearia_id: ctx.barbearia.id,
      nome: item.nome.slice(0, 120),
      telefone_whatsapp: displayPhone,
      telefone_normalizado: normalized,
      email: item.email ?? null,
      origem_inicial: item.origem_inicial
        ? item.origem_inicial
        : normalizeOrigemImport(""),
      observacoes: item.observacoes ?? null,
    });
  }

  let importados = 0;
  for (let i = 0; i < toInsert.length; i += IMPORT_BATCH_SIZE) {
    const chunk = toInsert.slice(i, i + IMPORT_BATCH_SIZE);
    const { data: insertedRows, error: insertErr } = await supabase
      .from("clientes")
      .upsert(chunk, {
        onConflict: "barbearia_id,telefone_normalizado",
        ignoreDuplicates: true,
      })
      .select("id");

    if (insertErr) {
      return NextResponse.json(
        {
          error:
            importados > 0
              ? `${importados} clientes foram salvos, mas ocorreu um erro no restante. Tente reenviar a planilha — os já salvos serão pulados automaticamente.`
              : "Não foi possível salvar os clientes agora. Tente novamente.",
        },
        { status: 500 }
      );
    }

    importados += insertedRows?.length ?? 0;
  }

  return NextResponse.json({
    ok: true,
    importados,
    duplicados,
  });
}
