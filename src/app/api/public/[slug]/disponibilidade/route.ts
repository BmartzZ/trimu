import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  computeAvailableSlotsForBarber,
  computeWorkWindows,
  getDayOfWeekFromDateStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type {
  Barbearia,
  Barbeiro,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  StatusAgendamento,
} from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit({
    key: `disp:${getClientIp(request)}`,
    max: 60,
    windowMs: 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas consultas em sequência. Aguarde um instante." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { slug } = await context.params;
  const { searchParams } = new URL(request.url);
  const servicoId = searchParams.get("servicoId");
  const barbeiroParam = searchParams.get("barbeiroId") || "qualquer";
  const data = searchParams.get("data");

  if (!servicoId || !data || !DATE_RE.test(data)) {
    return NextResponse.json(
      { error: "Informe serviço e data válida." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { data: barbearia } = await admin
    .from("barbearias")
    .select("*")
    .eq("slug", slug.toLowerCase())
    .eq("ativo", true)
    .maybeSingle<Barbearia>();

  if (!barbearia) {
    return NextResponse.json({ error: "Barbearia não encontrada." }, { status: 404 });
  }

  const todayStr = getTodayDateStr(barbearia.fuso_horario);
  if (data < todayStr) {
    return NextResponse.json({ slots: [] });
  }

  const { data: servico } = await admin
    .from("servicos")
    .select("id, duracao_min")
    .eq("id", servicoId)
    .eq("barbearia_id", barbearia.id)
    .eq("tipo", "servico")
    .eq("ativo", true)
    .eq("disponivel_online", true)
    .maybeSingle<{ id: string; duracao_min: number }>();

  if (!servico) {
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 404 });
  }

  let barbQuery = admin
    .from("barbeiros")
    .select("id, nome, apelido")
    .eq("barbearia_id", barbearia.id)
    .eq("ativo", true)
    .eq("aceita_agendamento_online", true)
    .order("ordem", { ascending: true });

  if (barbeiroParam !== "qualquer") {
    barbQuery = barbQuery.eq("id", barbeiroParam);
  }

  const { data: barbeirosData } = await barbQuery;
  const barbeiros = (barbeirosData ?? []) as Pick<Barbeiro, "id" | "nome" | "apelido">[];

  if (barbeiros.length === 0) {
    return NextResponse.json({ slots: [] });
  }

  const dayOfWeek = getDayOfWeekFromDateStr(data);
  const { startIso, endIso } = getUtcRangeForLocalDate(data, barbearia.fuso_horario);
  const barbeiroIds = barbeiros.map((b) => b.id);

  const [{ data: horLoja }, { data: horBarbs }, { data: bloqueios }, { data: ags }, { data: excecaoDia }] =
    await Promise.all([
      admin
        .from("horarios_barbearia")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .eq("dia_semana", dayOfWeek)
        .maybeSingle<HorarioBarbearia>(),
      admin
        .from("horarios_barbeiro")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .eq("dia_semana", dayOfWeek)
        .in("barbeiro_id", barbeiroIds),
      admin
        .from("bloqueios_agenda")
        .select("barbeiro_id, inicio, fim")
        .eq("barbearia_id", barbearia.id)
        .lt("inicio", endIso)
        .gt("fim", startIso),
      admin
        .from("agendamentos")
        .select("barbeiro_id, inicio, fim, status")
        .eq("barbearia_id", barbearia.id)
        .in("barbeiro_id", barbeiroIds)
        .in("status", ["agendado", "concluido"])
        .lt("inicio", endIso)
        .gt("fim", startIso),
      admin
        .from("excecoes_calendario")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .eq("data", data)
        .maybeSingle<ExcecaoCalendario>(),
    ]);

  const horBarbMap = new Map(
    ((horBarbs ?? []) as HorarioBarbeiro[]).map((h) => [h.barbeiro_id, h])
  );

  // Quantidade de agendamentos no dia por barbeiro (p/ distribuir "Qualquer barbeiro")
  const loadByBarber = new Map<string, number>();
  for (const b of barbeiros) loadByBarber.set(b.id, 0);
  for (const a of (ags ?? []) as { barbeiro_id: string }[]) {
    loadByBarber.set(a.barbeiro_id, (loadByBarber.get(a.barbeiro_id) ?? 0) + 1);
  }

  const slotMap = new Map<
    string,
    { hora: string; inicioIso: string; fimIso: string; barbeiroIds: string[] }
  >();

  for (const b of barbeiros) {
    const barbBloqs = ((bloqueios ?? []) as {
      barbeiro_id: string | null;
      inicio: string;
      fim: string;
    }[]).filter((bl) => bl.barbeiro_id === null || bl.barbeiro_id === b.id);

    const barbAgs = ((ags ?? []) as {
      barbeiro_id: string;
      inicio: string;
      fim: string;
      status: StatusAgendamento;
    }[]).filter((a) => a.barbeiro_id === b.id);

    const { windows } = computeWorkWindows({
      dateStr: data,
      timeZone: barbearia.fuso_horario,
      horarioLoja: horLoja ?? undefined,
      horarioBarbeiro: horBarbMap.get(b.id),
      bloqueios: barbBloqs,
      excecao: excecaoDia ?? null,
    });

    const freeSlots = computeAvailableSlotsForBarber({
      dateStr: data,
      timeZone: barbearia.fuso_horario,
      intervaloGradeMin: barbearia.intervalo_grade_min,
      duracaoServicoMin: servico.duracao_min,
      antecedenciaMinimaMin: barbearia.antecedencia_minima_min,
      enforceMinLeadTime: true,
      windows,
      agendamentos: barbAgs,
    });

    for (const s of freeSlots) {
      const existing = slotMap.get(s.inicioIso);
      if (existing) {
        existing.barbeiroIds.push(b.id);
      } else {
        slotMap.set(s.inicioIso, {
          hora: s.hora,
          inicioIso: s.inicioIso,
          fimIso: s.fimIso,
          barbeiroIds: [b.id],
        });
      }
    }
  }

  const slots = Array.from(slotMap.values())
    .sort((a, b) => a.inicioIso.localeCompare(b.inicioIso))
    .map((s) => ({
      ...s,
      barbeiroIds: s.barbeiroIds.sort(
        (idA, idB) => (loadByBarber.get(idA) ?? 0) - (loadByBarber.get(idB) ?? 0)
      ),
    }));

  return NextResponse.json({ slots });
}
