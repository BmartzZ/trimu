import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM.");

const createExcecaoSchema = z
  .object({
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
    tipo: z.enum(["fechado", "aberto_especial"]),
    hora_inicio: timeHHMM.nullable().optional(),
    hora_fim: timeHHMM.nullable().optional(),
    motivo: z.string().trim().max(160).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.tipo === "aberto_especial") {
      if (!val.hora_inicio || !val.hora_fim) {
        ctx.addIssue({
          code: "custom",
          path: ["hora_inicio"],
          message: "Informe início e fim para abertura especial.",
        });
      } else if (val.hora_inicio >= val.hora_fim) {
        ctx.addIssue({
          code: "custom",
          path: ["hora_fim"],
          message: "O horário de fechamento deve ser depois da abertura.",
        });
      }
    }
  });

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("excecoes_calendario")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("data", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ excecoes: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = createExcecaoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();

  // Upsert manual por (barbearia_id, data) para facilitar edição da exceção daquele dia
  const { data: existing } = await supabase
    .from("excecoes_calendario")
    .select("id")
    .eq("barbearia_id", ctx.barbearia.id)
    .eq("data", d.data)
    .maybeSingle();

  const payload = {
    barbearia_id: ctx.barbearia.id,
    data: d.data,
    tipo: d.tipo,
    hora_inicio: d.tipo === "aberto_especial" ? d.hora_inicio : null,
    hora_fim: d.tipo === "aberto_especial" ? d.hora_fim : null,
    motivo: d.motivo?.trim() || null,
  };

  const query = existing
    ? supabase
        .from("excecoes_calendario")
        .update(payload)
        .eq("id", existing.id)
        .eq("barbearia_id", ctx.barbearia.id)
        .select("*")
        .single()
    : supabase
        .from("excecoes_calendario")
        .insert(payload)
        .select("*")
        .single();

  const { data: saved, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ excecao: saved }, { status: existing ? 200 : 201 });
}

export async function DELETE(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("excecoes_calendario")
    .delete()
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
