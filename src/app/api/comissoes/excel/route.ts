import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToDateStr,
  formatTimeInTz,
  getMondayOfWeekStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import { getOrigemLabel, getPagamentoLabel } from "@/lib/constants";
import type { FormaPagamento, OrigemCliente } from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BRL_FMT = '"R$" #,##0.00';

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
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

  const { startIso } = getUtcRangeForLocalDate(inicio, fuso);
  const { endIso } = getUtcRangeForLocalDate(fim, fuso);

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("agendamentos")
    .select(
      "barbeiro_id, inicio, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_servico_pct_snapshot, comissao_servico_centavos, comissao_extras_centavos, comissao_total_centavos, forma_pagamento, origem_cliente, barbeiro:barbeiros(nome), cliente:clientes(nome)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso)
    .order("inicio", { ascending: true });

  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const formatDateBR = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };

  // Agrupa resumo por barbeiro
  const resumoMap = new Map<
    string,
    {
      nome: string;
      qtd: number;
      servicos: number;
      extras: number;
      total: number;
      comServ: number;
      comExt: number;
      comTotal: number;
    }
  >();

  for (const r of rows ?? []) {
    const barb = Array.isArray(r.barbeiro) ? r.barbeiro[0] : r.barbeiro;
    const nome = (barb as { nome?: string } | null)?.nome ?? "Barbeiro";
    const cur = resumoMap.get(r.barbeiro_id) ?? {
      nome,
      qtd: 0,
      servicos: 0,
      extras: 0,
      total: 0,
      comServ: 0,
      comExt: 0,
      comTotal: 0,
    };
    cur.qtd += 1;
    cur.servicos += r.preco_servico_centavos / 100;
    cur.extras += r.valor_extras_centavos / 100;
    cur.total += r.valor_total_centavos / 100;
    cur.comServ += r.comissao_servico_centavos / 100;
    cur.comExt += r.comissao_extras_centavos / 100;
    cur.comTotal += r.comissao_total_centavos / 100;
    resumoMap.set(r.barbeiro_id, cur);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Trimmu";
  workbook.created = new Date();

  const NAVY = "FF14213D";
  const NAVY_SOFT = "FF1D2E54";
  const GOLD_BG = "FFF6EFE0";
  const GOLD_INK = "FFD4AF6A";
  const ZEBRA = "FFF5F7FB";
  const BORDER_COLOR = "FFD6DFEC";

  // ============================================================
  // Aba 1: Resumo por Barbeiro
  // ============================================================
  const wsResumo = workbook.addWorksheet("Resumo por Barbeiro", {
    views: [{ showGridLines: true }],
  });

  wsResumo.columns = [
    { key: "nome", width: 28 },
    { key: "qtd", width: 14 },
    { key: "servicos", width: 18 },
    { key: "extras", width: 18 },
    { key: "total", width: 20 },
    { key: "comServ", width: 20 },
    { key: "comExt", width: 20 },
    { key: "comTotal", width: 20 },
  ];

  // Banner título
  wsResumo.mergeCells("A1:H1");
  const titleCell = wsResumo.getCell("A1");
  titleCell.value = `TRIMU. — Relatório de Comissões | ${ctx.barbearia.nome}`;
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: GOLD_INK } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsResumo.getRow(1).height = 34;

  wsResumo.mergeCells("A2:H2");
  const subCell = wsResumo.getCell("A2");
  subCell.value = `Período: ${formatDateBR(inicio)} até ${formatDateBR(fim)}  ·  Gerado em ${dateFmt.format(new Date())}`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FFCBD5E1" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_SOFT } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsResumo.getRow(2).height = 20;

  wsResumo.addRow([]);

  const headerRow = wsResumo.addRow([
    "Barbeiro",
    "Atendimentos",
    "Serviços",
    "Extras / Prod.",
    "Faturamento Total",
    "Comissão Serviços",
    "Comissão Extras",
    "Total a Pagar",
  ]);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      bottom: { style: "medium", color: { argb: GOLD_INK } },
    };
  });
  headerRow.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };

  const resumoList = Array.from(resumoMap.values()).sort(
    (a, b) => b.comTotal - a.comTotal
  );

  resumoList.forEach((item, idx) => {
    const row = wsResumo.addRow([
      item.nome,
      item.qtd,
      item.servicos,
      item.extras,
      item.total,
      item.comServ,
      item.comExt,
      item.comTotal,
    ]);
    row.height = 22;
    const bg = idx % 2 === 1 ? ZEBRA : "FFFFFFFF";
    row.eachCell((cell, col) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: col === 1 || col === 8,
        color: { argb: col === 8 ? "FF7A581F" : "FF101C32" },
      };
      cell.border = {
        bottom: { style: "thin", color: { argb: BORDER_COLOR } },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: col === 1 ? "left" : col === 2 ? "center" : "right",
        indent: col === 1 ? 1 : 0,
      };
      if (col >= 3) {
        cell.numFmt = BRL_FMT;
      }
    });
  });

  if (resumoList.length > 0) {
    const firstDataRow = 5;
    const lastDataRow = 4 + resumoList.length;
    const totalRow = wsResumo.addRow([
      "TOTAL GERAL",
      { formula: `SUM(B${firstDataRow}:B${lastDataRow})` },
      { formula: `SUM(C${firstDataRow}:C${lastDataRow})` },
      { formula: `SUM(D${firstDataRow}:D${lastDataRow})` },
      { formula: `SUM(E${firstDataRow}:E${lastDataRow})` },
      { formula: `SUM(F${firstDataRow}:F${lastDataRow})` },
      { formula: `SUM(G${firstDataRow}:G${lastDataRow})` },
      { formula: `SUM(H${firstDataRow}:H${lastDataRow})` },
    ]);
    totalRow.height = 26;
    totalRow.eachCell((cell, col) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GOLD_BG } };
      cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF101C32" } };
      cell.border = {
        top: { style: "medium", color: { argb: "FFA67C37" } },
        bottom: { style: "medium", color: { argb: "FFA67C37" } },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: col === 1 ? "left" : col === 2 ? "center" : "right",
        indent: col === 1 ? 1 : 0,
      };
      if (col >= 3) {
        cell.numFmt = BRL_FMT;
      }
    });
  }

  // ============================================================
  // Aba 2: Detalhamento de Atendimentos
  // ============================================================
  const wsDet = workbook.addWorksheet("Detalhamento", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  wsDet.columns = [
    { header: "Data", key: "data", width: 12 },
    { header: "Hora", key: "hora", width: 9 },
    { header: "Barbeiro", key: "barbeiro", width: 22 },
    { header: "Cliente", key: "cliente", width: 22 },
    { header: "Serviço", key: "servico", width: 26 },
    { header: "Origem", key: "origem", width: 15 },
    { header: "Pagamento", key: "pagamento", width: 14 },
    { header: "Valor Serviço", key: "serv", width: 15 },
    { header: "Extras", key: "ext", width: 13 },
    { header: "Total", key: "tot", width: 14 },
    { header: "% Serv.", key: "pct", width: 10 },
    { header: "Com. Serviço", key: "comServ", width: 15 },
    { header: "Com. Extras", key: "comExt", width: 14 },
    { header: "Comissão Total", key: "comTot", width: 16 },
  ];

  const detHeader = wsDet.getRow(1);
  detHeader.height = 24;
  detHeader.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      bottom: { style: "medium", color: { argb: GOLD_INK } },
    };
  });

  wsDet.autoFilter = "A1:N1";

  (rows ?? []).forEach((r, idx) => {
    const barb = Array.isArray(r.barbeiro) ? r.barbeiro[0] : r.barbeiro;
    const cli = Array.isArray(r.cliente) ? r.cliente[0] : r.cliente;

    const row = wsDet.addRow({
      data: dateFmt.format(new Date(r.inicio)),
      hora: formatTimeInTz(r.inicio, fuso),
      barbeiro: (barb as { nome?: string } | null)?.nome ?? "",
      cliente: (cli as { nome?: string } | null)?.nome ?? "",
      servico: r.servico_nome_snapshot,
      origem: getOrigemLabel(r.origem_cliente as OrigemCliente),
      pagamento: getPagamentoLabel(r.forma_pagamento as FormaPagamento | null),
      serv: r.preco_servico_centavos / 100,
      ext: r.valor_extras_centavos / 100,
      tot: r.valor_total_centavos / 100,
      pct:
        r.comissao_servico_pct_snapshot !== null
          ? Number(r.comissao_servico_pct_snapshot) / 100
          : 0,
      comServ: r.comissao_servico_centavos / 100,
      comExt: r.comissao_extras_centavos / 100,
      comTot: r.comissao_total_centavos / 100,
    });
    row.height = 20;
    const bg = idx % 2 === 1 ? ZEBRA : "FFFFFFFF";
    row.eachCell((cell, col) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: col === 14,
        color: { argb: col === 14 ? "FF7A581F" : "FF101C32" },
      };
      cell.border = {
        bottom: { style: "thin", color: { argb: BORDER_COLOR } },
      };
      if (col === 11) {
        cell.numFmt = "0.##%";
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else if (col >= 8 && col <= 14) {
        cell.numFmt = BRL_FMT;
        cell.alignment = { vertical: "middle", horizontal: "right" };
      } else if (col <= 2) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else {
        cell.alignment = { vertical: "middle", horizontal: "left" };
      }
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `comissoes-${ctx.barbearia.slug}-${inicio}-a-${fim}.xlsx`;

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
