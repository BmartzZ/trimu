import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneBR } from "@/lib/phone";
import { localDateTimeToUtcDate } from "@/lib/slots";
import { generateCancelToken } from "@/lib/tokens";
import {
  calcularResumoMultiServicos,
  type ServicoBasico,
  type VinculoBarbeiroServico,
} from "@/lib/scheduling-rules";

const manualSchema = z
  .object({
    barbeiroId: z.string().uuid("Selecione um barbeiro."),
    servicoId: z.string().uuid().optional(),
    servicoIds: z.array(z.string().uuid()).min(1).max(10).optional(),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido."),
    clienteId: z.string().uuid().optional().nullable(),
    clienteNome: z.string().trim().optional().nullable(),
    clienteTelefone: z.string().trim().optional().nullable(),
    semContato: z.boolean().optional().default(false),
    permitirSobreposto: z.boolean().optional().default(false),
    origemCliente: z
      .enum(["instagram", "google", "ads", "porta", "indicacao", "nao_informada"])
      .default("porta"),
    observacoes: z.string().trim().max(240).optional().nullable(),
  })
  .refine((d) => Boolean(d.servicoIds?.length || d.servicoId), {
    message: "Selecione pelo menos um serviço.",
  });

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = manualSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const isDono = ctx.perfil.papel === "dono";
  const barbeiroId = isDono ? d.barbeiroId : ctx.barbeiro?.id;

  if (!barbeiroId) {
    return NextResponse.json(
      { error: "Perfil de barbeiro não encontrado." },
      { status: 403 }
    );
  }

  const servicoIds = Array.from(
    new Set(d.servicoIds && d.servicoIds.length > 0 ? d.servicoIds : [d.servicoId!])
  );

  let phoneNorm: string | null = null;
  if (!d.clienteId) {
    if (!d.clienteNome || d.clienteNome.trim().length < 2) {
      return NextResponse.json(
        { error: "Selecione um cliente existente ou informe o nome." },
        { status: 400 }
      );
    }
    if (!d.semContato) {
      phoneNorm = d.clienteTelefone ? normalizePhoneBR(d.clienteTelefone) : "";
      if (!/^[0-9]{10,15}$/.test(phoneNorm)) {
        return NextResponse.json(
          {
            error:
              "Informe um WhatsApp válido (10 a 15 dígitos) ou marque 'Cliente sem contato'.",
          },
          { status: 400 }
        );
      }
    }
  }

  const admin = createAdminClient();
  const [{ data: servicosData }, vinculosRes] = await Promise.all([
    admin
      .from("servicos")
      .select("id, nome, duracao_min, preco_centavos")
      .in("id", servicoIds)
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true),
    admin
      .from("barbeiro_servicos")
      .select("barbeiro_id, servico_id, habilitado, duracao_min_custom")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("barbeiro_id", barbeiroId),
  ]);

  const servicosRaw = (servicosData ?? []) as ServicoBasico[];
  if (servicosRaw.length !== servicoIds.length) {
    return NextResponse.json({ error: "Serviço inválido." }, { status: 400 });
  }
  const servicosOrdenados = servicoIds
    .map((id) => servicosRaw.find((s) => s.id === id)!)
    .filter(Boolean);
  const vinculos = (vinculosRes.error ? [] : (vinculosRes.data ?? [])) as VinculoBarbeiroServico[];

  const resumo = calcularResumoMultiServicos({
    servicos: servicosOrdenados,
    barbeiroId,
    vinculos,
  });

  const inicioUtc = localDateTimeToUtcDate(
    d.data,
    d.hora,
    ctx.barbearia.fuso_horario
  );
  const fimUtc = new Date(inicioUtc.getTime() + resumo.duracaoTotalMin * 60_000);
  const { raw: cancelToken, hash: cancelTokenHash } = generateCancelToken();

  // B8: Somente dono pode criar encaixe sobreposto (após confirmação explícita no modal)
  if (d.permitirSobreposto && isDono) {
    let clienteId = d.clienteId ?? null;
    if (!clienteId) {
      const { data: novoCli, error: cliErr } = await admin
        .from("clientes")
        .insert({
          barbearia_id: ctx.barbearia.id,
          nome: d.clienteNome!.trim(),
          telefone_whatsapp: d.semContato ? "" : (d.clienteTelefone ?? ""),
          telefone_normalizado: d.semContato ? null : phoneNorm,
          origem_inicial: d.origemCliente,
          sem_contato: d.semContato,
        })
        .select("id")
        .single<{ id: string }>();
      if (cliErr || !novoCli) {
        return NextResponse.json(
          { error: "Não foi possível cadastrar o cliente para o encaixe." },
          { status: 400 }
        );
      }
      clienteId = novoCli.id;
    }

    const { data: inserted, error: insErr } = await admin
      .from("agendamentos")
      .insert({
        barbearia_id: ctx.barbearia.id,
        barbeiro_id: barbeiroId,
        cliente_id: clienteId,
        servico_id: servicosOrdenados[0].id,
        servico_nome_snapshot: resumo.nomeCombinado,
        preco_servico_centavos: resumo.precoTotalCentavos,
        valor_tabela: Number((resumo.precoTotalCentavos / 100).toFixed(2)),
        valor_pago: Number((resumo.precoTotalCentavos / 100).toFixed(2)),
        valor_total_centavos: resumo.precoTotalCentavos,
        duracao_min: resumo.duracaoTotalMin,
        inicio: inicioUtc.toISOString(),
        fim: fimUtc.toISOString(),
        status: "agendado",
        canal_agendamento: "manual",
        origem_cliente: d.origemCliente,
        token_cancelamento_hash: cancelTokenHash,
        observacoes: d.observacoes ?? null,
        sobreposto_permitido: true,
        servicos_ids_json: servicoIds,
      })
      .select("id, inicio, fim, servico_nome_snapshot, preco_servico_centavos, duracao_min")
      .single();

    if (insErr) {
      const msg = insErr.message ?? "";
      if (msg.includes("sobreposto_permitido")) {
        return NextResponse.json(
          {
            error:
              "Execute a migration 0022_prompt9_agenda_e_publico.sql no SQL Editor do Supabase.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json(
        { error: "Não foi possível salvar o encaixe sobreposto." },
        { status: 400 }
      );
    }

    await admin.from("audit_logs").insert({
      barbearia_id: ctx.barbearia.id,
      usuario_id: ctx.perfil.id,
      usuario_nome_snapshot: ctx.perfil.nome,
      entidade: "agendamentos",
      entidade_id: inserted.id,
      acao: "encaixe_sobreposto",
      depois: {
        inicio: inicioUtc.toISOString(),
        fim: fimUtc.toISOString(),
        barbeiro_id: barbeiroId,
        servicos: resumo.nomeCombinado,
        sobreposto_permitido: true,
      },
      motivo: "Encaixe sobreposto confirmado pelo dono na agenda interna",
    });

    return NextResponse.json(
      { agendamento: inserted, cancel_token: cancelToken },
      { status: 201 }
    );
  }

  const supabase = await createClient();
  const { data: result, error } = await supabase.rpc("criar_agendamento_manual", {
    p_barbeiro_id: barbeiroId,
    p_servico_id: servicosOrdenados[0].id,
    p_inicio: inicioUtc.toISOString(),
    p_cliente_id: d.clienteId ?? null,
    p_cliente_nome: d.clienteNome ?? null,
    p_cliente_telefone_raw: d.semContato ? "" : (d.clienteTelefone ?? null),
    p_cliente_telefone_norm: d.semContato ? null : phoneNorm,
    p_origem_cliente: d.origemCliente,
    p_token_cancelamento_hash: cancelTokenHash,
    p_observacoes: d.observacoes ?? null,
    p_sem_contato: d.semContato,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("HORARIO_OCUPADO")) {
      return NextResponse.json(
        {
          error: isDono
            ? "Já existe um atendimento nesse horário para este barbeiro. Deseja confirmar encaixe sobreposto?"
            : "Já existe um atendimento nesse horário para este barbeiro.",
          code: "HORARIO_OCUPADO",
          podeSobrepor: isDono,
        },
        { status: 409 }
      );
    }
    if (msg.includes("criar_agendamento_manual")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0015_onda1_quickwins.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível salvar o encaixe." },
      { status: 400 }
    );
  }

  const created = result as Record<string, unknown>;
  const precisaAtualizar =
    servicosOrdenados.length > 1 ||
    resumo.duracaoTotalMin !== servicosOrdenados[0].duracao_min;

  if (precisaAtualizar && created?.id) {
    const { error: updErr } = await admin
      .from("agendamentos")
      .update({
        servico_nome_snapshot: resumo.nomeCombinado,
        preco_servico_centavos: resumo.precoTotalCentavos,
        valor_tabela: Number((resumo.precoTotalCentavos / 100).toFixed(2)),
        valor_pago: Number((resumo.precoTotalCentavos / 100).toFixed(2)),
        valor_total_centavos: resumo.precoTotalCentavos,
        duracao_min: resumo.duracaoTotalMin,
        fim: fimUtc.toISOString(),
        servicos_ids_json: servicoIds,
      })
      .eq("id", String(created.id))
      .eq("barbearia_id", ctx.barbearia.id);

    if (updErr && (updErr.code === "23P01" || updErr.message.includes("sem_conflito"))) {
      await admin
        .from("agendamentos")
        .delete()
        .eq("id", String(created.id))
        .eq("barbearia_id", ctx.barbearia.id);
      return NextResponse.json(
        {
          error: isDono
            ? "A duração total destes serviços sobrepõe outro atendimento. Deseja confirmar encaixe sobreposto?"
            : "A duração total destes serviços sobrepõe outro atendimento.",
          code: "HORARIO_OCUPADO",
          podeSobrepor: isDono,
        },
        { status: 409 }
      );
    }
  }

  return NextResponse.json(
    { agendamento: result, cancel_token: cancelToken },
    { status: 201 }
  );
}
