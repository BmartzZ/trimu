import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { localDateTimeToUtcDate } from "@/lib/slots";

const bloqueioSchema = z.object({
  barbeiroId: z.string().uuid().nullable().optional(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  horaInicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inicial inválida."),
  horaFim: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora final inválida."),
  motivo: z.string().trim().min(2, "Informe o motivo do bloqueio.").max(120),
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

  const parsed = bloqueioSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.horaInicio >= d.horaFim) {
    return NextResponse.json(
      { error: "O horário final deve ser depois do inicial." },
      { status: 400 }
    );
  }

  const isDono = ctx.perfil.papel === "dono";
  const targetBarbeiroId = isDono
    ? (d.barbeiroId ?? null)
    : (ctx.barbeiro?.id ?? null);

  if (!isDono && !targetBarbeiroId) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const inicio = localDateTimeToUtcDate(d.data, d.horaInicio, ctx.barbearia.fuso_horario);
  const fim = localDateTimeToUtcDate(d.data, d.horaFim, ctx.barbearia.fuso_horario);

  const supabase = await createClient();
  const { data: bloqueio, error } = await supabase
    .from("bloqueios_agenda")
    .insert({
      barbearia_id: ctx.barbearia.id,
      barbeiro_id: targetBarbeiroId,
      inicio: inicio.toISOString(),
      fim: fim.toISOString(),
      motivo: d.motivo,
      criado_por_perfil_id: ctx.userId,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ bloqueio }, { status: 201 });
}
