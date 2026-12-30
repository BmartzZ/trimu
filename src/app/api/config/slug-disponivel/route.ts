import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { slugSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawSlug = String(searchParams.get("slug") ?? "").trim().toLowerCase();

  const parsed = slugSchema.safeParse(rawSlug);
  if (!parsed.success) {
    return NextResponse.json({
      disponivel: false,
      valido: false,
      error: parsed.error.issues[0]?.message ?? "Endereço inválido.",
    });
  }

  const slug = parsed.data;
  if (slug === ctx.barbearia.slug) {
    return NextResponse.json({
      disponivel: true,
      valido: true,
      atual: true,
    });
  }

  const admin = createAdminClient();
  const { data: existente } = await admin
    .from("barbearias")
    .select("id")
    .eq("slug", slug)
    .neq("id", ctx.barbearia.id)
    .maybeSingle();

  if (existente) {
    return NextResponse.json({
      disponivel: false,
      valido: true,
      error: "Este link já está em uso por outra barbearia. Escolha outro.",
    });
  }

  return NextResponse.json({
    disponivel: true,
    valido: true,
    atual: false,
  });
}
