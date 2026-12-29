import { parseOrigemParam } from "@/lib/constants";
import { normalizePhoneBR, onlyDigits } from "@/lib/phone";
import type { OrigemCliente } from "@/types/database";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_BATCH_SIZE = 500;

export interface ImportMapping {
  nome: number; // índice da coluna (-1 se não mapeado)
  sobrenome: number; // opcional (ex.: Booksy First Name + Last Name)
  whatsapp: number;
  email: number;
  origem: number;
  observacoes: number;
}

export type ImportItemStatus =
  | "novo"
  | "duplicado_planilha"
  | "duplicado_banco"
  | "erro";

export interface ImportPreviewItem {
  linha: number; // número da linha na planilha (1-indexed considerando cabeçalho = 1)
  status: ImportItemStatus;
  nome: string;
  telefone_raw: string;
  telefone_normalizado: string;
  telefone_whatsapp: string;
  email: string | null;
  origem_inicial: OrigemCliente;
  observacoes: string | null;
  motivo: string | null;
  aviso_email: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Detecta o delimitador provável ("," ou ";") ignorando conteúdo entre aspas.
 */
function detectDelimiter(text: string): "," | ";" {
  const sample = text.split(/\r?\n/).slice(0, 5);
  let commas = 0;
  let semis = 0;
  for (const line of sample) {
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes) {
        if (ch === ",") commas++;
        else if (ch === ";") semis++;
      }
    }
  }
  return semis > commas ? ";" : ",";
}

/**
 * Parser CSV compatível com RFC 4180 (suporta UTF-8 com/sem BOM, "," ou ";",
 * aspas escapadas e quebras de linha dentro de células entre aspas).
 */
export function parseCsvContent(rawText: string): {
  headers: string[];
  rows: string[][];
} {
  const text = rawText.replace(/^\uFEFF/, "");
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const delimiter = detectDelimiter(text);
  const allRows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        allRows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    allRows.push(row);
  }

  if (allRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = allRows[0];
  const maxCols = rawHeaders.length;
  const headers = rawHeaders.map((h, idx) => h || `Coluna ${idx + 1}`);
  const rows = allRows.slice(1).map((r) => {
    const padded = r.slice(0, maxCols);
    while (padded.length < maxCols) padded.push("");
    return padded;
  });

  return { headers, rows };
}

/**
 * Detecta automaticamente colunas comuns de planilhas PT/EN (Booksy, Trinks, AppBarber, Excel).
 */
export function detectColumnMapping(headers: string[]): ImportMapping {
  const norm = headers.map(normalizeHeader);

  const findIndex = (exact: string[], partial: string[], exclude: number[] = []) => {
    for (const key of exact) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h === key);
      if (idx !== -1) return idx;
    }
    for (const key of partial) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h.includes(key));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const nome = findIndex(
    ["nome completo", "nome", "full name", "name", "first name", "cliente", "client"],
    ["nome", "first name", "name", "cliente"]
  );

  const usedForNome = nome >= 0 ? [nome] : [];
  const sobrenome = findIndex(
    ["sobrenome", "last name", "surname", "segundo nome"],
    ["sobrenome", "last name", "surname"],
    usedForNome
  );

  const usedSoFar = [nome, sobrenome].filter((i) => i >= 0);

  const whatsapp = findIndex(
    [
      "whatsapp",
      "whats",
      "celular",
      "telefone",
      "phone",
      "phone number",
      "mobile",
      "fone",
      "tel",
    ],
    ["whatsapp", "whats", "celular", "telefone", "phone", "mobile", "fone", "tel"],
    usedSoFar
  );

  const email = findIndex(
    ["email", "e mail", "email address", "correo"],
    ["email", "e mail", "mail"],
    usedSoFar
  );

  const origem = findIndex(
    ["origem", "source", "canal", "como conheceu", "how did you hear"],
    ["origem", "source", "canal"],
    usedSoFar
  );

  const observacoes = findIndex(
    ["observacoes", "observacao", "notas", "notes", "obs", "comentarios", "comment"],
    ["observac", "nota", "note", "obs", "coment"],
    usedSoFar
  );

  return { nome, sobrenome, whatsapp, email, origem, observacoes };
}

export function normalizeOrigemImport(raw: string): OrigemCliente {
  if (!raw.trim()) return "nao_informada";
  return parseOrigemParam(raw) ?? "nao_informada";
}

function getCell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return (row[idx] ?? "").trim();
}

