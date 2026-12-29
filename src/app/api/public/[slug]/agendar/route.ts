import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneBR } from "@/lib/phone";
import { generateCancelToken } from "@/lib/tokens";
import { getAppUrlFromRequest } from "@/lib/url";
import { sendBookingConfirmationEmail } from "@/lib/email";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import {
  computeAvailableSlotsForBarber,
  computeWorkWindows,
  formatDateShortPt,
  formatTimeInTz,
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

const agendarSchema = z
  .object({
    servicoId: z.string().uuid().optional(),
    servicoIds: z.array(z.string().uuid()).min(1).max(10).optional(),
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
  })
  .refine((d) => Boolean(d.servicoIds?.length || d.servicoId), {
    message: "Selecione pelo menos um serviço.",
  });

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = await checkRateLimitPersistent({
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
  const servicoIds = Array.from(
    new Set(d.servicoIds && d.servicoIds.length > 0 ? d.servicoIds : [d.servicoId!])
  );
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

  const { data: servicosData } = await admin
    .from("servicos")
    .select("id, nome, duracao_min, preco_centavos")
    .in("id", servicoIds)
    .eq("barbearia_id", barbearia.id)
    .eq("tipo", "servico")
    .eq("ativo", true)
    .eq("disponivel_online", true);

  const servicosRaw = (servicosData ?? []) as ServicoBasico[];
  if (servicosRaw.length !== servicoIds.length) {
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 404 });
  }
  const servicosOrdenados = servicoIds
    .map((id) => servicosRaw.find((s) => s.id === id)!)
    .filter(Boolean);

  // Resolve qual barbeiro vai atender (suporta "qualquer" com rodízio justo C3)
  let barbQuery = admin
    .from("barbeiros")
    .select("id, ordem, ordem_fila_rodizio, ultima_atribuicao_rodizio_em")
    .eq("barbearia_id", barbearia.id)
    .eq("ativo", true)
    .eq("aceita_agendamento_online", true)
    .order("ordem", { ascending: true });

  if (d.barbeiroId !== "qualquer") {
    barbQuery = barbQuery.eq("id", d.barbeiroId);
  }

  let barbeirosRows: {
    id: string;
    ordem: number;
    ordem_fila_rodizio?: number;
    ultima_atribuicao_rodizio_em?: string | null;
  }[] = [];
  const barbeirosRes = await barbQuery;
  if (
    barbeirosRes.error &&
    (barbeirosRes.error.message ?? "").includes("ordem_fila_rodizio")
  ) {
    let fb = admin
      .from("barbeiros")
      .select("id, ordem")
      .eq("barbearia_id", barbearia.id)
      .eq("ativo", true)
      .eq("aceita_agendamento_online", true)
      .order("ordem", { ascending: true });
    if (d.barbeiroId !== "qualquer") fb = fb.eq("id", d.barbeiroId);
    const fbRes = await fb;
    barbeirosRows = (fbRes.data ?? []) as typeof barbeirosRows;
  } else {
    barbeirosRows = (barbeirosRes.data ?? []) as typeof barbeirosRows;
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

  // C2: Apenas barbeiros habilitados para TODOS os serviços escolhidos
  const candidateRows = barbeirosRows.filter((b) =>
    barbeiroHabilitadoParaServicos(b.id, servicoIds, vinculos)
  );
  const candidateIds = candidateRows.map((b) => b.id);

  if (candidateIds.length === 0) {
    return NextResponse.json(
      { error: "Nenhum profissional disponível para os serviços escolhidos." },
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
  const ordemFilaMap = new Map<string, number>();
  const ultimaAtribMap = new Map<string, string | null>();
  for (const b of candidateRows) {
    loadMap.set(b.id, 0);
    ordemFilaMap.set(b.id, b.ordem_fila_rodizio ?? b.ordem ?? 0);
    ultimaAtribMap.set(b.id, b.ultima_atribuicao_rodizio_em ?? null);
  }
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

    // B8 + C6: valida slot usando a soma real das durações (com overrides por barbeiro)
    const resumo = calcularResumoMultiServicos({
      servicos: servicosOrdenados,
      barbeiroId: id,
      vinculos,
    });

    const slots = computeAvailableSlotsForBarber({
      dateStr: d.data,
      timeZone: barbearia.fuso_horario,
      intervaloGradeMin: barbearia.intervalo_grade_min,
      duracaoServicoMin: resumo.duracaoTotalMin,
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

  // C3: Ordena candidatos conforme modo_rodizio configurado
  const orderedCandidates = ordenarCandidatosRodizio({
    candidateIds: freeCandidates,
    modoRodizio,
    loadMap,
    ordemFilaMap,
    ultimaAtribuicaoMap: ultimaAtribMap,
  });

  const { raw: cancelToken, hash: cancelTokenHash } = generateCancelToken();

  let rpcResult: Record<string, unknown> | null = null;
  let chosenBarbeiroId: string | null = null;
  let lastErrorMsg = "";

  // Tenta criar no primeiro candidato livre; S9 100% rígida (nunca sobreposto_permitido=true!)
  for (const chosenId of orderedCandidates) {
    const resumo = calcularResumoMultiServicos({
      servicos: servicosOrdenados,
      barbeiroId: chosenId,
      vinculos,
    });

    const { data: resData, error: rpcError } = await admin.rpc(
      "criar_agendamento_publico",
      {
        p_barbearia_id: barbearia.id,
        p_barbeiro_id: chosenId,
        p_servico_id: servicosOrdenados[0].id,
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
      const created = resData as Record<string, unknown>;
      const agId = String(created.id);
      const novoFimIso = new Date(targetMs + resumo.duracaoTotalMin * 60_000).toISOString();

      // C6 + B8: Ajusta nome combinado, preço total, duração total e fim se houver múltiplos serviços ou override
      const precisaAtualizar =
        servicosOrdenados.length > 1 ||
        resumo.duracaoTotalMin !== servicosOrdenados[0].duracao_min;

      if (precisaAtualizar) {
        const { error: updErr } = await admin
          .from("agendamentos")
          .update({
            servico_nome_snapshot: resumo.nomeCombinado,
            preco_servico_centavos: resumo.precoTotalCentavos,
            valor_total_centavos: resumo.precoTotalCentavos,
            duracao_min: resumo.duracaoTotalMin,
            fim: novoFimIso,
            servicos_ids_json: servicoIds,
          })
          .eq("id", agId)
          .eq("barbearia_id", barbearia.id);

        if (updErr) {
          const msg = updErr.message ?? "";
          if (msg.includes("sem_conflito_horario_barbeiro") || updErr.code === "23P01") {
            // Rollback seguro se extensão multi-serviço colidir
            await admin
              .from("agendamentos")
              .delete()
              .eq("id", agId)
              .eq("barbearia_id", barbearia.id);
            lastErrorMsg = "HORARIO_OCUPADO";
            continue;
          }
        } else {
          created.servico_nome = resumo.nomeCombinado;
          created.preco_servico_centavos = resumo.precoTotalCentavos;
          created.duracao_min = resumo.duracaoTotalMin;
        }
      }

      rpcResult = created;
      chosenBarbeiroId = chosenId;
      break;
    }

    lastErrorMsg = rpcError?.message ?? "";
    if (!lastErrorMsg.includes("HORARIO_OCUPADO")) {
      break;
    }
  }

  if (!rpcResult || !chosenBarbeiroId) {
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
    return NextResponse.json(
      { error: "Não foi possível confirmar seu agendamento. Tente novamente." },
      { status: 500 }
    );
  }

  // C3: Registra última atribuição para o rodízio justo quando "Qualquer disponível" foi escolhido
  if (d.barbeiroId === "qualquer") {
    await admin
      .from("barbeiros")
      .update({ ultima_atribuicao_rodizio_em: new Date().toISOString() })
      .eq("id", chosenBarbeiroId)
      .eq("barbearia_id", barbearia.id);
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
