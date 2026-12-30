import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "galerias-barbearias";
const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Selecione uma imagem." }, { status: 400 });
  }

  const ext = ALLOWED_TYPES[file.type];
  if (!ext || file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Use JPG, PNG ou WebP otimizado (máx. 2 MB)." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: serv } = await admin
    .from("servicos")
    .select("id, foto_storage_path")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!serv) {
    return NextResponse.json({ error: "Serviço não encontrado." }, { status: 404 });
  }

  const objectPath = `${ctx.barbearia.id}/servicos/${id}-${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: upErr } = await admin.storage.from(BUCKET).upload(objectPath, buffer, {
    contentType: file.type,
    cacheControl: "31536000",
  });
  if (upErr) {
    return NextResponse.json(
      {
        error: upErr.message.toLowerCase().includes("bucket")
          ? "Execute a migration 0024_galeria_etapa1.sql no SQL Editor do Supabase."
          : "Erro ao enviar imagem.",
      },
      { status: 500 }
    );
  }

  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
  const { error: dbErr } = await admin
    .from("servicos")
    .update({ foto_url: publicUrl, foto_storage_path: objectPath })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (dbErr) {
    await admin.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json(
      { error: "Execute a migration 0024_galeria_etapa1.sql no SQL Editor do Supabase." },
      { status: 500 }
    );
  }

  if (serv.foto_storage_path) {
    await admin.storage.from(BUCKET).remove([serv.foto_storage_path]);
  }

  return NextResponse.json({ foto_url: publicUrl });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: serv } = await admin
    .from("servicos")
    .select("id, foto_storage_path")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!serv) {
    return NextResponse.json({ error: "Serviço não encontrado." }, { status: 404 });
  }

  await admin
    .from("servicos")
    .update({ foto_url: null, foto_storage_path: null })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (serv.foto_storage_path) {
    await admin.storage.from(BUCKET).remove([serv.foto_storage_path]);
  }

  return NextResponse.json({ foto_url: null });
}
