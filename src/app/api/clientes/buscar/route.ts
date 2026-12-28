import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { onlyDigits } from "@/lib/phone";

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();

  if (q.length < 2) {
    return NextResponse.json({ clientes: [] });
  }

  const digits = onlyDigits(q);
  const safeName = q.replace(/[%_,]/g, "");

  const supabase = await createClient();
  let query = supabase
    .from("clientes")
    .select("id, nome, telefone_whatsapp, origem_inicial")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("nome", { ascending: true })
    .limit(8);

  if (digits.length >= 3) {
    query = query.or(
      `telefone_normalizado.ilike.%${digits}%,nome.ilike.%${safeName}%`
    );
  } else {
    query = query.ilike("nome", `%${safeName}%`);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ clientes: data ?? [] });
}
