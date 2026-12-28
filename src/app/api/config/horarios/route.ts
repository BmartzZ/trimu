import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  horarioBarbeariaItemSchema,
  horarioBarbeiroItemSchema,
} from "@/lib/validation/schemas";

const putSchema = z.discriminatedUnion("escopo", [
  z.object({
    escopo: z.literal("barbearia"),
    dias: z.array(horarioBarbeariaItemSchema).length(7),
    sync_almoco_equipe: z.boolean().optional(),
  }),
  z.object({
    escopo: z.literal("barbeiro"),
    barbeiro_id: z.string().uuid(),
    dias: z.array(horarioBarbeiroItemSchema).length(7),
  }),
]);

export async function PUT(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Horários inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  if (parsed.data.escopo === "barbearia") {
    const rows = parsed.data.dias.map((d) => ({
      barbearia_id: ctx.barbearia.id,
      dia_semana: d.dia_semana,
      aberto: d.aberto,
      hora_abertura: d.aberto ? d.hora_abertura : null,
      hora_fechamento: d.aberto ? d.hora_fechamento : null,
      intervalo_inicio: d.aberto ? d.intervalo_inicio : null,
      intervalo_fim: d.aberto ? d.intervalo_fim : null,
      janta_inicio: d.aberto ? d.janta_inicio : null,
      janta_fim: d.aberto ? d.janta_fim : null,
    }));

    const { error } = await supabase
      .from("horarios_barbearia")
      .upsert(rows, { onConflict: "barbearia_id,dia_semana" });

    if (error) {
      const msg = error.message.includes("janta_inicio")
        ? "Execute a migration 0003_horarios_janta.sql no SQL Editor do Supabase para salvar o horário de janta."
        : error.message;
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    // Opcional: aplica o almoço da loja aos barbeiros já cadastrados da MESMA barbearia
    if (parsed.data.sync_almoco_equipe) {
      const { data: hbRows } = await supabase
        .from("horarios_barbeiro")
        .select("id, dia_semana, trabalha, hora_inicio, hora_fim")
        .eq("barbearia_id", ctx.barbearia.id);

      const lojaByDay = new Map(rows.map((r) => [r.dia_semana, r]));
      const updates = (hbRows ?? []).map((hb) => {
        const lojaDia = lojaByDay.get(hb.dia_semana);
        let almIni: string | null = null;
        let almFim: string | null = null;
        if (
          hb.trabalha &&
          lojaDia?.aberto &&
          lojaDia.intervalo_inicio &&
          lojaDia.intervalo_fim &&
          hb.hora_inicio &&
          hb.hora_fim
        ) {
          const bStart = String(hb.hora_inicio).slice(0, 5);
          const bEnd = String(hb.hora_fim).slice(0, 5);
          const lStart = String(lojaDia.intervalo_inicio).slice(0, 5);
          const lEnd = String(lojaDia.intervalo_fim).slice(0, 5);
          if (lStart > bStart && lEnd < bEnd) {
            almIni = lStart;
            almFim = lEnd;
          }
        }
        return supabase
          .from("horarios_barbeiro")
          .update({ almoco_inicio: almIni, almoco_fim: almFim })
          .eq("id", hb.id)
          .eq("barbearia_id", ctx.barbearia.id);
      });
      await Promise.all(updates);
    }

    return NextResponse.json({ ok: true });
  }

  const { barbeiro_id: barbeiroId, dias } = parsed.data;

  // Valida que o barbeiro pertence à mesma barbearia
  const { data: barb } = await supabase
    .from("barbeiros")
    .select("id")
    .eq("id", barbeiroId)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!barb) {
    return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
  }

  const rows = dias.map((d) => ({
    barbearia_id: ctx.barbearia.id,
    barbeiro_id: barbeiroId,
    dia_semana: d.dia_semana,
    trabalha: d.trabalha,
    hora_inicio: d.trabalha ? d.hora_inicio : null,
    hora_fim: d.trabalha ? d.hora_fim : null,
    almoco_inicio: d.trabalha ? d.almoco_inicio : null,
    almoco_fim: d.trabalha ? d.almoco_fim : null,
    janta_inicio: d.trabalha ? d.janta_inicio : null,
    janta_fim: d.trabalha ? d.janta_fim : null,
  }));

  const { error } = await supabase
    .from("horarios_barbeiro")
    .upsert(rows, { onConflict: "barbeiro_id,dia_semana" });

  if (error) {
    const msg = error.message.includes("janta_inicio")
      ? "Execute a migration 0003_horarios_janta.sql no SQL Editor do Supabase para salvar o horário de janta."
      : error.message;
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
