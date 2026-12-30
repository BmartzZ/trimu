/**
 * Helpers puros para B6 — Importação de histórico de agendamentos (CSV/Excel).
 * Sem imports "@/" para compatibilidade direta com Node test runner.
 */

export type StatusHistoricoImport =
  | "concluido"
  | "falta"
  | "cancelado"
  | "agendado";

export interface HistoricoImportMapping {
  data: number; // obrigatório
  hora: number; // obrigatório
  barbeiro: number; // obrigatório
  cliente_nome: number; // obrigatório (ou telefone)
  cliente_telefone: number; // opcional
  servico: number; // obrigatório
  valor: number; // opcional
  status: number; // opcional
  observacoes: number; // opcional
}

export type HistoricoRowStatus =
  | "novo"
  | "duplicado_planilha"
  | "duplicado_banco"
  | "erro";

export interface HistoricoPreviewItem {
  linha: number;
  status: HistoricoRowStatus;
  chave: string;
  data: string; // YYYY-MM-DD
  hora: string; // HH:MM
  barbeiro_raw: string;
  barbeiro_id: string | null;
  barbeiro_nome: string;
  cliente_nome_raw: string;
  cliente_telefone_raw: string;
  cliente_telefone_norm: string | null;
  cliente_id: string | null;
  criar_cliente: boolean;
  servico_raw: string;
  servico_id: string | null;
  servico_nome: string;
  valor_centavos: number;
  status_agendamento: StatusHistoricoImport;
  observacoes: string | null;
  motivo: string | null;
}

export interface BarbeiroRef {
  id: string;
  nome: string;
  apelido?: string | null;
}

export interface ServicoRef {
  id: string;
  nome: string;
  preco_centavos: number;
  duracao_min: number;
}

export interface ClienteRef {
  id: string;
  nome: string;
  telefone_normalizado?: string | null;
}

