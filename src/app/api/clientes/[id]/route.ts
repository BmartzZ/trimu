import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isInternationalPhone, normalizePhoneBR } from "@/lib/phone";
import type { FormaPagamento, OrigemCliente, StatusAgendamento } from "@/types/database";

const updateSchema = z.object({
  nome: z.string().trim().min(2, "Informe um nome válido.").max(100).optional(),
  telefone_whatsapp: z.string().trim().max(30).optional().or(z.literal("")),
  sem_contato: z.boolean().optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .nullable()
    .optional(),
  origem_inicial: z
    .enum([
      "instagram",
      "google",
      "ads",
      "porta",
      "indicacao",
      "nao_informada",
    ])
    .optional(),
  observacoes: z.string().trim().max(400).nullable().optional(),
  ativo: z.boolean().optional(),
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
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const [{ data: cliente }, { data: histData }] = await Promise.all([
    supabase
      .from("clientes")
      .select(
        "id, nome, email, telefone_whatsapp, sem_contato, ativo, origem_inicial, observacoes, created_at"
      )
      .eq("id", id)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    supabase
      .from("agendamentos")
      .select(
        "id, inicio, servico_nome_snapshot, valor_total_centavos, preco_servico_centavos, status, forma_pagamento, origem_cliente, importado_historico, barbeiro:barbeiros(nome, apelido)"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("cliente_id", id)
      .order("inicio", { ascending: false })
      .limit(30),
  ]);

  if (!cliente) {
    return NextResponse.json(
      { error: "Cliente não encontrado." },
      { status: 404 }
    );
  }

  const historico = (histData ?? []).map((h) => {
    const barb = Array.isArray(h.barbeiro) ? h.barbeiro[0] : h.barbeiro;
    return {
      id: h.id,
      inicio: h.inicio,
      servico_nome: h.servico_nome_snapshot,
      valor_centavos:
        h.status === "concluido"
          ? h.valor_total_centavos
          : h.preco_servico_centavos,
      status: h.status as StatusAgendamento,
      forma_pagamento: (h.forma_pagamento as FormaPagamento | null) ?? null,
      origem_cliente: (h.origem_cliente as OrigemCliente) ?? "nao_informada",
      importado_historico: Boolean((h as { importado_historico?: boolean }).importado_historico),
      barbeiro_nome:
        (barb as { apelido?: string | null; nome?: string } | null)?.apelido ||
        (barb as { nome?: string } | null)?.nome ||
        "—",
    };
  });

  return NextResponse.json({
    cliente: {
      ...cliente,
      email: (cliente.email as string | null) ?? null,
      observacoes: (cliente.observacoes as string | null) ?? null,
    },
    historico,
    fusoHorario: ctx.barbearia.fuso_horario,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os campos." },
      { status: 400 }
    );
  }

  const onlyAtivoToggle =
    parsed.data.ativo !== undefined &&
    parsed.data.nome === undefined &&
    parsed.data.telefone_whatsapp === undefined &&
    parsed.data.origem_inicial === undefined &&
    parsed.data.email === undefined &&
    parsed.data.observacoes === undefined;

  const updateData: Record<string, unknown> = {};
  if (onlyAtivoToggle) {
    updateData.ativo = parsed.data.ativo;
  } else {
    if (!parsed.data.nome || !parsed.data.origem_inicial) {
      return NextResponse.json(
        { error: "Informe nome e origem do cliente." },
        { status: 400 }
      );
    }
    const isSemContato = Boolean(parsed.data.sem_contato);
    let phoneNorm: string | null = null;
    let phoneDisplay = "";
    if (!isSemContato) {
      const rawTel = (parsed.data.telefone_whatsapp ?? "").trim();
      phoneNorm = rawTel ? normalizePhoneBR(rawTel) : "";
      if (!/^[0-9]{10,15}$/.test(phoneNorm)) {
        return NextResponse.json(
          {
            error:
              "Informe um WhatsApp válido (DDD ou +código do país, 10 a 15 dígitos).",
          },
          { status: 400 }
        );
      }
      phoneDisplay = isInternationalPhone(rawTel) ? `+${phoneNorm}` : rawTel;
    }
    updateData.nome = parsed.data.nome;
    updateData.telefone_whatsapp = phoneDisplay;
    updateData.telefone_normalizado = phoneNorm;
    updateData.sem_contato = isSemContato;
    updateData.email = parsed.data.email ? parsed.data.email : null;
    updateData.origem_inicial = parsed.data.origem_inicial;
    updateData.observacoes = parsed.data.observacoes ? parsed.data.observacoes : null;
    if (parsed.data.ativo !== undefined) {
      updateData.ativo = parsed.data.ativo;
    }
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("clientes")
    .select("nome, telefone_whatsapp, origem_inicial, ativo")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  const { data: updated, error } = await supabase
    .from("clientes")
    .update(updateData)
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select(
      "id, nome, email, telefone_whatsapp, ativo, origem_inicial, observacoes"
    )
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Já existe outro cliente cadastrado com este WhatsApp." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível atualizar o cliente." },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Cliente não encontrado." },
      { status: 404 }
    );
  }

  await supabase.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "clientes",
    entidade_id: id,
    acao:
      parsed.data.ativo !== undefined && before && before.ativo !== parsed.data.ativo
        ? parsed.data.ativo
          ? "cliente_reativado"
          : "cliente_arquivado"
        : "cliente_editado",
    antes: before ?? null,
    depois: {
      nome: updated.nome,
      telefone_whatsapp: updated.telefone_whatsapp,
      origem_inicial: updated.origem_inicial,
      ativo: (updated as { ativo?: boolean }).ativo,
    },
    motivo:
      parsed.data.ativo === false
        ? "Cliente arquivado pelo administrador"
        : parsed.data.ativo === true && before?.ativo === false
          ? "Cliente reativado pelo administrador"
          : "Cadastro atualizado",
  });

  return NextResponse.json({ cliente: updated });
}
