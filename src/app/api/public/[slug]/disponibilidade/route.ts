import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  addDaysToDateStr,
  computeAvailableSlotsForBarber,
  computeWorkWindows,
  getDayOfWeekFromDateStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import {
  barbeiroHabilitadoParaServicos,
  calcularResumoMultiServicos,
  ordenarCandidatosRodizio,
  type ServicoBasico,
  type VinculoBarbeiroServico,
} from "@/lib/scheduling-rules";
import type {
  Barbearia,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  StatusAgendamento,
} from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface BarbDisponibilidadeRow {
  id: string;
  nome: string;
  apelido: string | null;
  ordem: number;
  ordem_fila_rodizio?: number;
  ultima_atribuicao_rodizio_em?: string | null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit({
    key: `disp:${getClientIp(request)}`,
    max: 90,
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
  const rawServicoIds = searchParams.get("servicoIds") || searchParams.get("servicoId") || "";
  const servicoIds = Array.from(
    new Set(
      rawServicoIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 10);
  const barbeiroParam = searchParams.get("barbeiroId") || "qualquer";
  const data = searchParams.get("data");
  const findFirst = searchParams.get("findFirst") === "1";

  if (servicoIds.length === 0 || (!findFirst && (!data || !DATE_RE.test(data)))) {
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
  const maxDays = Math.min(Math.max(barbearia.antecedencia_maxima_dias, 1), 60);

  const { data: servicosData } = await admin
    .from("servicos")
    .select("id, nome, duracao_min, preco_centavos")
    .in("id", servicoIds)
    .eq("barbearia_id", barbearia.id)
    .eq("tipo", "servico")
    .eq("ativo", true)
    .eq("disponivel_online", true);

  const servicos = (servicosData ?? []) as ServicoBasico[];
  if (servicos.length !== servicoIds.length) {
    return NextResponse.json({ error: "Um ou mais serviços indisponíveis." }, { status: 404 });
  }

  let barbQuery = admin
    .from("barbeiros")
    .select("id, nome, apelido, ordem, ordem_fila_rodizio, ultima_atribuicao_rodizio_em")
    .eq("barbearia_id", barbearia.id)
    .eq("ativo", true)
    .eq("aceita_agendamento_online", true)
    .order("ordem", { ascending: true });

  if (barbeiroParam !== "qualquer") {
    barbQuery = barbQuery.eq("id", barbeiroParam);
  }

  let todosBarbeiros: BarbDisponibilidadeRow[] = [];
  const barbeirosRes = await barbQuery;
  if (
    barbeirosRes.error &&
    (barbeirosRes.error.message ?? "").includes("ordem_fila_rodizio")
  ) {
    let fb = admin
      .from("barbeiros")
      .select("id, nome, apelido, ordem")
      .eq("barbearia_id", barbearia.id)
      .eq("ativo", true)
      .eq("aceita_agendamento_online", true)
      .order("ordem", { ascending: true });
    if (barbeiroParam !== "qualquer") fb = fb.eq("id", barbeiroParam);
    const fbRes = await fb;
    todosBarbeiros = (fbRes.data ?? []) as BarbDisponibilidadeRow[];
  } else {
    todosBarbeiros = (barbeirosRes.data ?? []) as BarbDisponibilidadeRow[];
  }
  if (todosBarbeiros.length === 0) {
    return NextResponse.json({
      slots: [],
      firstAvailableDate: null,
      nextAvailableDate: null,
      closedDates: [],
    });
  }

  const [vinculosRes, cfgRes] = await Promise.all([
    admin
      .from("barbeiro_servicos")
      .select("barbeiro_id, servico_id, habilitado, duracao_min_custom")
      .eq("barbearia_id", barbearia.id),
    admin
      .from("configuracoes_barbearia")
      .select("modo_rodizio")
      .eq("barbearia_id", barbearia.id)
      .maybeSingle(),
  ]);

  const vinculos = (vinculosRes.error ? [] : (vinculosRes.data ?? [])) as VinculoBarbeiroServico[];
  const modoRodizio: "menos_atendimentos" | "fila_ordem" =
    (cfgRes.data as { modo_rodizio?: string } | null)?.modo_rodizio === "fila_ordem"
      ? "fila_ordem"
      : "menos_atendimentos";

  // C2: Filtra somente barbeiros habilitados para TODOS os serviços escolhidos
  const barbeiros = todosBarbeiros.filter((b) =>
    barbeiroHabilitadoParaServicos(b.id, servicoIds, vinculos)
  );

  if (barbeiros.length === 0) {
    return NextResponse.json({
      slots: [],
      firstAvailableDate: null,
      nextAvailableDate: null,
      closedDates: [],
    });
  }

  const barbeiroIds = barbeiros.map((b) => b.id);
  const ordemFilaMap = new Map<string, number>();
  const ultimaAtribMap = new Map<string, string | null>();
  for (const b of barbeiros) {
    ordemFilaMap.set(b.id, b.ordem_fila_rodizio ?? b.ordem ?? 0);
    ultimaAtribMap.set(b.id, b.ultima_atribuicao_rodizio_em ?? null);
  }

  // Função auxiliar para checar slots de um único dia
  async function computeDay(
    dateStr: string,
    horLojasAll: HorarioBarbearia[],
    horBarbsAll: HorarioBarbeiro[],
    excecoesMap: Map<string, ExcecaoCalendario>
  ) {
    const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
    const { startIso, endIso } = getUtcRangeForLocalDate(dateStr, barbearia!.fuso_horario);
    const horLoja = horLojasAll.find((h) => h.dia_semana === dayOfWeek);
    const excecaoDia = excecoesMap.get(dateStr) ?? null;

    const [{ data: bloqueios }, { data: ags }] = await Promise.all([
      admin
        .from("bloqueios_agenda")
        .select("barbeiro_id, inicio, fim")
        .eq("barbearia_id", barbearia!.id)
        .lt("inicio", endIso)
        .gt("fim", startIso),
      admin
        .from("agendamentos")
        .select("barbeiro_id, inicio, fim, status")
        .eq("barbearia_id", barbearia!.id)
        .in("barbeiro_id", barbeiroIds)
        .in("status", ["agendado", "concluido"])
        .lt("inicio", endIso)
        .gt("fim", startIso),
    ]);

    const loadByBarber = new Map<string, number>();
    for (const b of barbeiros) loadByBarber.set(b.id, 0);
    for (const a of (ags ?? []) as { barbeiro_id: string }[]) {
      loadByBarber.set(a.barbeiro_id, (loadByBarber.get(a.barbeiro_id) ?? 0) + 1);
    }

    const slotMap = new Map<
      string,
      { hora: string; inicioIso: string; fimIso: string; barbeiroIds: string[] }
    >();
    let anyWorkWindow = false;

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

      const horBarb = horBarbsAll.find(
        (h) => h.barbeiro_id === b.id && h.dia_semana === dayOfWeek
      );

      const { windows } = computeWorkWindows({
        dateStr,
        timeZone: barbearia!.fuso_horario,
        horarioLoja: horLoja,
        horarioBarbeiro: horBarb,
        bloqueios: barbBloqs,
        excecao: excecaoDia,
      });

      if (windows.length > 0) anyWorkWindow = true;

      // B8 + C6: Duração total somando override por barbeiro
      const resumo = calcularResumoMultiServicos({
        servicos,
        barbeiroId: b.id,
        vinculos,
      });

      const freeSlots = computeAvailableSlotsForBarber({
        dateStr,
        timeZone: barbearia!.fuso_horario,
        intervaloGradeMin: barbearia!.intervalo_grade_min,
        duracaoServicoMin: resumo.duracaoTotalMin,
        antecedenciaMinimaMin: barbearia!.antecedencia_minima_min,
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
        barbeiroIds: ordenarCandidatosRodizio({
          candidateIds: s.barbeiroIds,
          modoRodizio,
          loadMap: loadByBarber,
          ordemFilaMap,
          ultimaAtribuicaoMap: ultimaAtribMap,
        }),
      }));

    return { slots, closed: !anyWorkWindow };
  }

  const endDateWindow = addDaysToDateStr(todayStr, maxDays - 1, barbearia.fuso_horario);
  const [{ data: horLojasData }, { data: horBarbsData }, { data: excecoesData }] =
    await Promise.all([
      admin.from("horarios_barbearia").select("*").eq("barbearia_id", barbearia.id),
      admin
        .from("horarios_barbeiro")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .in("barbeiro_id", barbeiroIds),
      admin
        .from("excecoes_calendario")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .gte("data", todayStr)
        .lte("data", endDateWindow),
    ]);

  const horLojasAll = (horLojasData ?? []) as HorarioBarbearia[];
  const horBarbsAll = (horBarbsData ?? []) as HorarioBarbeiro[];
  const excecoesMap = new Map(
    ((excecoesData ?? []) as ExcecaoCalendario[]).map((e) => [e.data, e])
  );

  // Calcula lista de dias fechados (C7) para exibir "Fechado" na faixa
  const closedDates: string[] = [];
  for (let i = 0; i < maxDays; i++) {
    const dt = addDaysToDateStr(todayStr, i, barbearia.fuso_horario);
    const exc = excecoesMap.get(dt);
    if (exc?.tipo === "fechado") {
      closedDates.push(dt);
      continue;
    }
    if (exc?.tipo === "aberto_especial") continue;
    const dow = getDayOfWeekFromDateStr(dt);
    const horLoja = horLojasAll.find((h) => h.dia_semana === dow);
    if (!horLoja || !horLoja.aberto) {
      closedDates.push(dt);
      continue;
    }
    const anyBarbOpen = barbeiros.some((b) => {
      const hb = horBarbsAll.find((h) => h.barbeiro_id === b.id && h.dia_semana === dow);
      return hb ? hb.trabalha : true;
    });
    if (!anyBarbOpen) closedDates.push(dt);
  }

  // Modo findFirst (C7): encontra automaticamente o 1º dia com vaga real
  if (findFirst) {
    const limitScan = Math.min(maxDays, 21);
    for (let i = 0; i < limitScan; i++) {
      const dt = addDaysToDateStr(todayStr, i, barbearia.fuso_horario);
      if (closedDates.includes(dt)) continue;
      const res = await computeDay(dt, horLojasAll, horBarbsAll, excecoesMap);
      if (res.slots.length > 0) {
        return NextResponse.json({
          firstAvailableDate: dt,
          slots: res.slots,
          closedDates,
          nextAvailableDate: null,
          modoRodizio,
        });
      }
    }
    return NextResponse.json({
      firstAvailableDate: null,
      slots: [],
      closedDates,
      nextAvailableDate: null,
      modoRodizio,
    });
  }

  const targetData = data!;
  if (targetData < todayStr) {
    return NextResponse.json({
      slots: [],
      closedDates,
      nextAvailableDate: null,
      modoRodizio,
    });
  }

  const result = await computeDay(targetData, horLojasAll, horBarbsAll, excecoesMap);

  // C10: se não houver vaga no dia escolhido, sugere o próximo dia real com vaga
  let nextAvailableDate: string | null = null;
  if (result.slots.length === 0) {
    for (let i = 1; i <= 14; i++) {
      const nextDt = addDaysToDateStr(targetData, i, barbearia.fuso_horario);
      if (nextDt > endDateWindow) break;
      if (closedDates.includes(nextDt)) continue;
      const nextRes = await computeDay(nextDt, horLojasAll, horBarbsAll, excecoesMap);
      if (nextRes.slots.length > 0) {
        nextAvailableDate = nextDt;
        break;
      }
    }
  }

  return NextResponse.json({
    slots: result.slots,
    closedDates,
    isClosed: result.closed,
    nextAvailableDate,
    modoRodizio,
  });
}
