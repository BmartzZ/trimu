import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "galerias-barbearias";

const patchSchema = z.object({
  status: z.enum(["pendente", "aprovada", "recusada"]).optional(),
  motivo_recusa: z.string().trim().max(240).nullable().optional(),
  ordem: z.number().int().min(0).max(999).optional(),
  autorizacao_redes: z.boolean().optional(),
  legenda: z.string().trim().max(120).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Apenas o dono pode moderar fotos." }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: atual } = await admin
    .from("galeria_fotos")
    .select("*")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!atual) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }

  const d = parsed.data;
  const updateObj: Record<string, unknown> = {};
  if (d.status !== undefined) {
    updateObj.status = d.status;
    if (d.status === "aprovada") {
      updateObj.aprovado_por = ctx.userId;
      updateObj.aprovado_em = new Date().toISOString();
      updateObj.motivo_recusa = null;
    } else if (d.status === "recusada") {
      updateObj.motivo_recusa = d.motivo_recusa || "Recusada pelo administrador";
    }
  }
  if (d.ordem !== undefined) updateObj.ordem = d.ordem;
  if (d.autorizacao_redes !== undefined) updateObj.autorizacao_redes = d.autorizacao_redes;
  if (d.legenda !== undefined) updateObj.legenda = d.legenda;

  const { data: updated, error } = await admin
    .from("galeria_fotos")
    .update(updateObj)
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: "Não foi possível atualizar a foto." }, { status: 500 });
  }

  const acao =
    d.status === "aprovada"
      ? "galeria_foto_aprovada"
      : d.status === "recusada"
        ? "galeria_foto_recusada"
        : "galeria_foto_atualizada";

  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    usuario_nome_snapshot: ctx.perfil.nome,
    entidade: "galeria_fotos",
    entidade_id: id,
    acao,
    antes: { status: atual.status, ordem: atual.ordem, autorizacao_redes: atual.autorizacao_redes },
    depois: updateObj,
    motivo: d.motivo_recusa ?? (d.status ? `Status alterado para ${d.status}` : "Atualização da foto"),
  });

  return NextResponse.json({ foto: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: atual } = await admin
    .from("galeria_fotos")
    .select("*")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!atual) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }

  const isDono = ctx.perfil.papel === "dono";
  const isOwnerBarber =
    Boolean(ctx.barbeiro?.id) && atual.barbeiro_id === ctx.barbeiro?.id;

  if (!isDono && !isOwnerBarber) {
    return NextResponse.json({ error: "Sem permissão para excluir esta foto." }, { status: 403 });
  }

  const { error } = await admin
    .from("galeria_fotos")
    .delete()
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (error) {
    return NextResponse.json({ error: "Não foi possível excluir a foto." }, { status: 500 });
  }

  const paths = [
    atual.storage_path,
    atual.thumb_storage_path,
    atual.imagem_antes_storage_path,
  ].filter(Boolean) as string[];
  if (paths.length > 0) {
    await admin.storage.from(BUCKET).remove(paths);
  }

  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    usuario_nome_snapshot: ctx.perfil.nome,
    entidade: "galeria_fotos",
    entidade_id: id,
    acao: "galeria_foto_excluida",
    antes: {
      barbeiro_id: atual.barbeiro_id,
      categoria: atual.categoria,
      status: atual.status,
    },
    motivo: "Foto removida da galeria (ou autorização retirada)",
  });

  return NextResponse.json({ ok: true });
}
