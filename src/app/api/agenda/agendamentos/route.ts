import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { localDateTimeToUtcDate } from "@/lib/slots";
import { generateCancelToken } from "@/lib/tokens";

const manualSchema = z.object({
  barbeiroId: z.string().uuid("Selecione um barbeiro."),
  servicoId: z.string().uuid("Selecione um serviço."),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido."),
  clienteId: z.string().uuid().optional().nullable(),
  clienteNome: z.string().trim().optional().nullable(),
  clienteTelefone: z.string().trim().optional().nullable(),
  semContato: z.boolean().optional().default(false),
  origemCliente: z
    .enum(["instagram", "google", "ads", "porta", "indicacao", "nao_informada"])
    .default("porta"),
  observacoes: z.string().trim().max(240).optional().nullable(),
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
  const barbeiroId =
    ctx.perfil.papel === "dono" ? d.barbeiroId : ctx.barbeiro?.id;

  if (!barbeiroId) {
    return NextResponse.json(
      { error: "Perfil de barbeiro não encontrado." },
      { status: 403 }
    );
  }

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

  const inicioUtc = localDateTimeToUtcDate(
    d.data,
    d.hora,
    ctx.barbearia.fuso_horario
  );
  const { raw: cancelToken, hash: cancelTokenHash } = generateCancelToken();

  const supabase = await createClient();
  const { data: result, error } = await supabase.rpc("criar_agendamento_manual", {
    p_barbeiro_id: barbeiroId,
    p_servico_id: d.servicoId,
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
        { error: "Já existe um atendimento nesse horário para este barbeiro." },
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

  return NextResponse.json(
    { agendamento: result, cancel_token: cancelToken },
    { status: 201 }
  );
}
