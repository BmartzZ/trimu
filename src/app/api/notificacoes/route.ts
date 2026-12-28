import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  addDaysToDateStr,
  getDayOfWeekFromDateStr,
  getMondayOfWeekStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type { CicloPagamento, NotificacaoItem } from "@/types/database";

function isMissingNotificationsSchema(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("notificacoes")
  );
}

/**
 * Gera de forma idempotente (via dedupe_key único) o lembrete de pagamento
 * de comissão 1 dia antes de fechar a semana (sábado) ou o mês (penúltimo dia),
 * mantendo ativo também no próprio dia de fechamento caso ainda haja valores pendentes.
 */
async function ensureCommissionReminder(params: {
  barbeariaId: string;
  perfilId: string;
  isDono: boolean;
  barbeiroId: string | null;
  fuso: string;
  ciclo: CicloPagamento;
}) {
  const { barbeariaId, perfilId, isDono, barbeiroId, fuso, ciclo } = params;
  const today = getTodayDateStr(fuso);

  let deveAvisar = false;
  let periodoInicio = "";
  let periodoFim = "";
  let dedupeKey = "";
  let quandoLabel = "";
  let cicloLabel = "";

  if (ciclo === "semanal") {
    const dow = getDayOfWeekFromDateStr(today); // 0=Dom, 6=Sáb
    if (dow === 6 || dow === 0) {
      deveAvisar = true;
      periodoInicio = getMondayOfWeekStr(today, fuso);
      periodoFim = addDaysToDateStr(periodoInicio, 6, fuso);
      dedupeKey = `comissao:semanal:${periodoInicio}`;
      quandoLabel = dow === 6 ? "amanhã (domingo)" : "hoje (domingo)";
      cicloLabel = "semana";
    }
  } else {
    const [y, m, d] = today.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d === lastDay - 1 || d === lastDay) {
      deveAvisar = true;
      periodoInicio = `${y}-${String(m).padStart(2, "0")}-01`;
      periodoFim = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      dedupeKey = `comissao:mensal:${y}-${String(m).padStart(2, "0")}`;
      quandoLabel = d === lastDay - 1 ? "amanhã" : "hoje";
      cicloLabel = "mês";
    }
  }

  if (!deveAvisar) return;

  const supabase = await createClient();
  const { startIso } = getUtcRangeForLocalDate(periodoInicio, fuso);
  const { endIso } = getUtcRangeForLocalDate(periodoFim, fuso);

  let agQuery = supabase
    .from("agendamentos")
    .select("id", { count: "exact", head: true })
    .eq("barbearia_id", barbeariaId)
    .eq("status", "concluido")
    .gte("inicio", startIso)
    .lt("inicio", endIso);

  if (!isDono && barbeiroId) {
    agQuery = agQuery.eq("barbeiro_id", barbeiroId);
  }

  const { count } = await agQuery;
  if (!count || count === 0) return;

  const admin = createAdminClient();
  const titulo = isDono
    ? `Fechamento de comissão ${quandoLabel}`
    : `Seu fechamento de comissão é ${quandoLabel}`;
  const mensagem = isDono
    ? `O ciclo do ${cicloLabel} fecha ${quandoLabel} e há ${count} atendimento(s) concluído(s) para conferir e pagar.`
    : `O ciclo do ${cicloLabel} fecha ${quandoLabel}. Confira seu extrato (${count} atendimento(s) concluído(s)).`;

  await admin.from("notificacoes").upsert(
    {
      barbearia_id: barbeariaId,
      perfil_id: perfilId,
      tipo: "lembrete_comissao",
      area: "comissoes",
      titulo,
      mensagem,
      href: "/app/comissoes",
      dedupe_key: dedupeKey,
    },
    { onConflict: "perfil_id,dedupe_key", ignoreDuplicates: true }
  );
}

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const supabase = await createClient();
  const ciclo: CicloPagamento =
    ctx.barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal";

  try {
    await ensureCommissionReminder({
      barbeariaId: ctx.barbearia.id,
      perfilId: ctx.userId,
      isDono: ctx.perfil.papel === "dono",
      barbeiroId: ctx.barbeiro?.id ?? null,
      fuso: ctx.barbearia.fuso_horario,
      ciclo,
    });
  } catch {
    // Não bloqueia listagem caso a migration ainda não tenha sido aplicada
  }

  const [listRes, agendaCountRes, comissoesCountRes] = await Promise.all([
    supabase
      .from("notificacoes")
      .select(
        "id, barbearia_id, perfil_id, tipo, area, titulo, mensagem, href, agendamento_id, lida, lida_em, created_at"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("perfil_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("notificacoes")
      .select("id", { count: "exact", head: true })
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("perfil_id", ctx.userId)
      .eq("area", "agenda")
      .eq("lida", false),
    supabase
      .from("notificacoes")
      .select("id", { count: "exact", head: true })
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("perfil_id", ctx.userId)
      .eq("area", "comissoes")
      .eq("lida", false),
  ]);

  if (listRes.error) {
    if (isMissingNotificationsSchema(listRes.error)) {
      return NextResponse.json({
        notificacoes: [],
        counts: { total: 0, agenda: 0, comissoes: 0 },
        cicloPagamento: ciclo,
        migrationPendente: true,
      });
    }
    return NextResponse.json(
      { error: "Erro ao carregar notificações." },
      { status: 500 }
    );
  }

  const agenda = agendaCountRes.count ?? 0;
  const comissoes = comissoesCountRes.count ?? 0;

  return NextResponse.json({
    notificacoes: (listRes.data ?? []) as NotificacaoItem[],
    counts: {
      total: agenda + comissoes,
      agenda,
      comissoes,
    },
    cicloPagamento: ciclo,
    migrationPendente: false,
  });
}

export async function PATCH() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const nowIso = new Date().toISOString();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notificacoes")
    .update({ lida: true, lida_em: nowIso })
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("perfil_id", ctx.userId)
    .eq("lida", false)
    .select("id");

  if (error) {
    if (isMissingNotificationsSchema(error)) {
      return NextResponse.json({ ok: true, lida_em: nowIso, updated: 0 });
    }
    return NextResponse.json(
      { error: "Não foi possível marcar notificações como lidas." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    lida_em: nowIso,
    updated: (data ?? []).length,
  });
}
