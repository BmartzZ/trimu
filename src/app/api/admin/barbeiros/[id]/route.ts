import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneBR } from "@/lib/phone";
import { atualizarBarbeiroSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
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

  const parsed = atualizarBarbeiroSchema.safeParse({
    ...(typeof body === "object" && body !== null ? body : {}),
    id,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const admin = createAdminClient();

  // Verifica estritamente pertencimento à mesma barbearia
  const { data: atual } = await admin
    .from("barbeiros")
    .select("id, perfil_id, barbearia_id")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!atual) {
    return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
  }

  const { data: updated, error: updError } = await admin
    .from("barbeiros")
    .update({
      nome: data.nome,
      apelido: data.apelido || null,
      telefone_whatsapp: data.telefone_whatsapp
        ? normalizePhoneBR(data.telefone_whatsapp)
        : null,
      cor_agenda: data.cor_agenda,
      comissao_servico_pct: data.comissao_servico_pct,
      comissao_extra_pct: data.comissao_extra_pct,
      aceita_agendamento_online: data.aceita_agendamento_online,
      ativo: data.ativo,
    })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .single();

  if (updError) {
    return NextResponse.json({ error: updError.message }, { status: 500 });
  }

  // Sincroniza status ativo e nome no perfil vinculado (e nunca desativa o próprio dono acidentalmente)
  if (atual.perfil_id && atual.perfil_id !== ctx.userId) {
    await admin
      .from("perfis")
      .update({ nome: data.nome, ativo: data.ativo })
      .eq("id", atual.perfil_id)
      .eq("barbearia_id", ctx.barbearia.id);

    if (data.nova_senha) {
      const { error: passErr } = await admin.auth.admin.updateUserById(
        atual.perfil_id,
        { password: data.nova_senha }
      );
      if (passErr) {
        return NextResponse.json(
          { error: `Dados salvos, mas falhou ao trocar senha: ${passErr.message}` },
          { status: 500 }
        );
      }
    }
  }

  return NextResponse.json({ barbeiro: updated });
}
