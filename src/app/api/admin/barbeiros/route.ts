import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { criarBarbeiroSchema } from "@/lib/validation/schemas";

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const supabase = await createClient();
  const [{ data: barbeiros, error: barbError }, { data: perfis }] =
    await Promise.all([
      supabase
        .from("barbeiros")
        .select("*")
        .eq("barbearia_id", ctx.barbearia.id)
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("perfis")
        .select("id, email, papel, ativo")
        .eq("barbearia_id", ctx.barbearia.id),
    ]);

  if (barbError) {
    return NextResponse.json({ error: barbError.message }, { status: 500 });
  }

  const perfilById = new Map((perfis ?? []).map((p) => [p.id, p]));
  const result = (barbeiros ?? []).map((b) => ({
    ...b,
    email_login: b.perfil_id ? (perfilById.get(b.perfil_id)?.email ?? null) : null,
  }));

  return NextResponse.json({ barbeiros: result });
}

export async function POST(request: Request) {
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

  const parsed = criarBarbeiroSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const admin = createAdminClient();

  // 1) Cria usuário no Auth (e-mail já confirmado para acesso imediato)
  const { data: authCreated, error: authError } = await admin.auth.admin.createUser({
    email: data.email.toLowerCase(),
    password: data.password,
    email_confirm: true,
    user_metadata: { nome: data.nome },
  });

  if (authError || !authCreated.user) {
    const msg = authError?.message?.toLowerCase().includes("already")
      ? "Já existe uma conta usando este e-mail."
      : authError?.message ?? "Não foi possível criar o login do barbeiro.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const userId = authCreated.user.id;
  let barbeiroId: string | null = null;

  try {
    const { error: perfilError } = await admin.from("perfis").insert({
      id: userId,
      barbearia_id: ctx.barbearia.id,
      nome: data.nome,
      email: data.email.toLowerCase(),
      papel: "barbeiro",
      ativo: true,
    });

    if (perfilError) throw new Error(perfilError.message);

    const { count } = await admin
      .from("barbeiros")
      .select("id", { count: "exact", head: true })
      .eq("barbearia_id", ctx.barbearia.id);

    const { data: barbeiro, error: barbError } = await admin
      .from("barbeiros")
      .insert({
        barbearia_id: ctx.barbearia.id,
        perfil_id: userId,
        nome: data.nome,
        apelido: data.apelido || null,
        telefone_whatsapp: data.telefone_whatsapp
          ? normalizePhoneBR(data.telefone_whatsapp)
          : null,
        cor_agenda: data.cor_agenda,
        comissao_servico_pct: data.comissao_servico_pct,
        comissao_extra_pct: data.comissao_extra_pct,
        minimo_garantido_ativo: Boolean(data.minimo_garantido_ativo),
        minimo_garantido_valor: Number(
          Number(data.minimo_garantido_valor ?? 0).toFixed(2)
        ),
        minimo_garantido_percentual: data.minimo_garantido_percentual ?? null,
        aceita_agendamento_online: data.aceita_agendamento_online,
        ordem: (count ?? 0) + 1,
        ativo: true,
      })
      .select("*")
      .single();

    if (barbError || !barbeiro) {
      throw new Error(barbError?.message ?? "Erro ao cadastrar barbeiro.");
    }

    barbeiroId = barbeiro.id;

    const { error: horError } = await admin.rpc("inicializar_horarios_barbeiro", {
      p_barbearia_id: ctx.barbearia.id,
      p_barbeiro_id: barbeiro.id,
    });

    if (horError) throw new Error(horError.message);

    // Garante que barbeiros novos nunca nasçam com almoço 12:00-13:00 fixo
    // (mesmo antes de rodar a migration 0012): espelha exatamente o almoço da loja (NULL por padrão).
    const { data: lojaHor } = await admin
      .from("horarios_barbearia")
      .select("dia_semana, aberto, intervalo_inicio, intervalo_fim")
      .eq("barbearia_id", ctx.barbearia.id);

    if (lojaHor && lojaHor.length > 0) {
      await Promise.all(
        lojaHor.map((l) =>
          admin
            .from("horarios_barbeiro")
            .update({
              almoco_inicio: l.aberto ? (l.intervalo_inicio ?? null) : null,
              almoco_fim: l.aberto ? (l.intervalo_fim ?? null) : null,
            })
            .eq("barbeiro_id", barbeiro.id)
            .eq("dia_semana", l.dia_semana)
            .eq("barbearia_id", ctx.barbearia.id)
        )
      );
    }

    return NextResponse.json(
      { barbeiro: { ...barbeiro, email_login: data.email.toLowerCase() } },
      { status: 201 }
    );
  } catch (err) {
    if (barbeiroId) {
      await admin.from("barbeiros").delete().eq("id", barbeiroId);
    }
    await admin.from("perfis").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);

    const msg = err instanceof Error ? err.message : "Erro ao criar barbeiro.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