function normText(raw: string): string {
  return (raw ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function onlyDigits(raw: string): string {
  return (raw ?? "").replace(/\D/g, "");
}

function normalizePhoneSimple(raw: string): string {
  const digits = onlyDigits(raw);
  if (!digits) return "";
  if (digits.length === 10 || digits.length === 11) return digits;
  if (digits.length === 12 || digits.length === 13) {
    if (digits.startsWith("55")) return digits.slice(2);
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}

export function detectHistoricoColumnMapping(
  headers: string[]
): HistoricoImportMapping {
  const norm = headers.map(normText);
  const find = (exact: string[], partial: string[], exclude: number[] = []) => {
    for (const k of exact) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h === k);
      if (idx !== -1) return idx;
    }
    for (const k of partial) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h.includes(k));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const data = find(["data", "date", "dia"], ["data", "date"]);
  const used = data >= 0 ? [data] : [];
  const hora = find(["hora", "horario", "time", "inicio"], ["hora", "time"], used);
  if (hora >= 0) used.push(hora);
  const barbeiro = find(
    ["barbeiro", "profissional", "barber", "atendente", "staff"],
    ["barbeir", "profission", "barber", "atendent"],
    used
  );
  if (barbeiro >= 0) used.push(barbeiro);
  const cliente_telefone = find(
    ["telefone", "whatsapp", "celular", "fone", "phone", "cliente telefone"],
    ["telefone", "whatsapp", "whats", "celular", "phone", "fone"],
    used
  );
  if (cliente_telefone >= 0) used.push(cliente_telefone);
  const cliente_nome = find(
    ["cliente", "nome", "nome cliente", "client", "customer"],
    ["cliente", "nome", "client"],
    used
  );
  if (cliente_nome >= 0) used.push(cliente_nome);
  const servico = find(
    ["servico", "service", "procedimento", "corte"],
    ["servic", "procedim"],
    used
  );
  if (servico >= 0) used.push(servico);
  const valor = find(
    ["valor", "preco", "price", "total", "valor pago"],
    ["valor", "preco", "price", "total"],
    used
  );
  if (valor >= 0) used.push(valor);
  const status = find(
    ["status", "situacao", "estado"],
    ["status", "situac"],
    used
  );
  if (status >= 0) used.push(status);
  const observacoes = find(
    ["observacoes", "observacao", "obs", "notas", "notes"],
    ["observac", "nota", "obs"],
    used
  );

  return {
    data,
    hora,
    barbeiro,
    cliente_nome,
    cliente_telefone,
    servico,
    valor,
    status,
    observacoes,
  };
}

export function parseDataFlexivel(raw: string): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;

  // YYYY-MM-DD (ou início de ISO timestamp)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const yy = Number(y);
    const mm = Number(m);
    const dd = Number(d);
    if (yy >= 2000 && yy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    }
    return null;
  }

  // DD/MM/YYYY ou DD-MM-YYYY ou DD/MM/YY
  const brMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    const dd = Number(d);
    const mm = Number(m);
    let yy = Number(y);
    if (yy < 100) yy += 2000;
    if (yy >= 2000 && yy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      const check = new Date(Date.UTC(yy, mm - 1, dd));
      if (
        check.getUTCFullYear() === yy &&
        check.getUTCMonth() === mm - 1 &&
        check.getUTCDate() === dd
      ) {
        return `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      }
    }
  }

  return null;
}

export function parseHoraFlexivel(raw: string): string | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/(\d{1,2})[:h](\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function parseValorCentavosFlexivel(raw: string): number {
  const s = (raw ?? "").replace(/R\$/gi, "").trim();
  if (!s) return 0;
  let cleaned = s.replace(/\s+/g, "");
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Formato BR 1.250,90
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // Formato US 1,250.90
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function normalizeStatusHistorico(raw: string): StatusHistoricoImport {
  const n = normText(raw);
  if (!n) return "concluido";
  if (n.includes("falt") || n.includes("no show") || n.includes("nao veio")) {
    return "falta";
  }
  if (n.includes("cancel")) {
    return "cancelado";
  }
  if (n.includes("agend") || n.includes("confirm") || n.includes("pendent")) {
    return "agendado";
  }
  return "concluido";
}

export function buildHistoricoChave(params: {
  data: string;
  hora: string;
  barbeiroKey: string;
  clienteKey: string;
}): string {
  return [
    params.data,
    params.hora,
    normText(params.barbeiroKey).replace(/\s+/g, "_"),
    normText(params.clienteKey).replace(/\s+/g, "_"),
  ].join("|");
}

function getCell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return (row[idx] ?? "").trim();
}

export function processHistoricoRows(params: {
  rows: string[][];
  mapping: HistoricoImportMapping;
  barbeiros: BarbeiroRef[];
  servicos: ServicoRef[];
  clientes: ClienteRef[];
  existingKeys: Set<string>;
  criarClientesFaltantes: boolean;
}): {
  resumo: {
    total: number;
    novos: number;
    clientes_a_criar: number;
    duplicados: number;
    duplicados_planilha: number;
    duplicados_banco: number;
    erros: number;
  };
  itens: HistoricoPreviewItem[];
} {
  const {
    rows,
    mapping,
    barbeiros,
    servicos,
    clientes,
    existingKeys,
    criarClientesFaltantes,
  } = params;

  const barbByNorm = new Map<string, BarbeiroRef>();
  for (const b of barbeiros) {
    barbByNorm.set(normText(b.nome), b);
    if (b.apelido) barbByNorm.set(normText(b.apelido), b);
  }

  const srvByNorm = new Map<string, ServicoRef>();
  for (const s of servicos) {
    srvByNorm.set(normText(s.nome), s);
  }

  const cliByPhone = new Map<string, ClienteRef>();
  const cliByName = new Map<string, ClienteRef>();
  for (const c of clientes) {
    if (c.telefone_normalizado) {
      cliByPhone.set(c.telefone_normalizado, c);
    }
    cliByName.set(normText(c.nome), c);
  }

  const seenInFile = new Set<string>();
  const clientesNovosSet = new Set<string>();
  const itens: HistoricoPreviewItem[] = [];

  let novos = 0;
  let dupPlanilha = 0;
  let dupBanco = 0;
  let erros = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const linha = i + 2;

    const dataRaw = getCell(row, mapping.data);
    const horaRaw = getCell(row, mapping.hora);
    const barbRaw = getCell(row, mapping.barbeiro);
    const cliNomeRaw = getCell(row, mapping.cliente_nome);
    const cliTelRaw = getCell(row, mapping.cliente_telefone);
    const srvRaw = getCell(row, mapping.servico);
    const valRaw = getCell(row, mapping.valor);
    const statusRaw = getCell(row, mapping.status);
    const obsRaw = getCell(row, mapping.observacoes);

    const data = parseDataFlexivel(dataRaw);
    const hora = parseHoraFlexivel(horaRaw);
    const statusAg = normalizeStatusHistorico(statusRaw);
    const cliTelNorm = cliTelRaw ? normalizePhoneSimple(cliTelRaw) || null : null;

    const barb = barbRaw ? barbByNorm.get(normText(barbRaw)) ?? null : null;
    const srv = srvRaw ? srvByNorm.get(normText(srvRaw)) ?? null : null;
    const cliMatch =
      (cliTelNorm ? cliByPhone.get(cliTelNorm) : undefined) ??
      (cliNomeRaw ? cliByName.get(normText(cliNomeRaw)) : undefined) ??
      null;

    const valorCentavos =
      valRaw.trim().length > 0
        ? parseValorCentavosFlexivel(valRaw)
        : (srv?.preco_centavos ?? 0);

    const baseItem = {
      linha,
      data: data ?? dataRaw,
      hora: hora ?? horaRaw,
      barbeiro_raw: barbRaw,
      barbeiro_id: barb?.id ?? null,
      barbeiro_nome: barb ? (barb.apelido || barb.nome) : barbRaw,
      cliente_nome_raw: cliNomeRaw || cliMatch?.nome || "",
      cliente_telefone_raw: cliTelRaw,
      cliente_telefone_norm: cliTelNorm,
      cliente_id: cliMatch?.id ?? null,
      criar_cliente: false,
      servico_raw: srvRaw,
      servico_id: srv?.id ?? null,
      servico_nome: srv?.nome ?? srvRaw,
      valor_centavos: valorCentavos,
      status_agendamento: statusAg,
      observacoes: obsRaw ? obsRaw.slice(0, 500) : null,
      chave: "",
    };

    if (!data) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: `Data inválida ("${dataRaw || "vazio"}")`,
      });
      continue;
    }

    if (!hora) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: `Hora inválida ("${horaRaw || "vazio"}")`,
      });
      continue;
    }

    if (!barb) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: barbRaw
          ? `Barbeiro "${barbRaw}" não encontrado na barbearia`
          : "Barbeiro vazio",
      });
      continue;
    }

    if (!cliNomeRaw && !cliMatch) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: "Cliente vazio",
      });
      continue;
    }

    if (!cliMatch && !criarClientesFaltantes) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: "Cliente não encontrado (ative 'Criar clientes não encontrados')",
      });
      continue;
    }

    if (!srvRaw) {
      erros++;
      itens.push({
        ...baseItem,
        status: "erro",
        motivo: "Serviço vazio",
      });
      continue;
    }

    const clienteKey = cliMatch
      ? cliMatch.id
      : cliTelNorm || normText(cliNomeRaw);
    const chave = buildHistoricoChave({
      data,
      hora,
      barbeiroKey: barb.id,
      clienteKey,
    });

    if (existingKeys.has(chave)) {
      dupBanco++;
      itens.push({
        ...baseItem,
        chave,
        status: "duplicado_banco",
        motivo: "Já importado anteriormente",
      });
      continue;
    }

    if (seenInFile.has(chave)) {
      dupPlanilha++;
      itens.push({
        ...baseItem,
        chave,
        status: "duplicado_planilha",
        motivo: "Repetido na planilha",
      });
      continue;
    }

    seenInFile.add(chave);
    const criarCliente = !cliMatch && criarClientesFaltantes;
    if (criarCliente) {
      clientesNovosSet.add(cliTelNorm || normText(cliNomeRaw));
    }

    novos++;
    itens.push({
      ...baseItem,
      chave,
      criar_cliente: criarCliente,
      status: "novo",
      motivo: null,
    });
  }

  return {
    resumo: {
      total: rows.length,
      novos,
      clientes_a_criar: clientesNovosSet.size,
      duplicados: dupPlanilha + dupBanco,
      duplicados_planilha: dupPlanilha,
      duplicados_banco: dupBanco,
      erros,
    },
    itens,
  };
}

export function buildModeloHistoricoCsv(): string {
  const header = "Data;Hora;Barbeiro;Cliente;Telefone;Serviço;Valor;Status";
  const ex1 = "15/11/2026;14:00;Rafael;Carlos Eduardo;(11) 98888-7777;Corte degradê;55,00;Concluído";
  const ex2 = "16/11/2026;10:30;Diego;Lucas Mendes;(11) 97777-6666;Corte + Barba;95,00;Faltou";
  return `\uFEFF${header}\r\n${ex1}\r\n${ex2}\r\n`;
}

/**
 * Regra crítica B6: por padrão, registros importado_historico = true NÃO entram
 * em faturamento, caixa ou comissões do período atual.
 */
export function filtrarAgendamentosFinanceiro<
  T extends { importado_historico?: boolean | null },
>(rows: T[], incluirHistorico: boolean): T[] {
  if (incluirHistorico) return rows;
  return rows.filter((r) => !r.importado_historico);
}
