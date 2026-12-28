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

function csvCell(raw: string | number | null | undefined): string {
  let s = String(raw ?? "");
  // Previne formula injection no Excel/Sheets
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(";") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function centavosToCSV(c: number): string {
  return (c / 100).toFixed(2).replace(".", ",");
}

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
      "inicio, servico_nome_snapshot, preco_servico_centavos, valor_extras_centavos, valor_total_centavos, comissao_servico_pct_snapshot, comissao_servico_centavos, comissao_extras_centavos, comissao_total_centavos, forma_pagamento, origem_cliente, barbeiro:barbeiros(nome), cliente:clientes(nome)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso)
    .order("inicio", { ascending: true });

  const header = [
    "Data",
    "Hora",
    "Barbeiro",
    "Cliente",
    "Serviço",
    "Origem",
    "Pagamento",
    "Valor Serviço (R$)",
    "Extras (R$)",
    "Total (R$)",
    "% Serviço",
    "Comissão Serviço (R$)",
    "Comissão Extras (R$)",
    "Comissão Total (R$)",
  ].join(";");

  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const lines = (rows ?? []).map((r) => {
    const barb = Array.isArray(r.barbeiro) ? r.barbeiro[0] : r.barbeiro;
    const cli = Array.isArray(r.cliente) ? r.cliente[0] : r.cliente;
    return [
      csvCell(dateFmt.format(new Date(r.inicio))),
      csvCell(formatTimeInTz(r.inicio, fuso)),
      csvCell((barb as { nome?: string } | null)?.nome ?? ""),
      csvCell((cli as { nome?: string } | null)?.nome ?? ""),
      csvCell(r.servico_nome_snapshot),
      csvCell(getOrigemLabel(r.origem_cliente as OrigemCliente)),
      csvCell(getPagamentoLabel(r.forma_pagamento as FormaPagamento | null)),
      csvCell(centavosToCSV(r.preco_servico_centavos)),
      csvCell(centavosToCSV(r.valor_extras_centavos)),
      csvCell(centavosToCSV(r.valor_total_centavos)),
      csvCell(r.comissao_servico_pct_snapshot ?? ""),
      csvCell(centavosToCSV(r.comissao_servico_centavos)),
      csvCell(centavosToCSV(r.comissao_extras_centavos)),
      csvCell(centavosToCSV(r.comissao_total_centavos)),
    ].join(";");
  });

  // BOM UTF-8 para abrir corretamente com acentos no Excel BR
  const csv = `\uFEFF${[header, ...lines].join("\r\n")}`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="comissoes-${ctx.barbearia.slug}-${inicio}-a-${fim}.csv"`,
    },
  });
}
