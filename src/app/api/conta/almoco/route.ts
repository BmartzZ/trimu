import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeTimeHHMM } from "@/lib/dates";
import { hhmmToMinutes } from "@/lib/slots";
import type { HorarioBarbearia, HorarioBarbeiro } from "@/types/database";

const timeHHMM = z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido (use HH:MM).");

const putAlmocoSchema = z.object({
  dias: z
    .array(
      z.object({
        dia_semana: z.number().int().min(0).max(6),
        almoco_inicio: timeHHMM.nullable(),
        almoco_fim: timeHHMM.nullable(),
      })
    )
    .min(1)
    .max(7),
});

/**
 * GET /api/conta/almoco
 * Retorna os dias de expediente e o horário de almoço individual do próprio barbeiro logado.
 */
export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!ctx.barbeiro) {
    return NextResponse.json(
      { error: "Sua conta não está vinculada a um barbeiro." },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const [{ data: lojaData }, { data: barbData }] = await Promise.all([
    supabase
      .from("horarios_barbearia")
      .select("dia_semana, aberto, hora_abertura, hora_fechamento, intervalo_inicio, intervalo_fim")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("dia_semana", { ascending: true }),
    supabase
      .from("horarios_barbeiro")
      .select("dia_semana, trabalha, hora_inicio, hora_fim, almoco_inicio, almoco_fim")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("barbeiro_id", ctx.barbeiro.id)
      .order("dia_semana", { ascending: true }),
  ]);

  const lojaMap = new Map(
    ((lojaData ?? []) as HorarioBarbearia[]).map((l) => [l.dia_semana, l])
  );
  const barbMap = new Map(
    ((barbData ?? []) as HorarioBarbeiro[]).map((b) => [b.dia_semana, b])
  );

  const dias = [0, 1, 2, 3, 4, 5, 6].map((dow) => {
    const loja = lojaMap.get(dow);
    const barb = barbMap.get(dow);
    const trabalha = Boolean(loja?.aberto) && (barb ? barb.trabalha : true);
    const horaInicio =
      normalizeTimeHHMM(barb?.hora_inicio) ||
      normalizeTimeHHMM(loja?.hora_abertura) ||
      null;
    const horaFim =
      normalizeTimeHHMM(barb?.hora_fim) ||
      normalizeTimeHHMM(loja?.hora_fechamento) ||
      null;
    const almocoInicio = barb
      ? normalizeTimeHHMM(barb.almoco_inicio) || null
      : normalizeTimeHHMM(loja?.intervalo_inicio) || null;
    const almocoFim = barb
      ? normalizeTimeHHMM(barb.almoco_fim) || null
      : normalizeTimeHHMM(loja?.intervalo_fim) || null;

    return {
      dia_semana: dow,
      trabalha,
      hora_inicio: horaInicio,
      hora_fim: horaFim,
      almoco_inicio: almocoInicio,
      almoco_fim: almocoFim,
    };
  });

  return NextResponse.json({ dias });
}

/**
 * PUT /api/conta/almoco
 * Permite ao barbeiro editar SOMENTE o próprio almoco_inicio / almoco_fim.
 * Nunca altera hora_inicio, hora_fim, trabalha, comissão ou outro barbeiro.
 */
export async function PUT(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!ctx.barbeiro) {
    return NextResponse.json(
      { error: "Sua conta não está vinculada a um barbeiro." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = putAlmocoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Horários inválidos." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const [{ data: lojaData }, { data: barbData }] = await Promise.all([
    admin
      .from("horarios_barbearia")
      .select("dia_semana, aberto, hora_abertura, hora_fechamento, intervalo_inicio, intervalo_fim, janta_inicio, janta_fim")
      .eq("barbearia_id", ctx.barbearia.id),
    admin
      .from("horarios_barbeiro")
      .select("*")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("barbeiro_id", ctx.barbeiro.id),
  ]);

  const lojaMap = new Map(
    ((lojaData ?? []) as HorarioBarbearia[]).map((l) => [l.dia_semana, l])
  );
  const barbMap = new Map(
    ((barbData ?? []) as HorarioBarbeiro[]).map((b) => [b.dia_semana, b])
  );

  const upserts: {
    barbearia_id: string;
    barbeiro_id: string;
    dia_semana: number;
    trabalha: boolean;
    hora_inicio: string | null;
    hora_fim: string | null;
    almoco_inicio: string | null;
    almoco_fim: string | null;
    janta_inicio: string | null;
    janta_fim: string | null;
  }[] = [];

  for (const d of parsed.data.dias) {
    const loja = lojaMap.get(d.dia_semana);
    const barb = barbMap.get(d.dia_semana);
    const trabalha = Boolean(loja?.aberto) && (barb ? barb.trabalha : true);
    const expIni = normalizeTimeHHMM(barb?.hora_inicio) || normalizeTimeHHMM(loja?.hora_abertura) || null;
    const expFim = normalizeTimeHHMM(barb?.hora_fim) || normalizeTimeHHMM(loja?.hora_fechamento) || null;
    const jantaIni = barb ? normalizeTimeHHMM(barb.janta_inicio) || null : normalizeTimeHHMM(loja?.janta_inicio) || null;
    const jantaFim = barb ? normalizeTimeHHMM(barb.janta_fim) || null : normalizeTimeHHMM(loja?.janta_fim) || null;

    let almIni: string | null = null;
    let almFim: string | null = null;

    if (trabalha && (d.almoco_inicio || d.almoco_fim)) {
      if (!d.almoco_inicio || !d.almoco_fim) {
        return NextResponse.json(
          { error: "Preencha início e fim do almoço, ou desligue o intervalo." },
          { status: 400 }
        );
      }
      const s = hhmmToMinutes(d.almoco_inicio);
      const e = hhmmToMinutes(d.almoco_fim);
      const ws = hhmmToMinutes(expIni);
      const we = hhmmToMinutes(expFim);
      if (s === null || e === null || e <= s) {
        return NextResponse.json(
          { error: "O fim do almoço deve ser depois do início." },
          { status: 400 }
        );
      }
      if (ws !== null && we !== null && (s <= ws || e >= we)) {
        return NextResponse.json(
          {
            error: `O almoço precisa ficar dentro do seu expediente (${expIni} às ${expFim}).`,
          },
          { status: 400 }
        );
      }
      if (jantaIni && jantaFim) {
        const js = hhmmToMinutes(jantaIni);
        const je = hhmmToMinutes(jantaFim);
        if (js !== null && je !== null && s < je && e > js) {
          return NextResponse.json(
            {
              error: `O almoço não pode cruzar com sua pausa de janta (${jantaIni}–${jantaFim}).`,
            },
            { status: 400 }
          );
        }
      }
      almIni = d.almoco_inicio;
      almFim = d.almoco_fim;
    }

    upserts.push({
      barbearia_id: ctx.barbearia.id,
      barbeiro_id: ctx.barbeiro.id,
      dia_semana: d.dia_semana,
      trabalha: barb ? barb.trabalha : Boolean(loja?.aberto),
      hora_inicio: barb ? barb.hora_inicio : loja?.hora_abertura ?? null,
      hora_fim: barb ? barb.hora_fim : loja?.hora_fechamento ?? null,
      almoco_inicio: almIni,
      almoco_fim: almFim,
      janta_inicio: jantaIni,
      janta_fim: jantaFim,
    });
  }

  const { error: saveErr } = await admin
    .from("horarios_barbeiro")
    .upsert(upserts, { onConflict: "barbeiro_id,dia_semana" });

  if (saveErr) {
    return NextResponse.json(
      { error: "Não foi possível salvar seu horário de almoço." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
