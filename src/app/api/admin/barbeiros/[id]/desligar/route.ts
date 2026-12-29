import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const desligarSchema = z.object({
  data_saida: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
  acoes: z
    .array(
      z.object({
        agendamento_id: z.string().uuid(),
        acao: z.enum(["transferir", "cancelar"]),
        destino_barbeiro_id: z.string().uuid().optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  const admin = createAdminClient();

  const [{ data: barb }, { data: futuros }, { data: destinos }] = await Promise.all([
    admin
      .from("barbeiros")
      .select("id, nome, apelido, ativo, perfil_id, data_saida")
      .eq("id", id)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    admin
      .from("agendamentos")
      .select(
        "id, inicio, fim, servico_nome_snapshot, preco_servico_centavos, cliente:clientes(nome, telefone_whatsapp)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("barbeiro_id", id)
      .eq("status", "agendado")
      .gte("inicio", new Date().toISOString())
      .order("inicio", { ascending: true }),
    admin
      .from("barbeiros")
      .select("id, nome, apelido, cor_agenda")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("ativo", true)
      .neq("id", id)
      .order("ordem", { ascending: true }),
  ]);

  if (!barb) {
    return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
  }

  const agendamentosFuturos = (futuros ?? []).map((a) => {
    const cli = Array.isArray(a.cliente) ? a.cliente[0] : a.cliente;
    return {
      id: a.id,
      inicio: a.inicio,
      fim: a.fim,
      servico_nome: a.servico_nome_snapshot,
      preco_centavos: a.preco_servico_centavos,
      cliente_nome: (cli as { nome?: string } | null)?.nome ?? "Cliente",
      cliente_whatsapp:
        (cli as { telefone_whatsapp?: string } | null)?.telefone_whatsapp ?? "",
    };
  });

  return NextResponse.json({
    barbeiro: barb,
    agendamentosFuturos,
    barbeirosDestino: destinos ?? [],
    fusoHorario: ctx.barbearia.fuso_horario,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = desligarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: barb } = await admin
    .from("barbeiros")
    .select("id, nome, perfil_id, barbearia_id")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!barb) {
    return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
  }

  // Valida destinos pertencentes à mesma barbearia e ativos
  const destinoIds = Array.from(
    new Set(
      parsed.data.acoes
        .filter((a) => a.acao === "transferir" && a.destino_barbeiro_id)
        .map((a) => a.destino_barbeiro_id!)
    )
  );
  if (destinoIds.length > 0) {
    const { data: validDestinos } = await admin
      .from("barbeiros")
      .select("id")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("ativo", true)
      .in("id", destinoIds);
    const validSet = new Set((validDestinos ?? []).map((d) => d.id));
    for (const dId of destinoIds) {
      if (!validSet.has(dId) || dId === id) {
        return NextResponse.json(
          { error: "Um dos barbeiros de destino é inválido ou inativo." },
          { status: 400 }
        );
      }
    }
  }

  // 1) Processa transferências e cancelamentos dos horários futuros
  const transferidos: string[] = [];
  const cancelados: string[] = [];
  const conflitos: { id: string; motivo: string }[] = [];

  for (const item of parsed.data.acoes) {
    if (item.acao === "transferir") {
      if (!item.destino_barbeiro_id) {
        conflitos.push({ id: item.agendamento_id, motivo: "Destino não informado" });
        continue;
      }
      const { error: trErr } = await admin
        .from("agendamentos")
        .update({
          barbeiro_id: item.destino_barbeiro_id,
          remarcado_em: new Date().toISOString(),
        })
        .eq("id", item.agendamento_id)
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("barbeiro_id", id)
        .eq("status", "agendado");

      if (trErr) {
        conflitos.push({
          id: item.agendamento_id,
          motivo:
            trErr.code === "23P01"
              ? "Conflito de horário na agenda do barbeiro de destino"
              : trErr.message,
        });
      } else {
        transferidos.push(item.agendamento_id);
        await admin.from("agendamento_eventos").insert({
          barbearia_id: ctx.barbearia.id,
          agendamento_id: item.agendamento_id,
          tipo: "remarcado",
          ator_tipo: "dono",
          ator_perfil_id: ctx.userId,
          detalhes: {
            motivo: "Transferido na saída do profissional",
            barbeiro_anterior: id,
            barbeiro_novo: item.destino_barbeiro_id,
          },
        });
      }
    } else {
      const { error: canErr } = await admin
        .from("agendamentos")
        .update({
          status: "cancelado",
          cancelado_por: "dono",
          cancelado_em: new Date().toISOString(),
          motivo_cancelamento: "Saída do profissional",
        })
        .eq("id", item.agendamento_id)
        .eq("barbearia_id", ctx.barbearia.id)
        .eq("barbeiro_id", id)
        .eq("status", "agendado");

      if (!canErr) {
        cancelados.push(item.agendamento_id);
        await admin.from("agendamento_eventos").insert({
          barbearia_id: ctx.barbearia.id,
          agendamento_id: item.agendamento_id,
          tipo: "cancelado",
          ator_tipo: "dono",
          ator_perfil_id: ctx.userId,
          detalhes: { motivo: "Saída do profissional" },
        });
      }
    }
  }

  // Se houve conflito em alguma transferência, retorna 409 antes de desativar para o dono resolver
  if (conflitos.length > 0) {
    return NextResponse.json(
      {
        error: `${conflitos.length} horário(s) tiveram conflito na agenda de destino. Ajuste ou cancele esses horários antes de finalizar o desligamento.`,
        conflitos,
        transferidos,
        cancelados,
      },
      { status: 409 }
    );
  }

  // 2) Desativa barbeiro preservando 100% do histórico e comissões
  const { data: updatedBarb, error: updErr } = await admin
    .from("barbeiros")
    .update({
      ativo: false,
      aceita_agendamento_online: false,
      data_saida: parsed.data.data_saida,
    })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .single();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  // 3) Corta o acesso IMEDIATAMENTE (perfis.ativo = false + ban no Supabase Auth)
  if (barb.perfil_id && barb.perfil_id !== ctx.userId) {
    await admin
      .from("perfis")
      .update({ ativo: false })
      .eq("id", barb.perfil_id)
      .eq("barbearia_id", ctx.barbearia.id);

    // Ban longo (100 anos) revoga login/refresh imediatamente; ao reativar removemos com ban_duration: "none"
    await admin.auth.admin.updateUserById(barb.perfil_id, {
      ban_duration: "876000h",
    });
  }

  // 4) Audita em audit_logs
  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "barbeiros",
    entidade_id: id,
    acao: "barbeiro_desligado",
    depois: {
      nome: barb.nome,
      data_saida: parsed.data.data_saida,
      transferidos: transferidos.length,
      cancelados: cancelados.length,
    },
    motivo: "Saída do profissional (histórico e comissões preservados)",
  });

  return NextResponse.json({
    ok: true,
    barbeiro: updatedBarb,
    transferidos: transferidos.length,
    cancelados: cancelados.length,
  });
}
