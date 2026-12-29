import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneBR } from "@/lib/phone";
import { generateCancelToken } from "@/lib/tokens";
import { getAppUrlFromRequest } from "@/lib/url";
import { sendBookingConfirmationEmail } from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  computeAvailableSlotsForBarber,
  computeWorkWindows,
  formatDateShortPt,
  formatTimeInTz,
  getDayOfWeekFromDateStr,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import type {
  Barbearia,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  StatusAgendamento,
} from "@/types/database";

const agendarSchema = z.object({
  servicoId: z.string().uuid("Selecione um serviço válido."),
  barbeiroId: z.string().min(1, "Selecione um profissional."),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  inicioIso: z.string().datetime({ message: "Horário inválido." }),
  nome: z.string().trim().min(2, "Informe seu nome."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .optional()
    .or(z.literal("")),
  telefone: z.string().trim().min(10, "Informe um WhatsApp válido com DDD."),
  origem: z
    .enum(["instagram", "google", "ads", "porta", "indicacao", "nao_informada"])
    .default("nao_informada"),
  observacoes: z.string().trim().max(240).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit({
    key: `agendar:${getClientIp(request)}`,
    max: 12,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas em sequência. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { slug } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = agendarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique seus dados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const phoneNorm = normalizePhoneBR(d.telefone);
  if (!/^[0-9]{10,15}$/.test(phoneNorm)) {
    return NextResponse.json(
      { error: "Informe um número de WhatsApp válido com DDD." },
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
  if (d.data < todayStr) {
    return NextResponse.json(
      { error: "Escolha uma data a partir de hoje." },
      { status: 400 }
    );
  }

  const { data: servico } = await admin
    .from("servicos")
    .select("id, duracao_min")
    .eq("id", d.servicoId)
    .eq("barbearia_id", barbearia.id)
    .eq("tipo", "servico")
    .eq("ativo", true)
    .eq("disponivel_online", true)
    .maybeSingle<{ id: string; duracao_min: number }>();

  if (!servico) {
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 404 });
  }

  // Resolve qual barbeiro vai atender (suporta "qualquer" com balanceamento)
  let barbQuery = admin
    .from("barbeiros")
    .select("id")
    .eq("barbearia_id", barbearia.id)
    .eq("ativo", true)
    .eq("aceita_agendamento_online", true)
    .order("ordem", { ascending: true });

  if (d.barbeiroId !== "qualquer") {
    barbQuery = barbQuery.eq("id", d.barbeiroId);
  }

  const { data: barbeirosData } = await barbQuery;
  const candidateIds = (barbeirosData ?? []).map((b) => b.id);
  if (candidateIds.length === 0) {
    return NextResponse.json(
      { error: "Nenhum profissional disponível." },
      { status: 404 }
    );
  }

  const dayOfWeek = getDayOfWeekFromDateStr(d.data);
  const { startIso, endIso } = getUtcRangeForLocalDate(d.data, barbearia.fuso_horario);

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
        .in("barbeiro_id", candidateIds),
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
        .in("barbeiro_id", candidateIds)
        .in("status", ["agendado", "concluido"])
        .lt("inicio", endIso)
        .gt("fim", startIso),
      admin
        .from("excecoes_calendario")
        .select("*")
        .eq("barbearia_id", barbearia.id)
        .eq("data", d.data)
        .maybeSingle<ExcecaoCalendario>(),
    ]);

  const horBarbMap = new Map(
    ((horBarbs ?? []) as HorarioBarbeiro[]).map((h) => [h.barbeiro_id, h])
  );
  const loadMap = new Map<string, number>();
  for (const id of candidateIds) loadMap.set(id, 0);
  for (const a of (ags ?? []) as { barbeiro_id: string }[]) {
    loadMap.set(a.barbeiro_id, (loadMap.get(a.barbeiro_id) ?? 0) + 1);
  }

  const targetMs = new Date(d.inicioIso).getTime();
  const freeCandidates: string[] = [];

  for (const id of candidateIds) {
    const barbBloqs = ((bloqueios ?? []) as {
      barbeiro_id: string | null;
      inicio: string;
      fim: string;
    }[]).filter((bl) => bl.barbeiro_id === null || bl.barbeiro_id === id);

    const barbAgs = ((ags ?? []) as {
      barbeiro_id: string;
      inicio: string;
      fim: string;
      status: StatusAgendamento;
    }[]).filter((a) => a.barbeiro_id === id);

    const { windows } = computeWorkWindows({
      dateStr: d.data,
      timeZone: barbearia.fuso_horario,
      horarioLoja: horLoja ?? undefined,
      horarioBarbeiro: horBarbMap.get(id),
      bloqueios: barbBloqs,
      excecao: excecaoDia ?? null,
    });

    const slots = computeAvailableSlotsForBarber({
      dateStr: d.data,
      timeZone: barbearia.fuso_horario,
      intervaloGradeMin: barbearia.intervalo_grade_min,
      duracaoServicoMin: servico.duracao_min,
      antecedenciaMinimaMin: barbearia.antecedencia_minima_min,
      enforceMinLeadTime: true,
      windows,
      agendamentos: barbAgs,
    });

    if (slots.some((s) => new Date(s.inicioIso).getTime() === targetMs)) {
      freeCandidates.push(id);
    }
  }

  if (freeCandidates.length === 0) {
    return NextResponse.json(
      { error: "Este horário não está mais disponível. Escolha outro horário." },
      { status: 409 }
    );
  }

  // Escolhe o barbeiro com menos agendamentos no dia
  freeCandidates.sort((a, b) => (loadMap.get(a) ?? 0) - (loadMap.get(b) ?? 0));

  const { raw: cancelToken, hash: cancelTokenHash } = generateCancelToken();

  let rpcResult: Record<string, unknown> | null = null;
  let lastErrorMsg = "";

  // Tenta criar no primeiro candidato livre; se der colisão simultânea (23P01), tenta o próximo!
  for (const chosenId of freeCandidates) {
    const { data: resData, error: rpcError } = await admin.rpc(
      "criar_agendamento_publico",
      {
        p_barbearia_id: barbearia.id,
        p_barbeiro_id: chosenId,
        p_servico_id: servico.id,
        p_inicio: new Date(targetMs).toISOString(),
        p_cliente_nome: d.nome,
        p_cliente_telefone_raw: d.telefone,
        p_cliente_telefone_norm: phoneNorm,
        p_origem_cliente: d.origem,
        p_token_cancelamento_hash: cancelTokenHash,
        p_observacoes: d.observacoes ?? null,
        p_cliente_email: d.email ? d.email : null,
      }
    );

    if (!rpcError && resData) {
      rpcResult = resData as Record<string, unknown>;
      break;
    }

    lastErrorMsg = rpcError?.message ?? "";
    if (!lastErrorMsg.includes("HORARIO_OCUPADO")) {
      break;
    }
  }

  if (!rpcResult) {
    if (lastErrorMsg.includes("HORARIO_OCUPADO")) {
      return NextResponse.json(
        { error: "Este horário acabou de ser ocupado. Escolha outro horário." },
        { status: 409 }
      );
    }
    if (lastErrorMsg.includes("LIMITE_AGENDAMENTOS_FUTUROS")) {
      return NextResponse.json(
        {
          error:
            "Você já possui 5 agendamentos futuros ativos nesta barbearia. Cancele um antes de marcar outro.",
        },
        { status: 429 }
      );
    }
    if (lastErrorMsg.includes("criar_agendamento_publico")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0005_cliente_email.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível confirmar seu agendamento. Tente novamente." },
      { status: 500 }
    );
  }

  const appUrl = getAppUrlFromRequest(request);
  const horaLocal = formatTimeInTz(
    String(rpcResult.inicio),
    barbearia.fuso_horario
  );
  const cancelUrl = `${appUrl}/${barbearia.slug}/cancelar/${cancelToken}`;

  const emailRes = d.email
    ? await sendBookingConfirmationEmail({
        to: d.email,
        barbeariaNome: barbearia.nome,
        clienteNome: d.nome,
        servicoNome: String(rpcResult.servico_nome ?? "Atendimento"),
        barbeiroNome: String(rpcResult.barbeiro_nome ?? "Barbeiro"),
        dataLabel: formatDateShortPt(d.data, barbearia.fuso_horario),
        horaLabel: horaLocal,
        precoCentavos: Number(rpcResult.preco_servico_centavos ?? 0),
        cancelUrl,
      })
    : { sent: false };

  return NextResponse.json(
    {
      agendamento: {
        ...rpcResult,
        hora_local: horaLocal,
        data_local: d.data,
        email_enviado: emailRes.sent,
        cancel_token: cancelToken,
        cancel_url: cancelUrl,
        ics_url: `/api/public/ics/${cancelToken}`,
      },
    },
    { status: 201 }
  );
}