export function processImportRows(
  rows: string[][],
  mapping: ImportMapping,
  existingPhones: Set<string>
): {
  resumo: {
    total: number;
    novos: number;
    duplicados: number;
    duplicados_planilha: number;
    duplicados_banco: number;
    erros: number;
    avisos_email: number;
  };
  itens: ImportPreviewItem[];
} {
  const seenInFile = new Set<string>();
  const itens: ImportPreviewItem[] = [];

  let novos = 0;
  let dupPlanilha = 0;
  let dupBanco = 0;
  let erros = 0;
  let avisosEmail = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const linha = i + 2; // linha 1 é cabeçalho

    const nomeParte = getCell(row, mapping.nome);
    const sobrenomeParte = getCell(row, mapping.sobrenome);
    const nome = [nomeParte, sobrenomeParte]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);

    const telefoneRaw = getCell(row, mapping.whatsapp);
    const emailRaw = getCell(row, mapping.email).toLowerCase();
    const origemRaw = getCell(row, mapping.origem);
    const obsRaw = getCell(row, mapping.observacoes);

    // Email inválido não bloqueia o cliente — apenas limpa e avisa na prévia
    let email: string | null = null;
    let avisoEmail = false;
    if (emailRaw) {
      if (EMAIL_RE.test(emailRaw)) {
        email = emailRaw.slice(0, 160);
      } else {
        avisoEmail = true;
      }
    }

    const origemInicial = normalizeOrigemImport(origemRaw);
    const observacoes = obsRaw ? obsRaw.slice(0, 500) : null;

    if (!nome) {
      erros++;
      itens.push({
        linha,
        status: "erro",
        nome: "",
        telefone_raw: telefoneRaw,
        telefone_normalizado: "",
        telefone_whatsapp: telefoneRaw,
        email,
        origem_inicial: origemInicial,
        observacoes,
        motivo: "Nome vazio",
        aviso_email: avisoEmail,
      });
      continue;
    }

    const rawDigits = onlyDigits(telefoneRaw);
    const normalized = rawDigits ? normalizePhoneBR(telefoneRaw) : "";
    if (!normalized || normalized.length < 10 || normalized.length > 15) {
      erros++;
      itens.push({
        linha,
        status: "erro",
        nome,
        telefone_raw: telefoneRaw,
        telefone_normalizado: normalized,
        telefone_whatsapp: telefoneRaw,
        email,
        origem_inicial: origemInicial,
        observacoes,
        motivo: telefoneRaw
          ? "Telefone inválido (informe DDD + número)"
          : "Telefone vazio",
        aviso_email: avisoEmail,
      });
      continue;
    }

    if (existingPhones.has(normalized)) {
      dupBanco++;
      itens.push({
        linha,
        status: "duplicado_banco",
        nome,
        telefone_raw: telefoneRaw,
        telefone_normalizado: normalized,
        telefone_whatsapp: telefoneRaw,
        email,
        origem_inicial: origemInicial,
        observacoes,
        motivo: "Já cadastrado na barbearia",
        aviso_email: avisoEmail,
      });
      continue;
    }

    if (seenInFile.has(normalized)) {
      dupPlanilha++;
      itens.push({
        linha,
        status: "duplicado_planilha",
        nome,
        telefone_raw: telefoneRaw,
        telefone_normalizado: normalized,
        telefone_whatsapp: telefoneRaw,
        email,
        origem_inicial: origemInicial,
        observacoes,
        motivo: "Repetido na planilha",
        aviso_email: avisoEmail,
      });
      continue;
    }

    seenInFile.add(normalized);
    if (avisoEmail) avisosEmail++;
    novos++;
    // B11: preserva "+" para números internacionais (12–15 dígitos não-BR)
    const isIntl =
      telefoneRaw.trim().startsWith("+") && !normalized.startsWith("55") ||
      (normalized.length >= 12 && !normalized.startsWith("55"));
    itens.push({
      linha,
      status: "novo",
      nome,
      telefone_raw: telefoneRaw,
      telefone_normalizado: normalized,
      telefone_whatsapp: isIntl ? `+${normalized}` : normalized,
      email,
      origem_inicial: origemInicial,
      observacoes,
      motivo: null,
      aviso_email: avisoEmail,
    });
  }

  return {
    resumo: {
      total: rows.length,
      novos,
      duplicados: dupPlanilha + dupBanco,
      duplicados_planilha: dupPlanilha,
      duplicados_banco: dupBanco,
      erros,
      avisos_email: avisosEmail,
    },
    itens,
  };
}

/**
 * Planilha modelo CSV (UTF-8 com BOM e ";" para abrir certinho no Excel BR).
 */
export function buildModeloCsv(): string {
  const header = "Nome;WhatsApp;E-mail;Origem;Observações";
  const example = "João Silva;(11) 99999-8888;joao@email.com;Instagram;Prefere degradê baixo";
  return `\uFEFF${header}\r\n${example}\r\n`;
}
