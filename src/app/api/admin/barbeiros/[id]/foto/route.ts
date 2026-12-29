import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "fotos-barbeiros";
const MAX_BYTES = 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

async function limparFotosAntigas(
  admin: ReturnType<typeof createAdminClient>,
  folder: string,
  keepPath?: string
) {
  const { data: files, error } = await admin.storage
    .from(BUCKET)
    .list(folder, { limit: 100 });
  if (error || !files || files.length === 0) return;
  const toDelete = files
    .filter((f) => f.name)
    .map((f) => `${folder}/${f.name}`)
    .filter((p) => p !== keepPath);
  if (toDelete.length > 0) {
    await admin.storage.from(BUCKET).remove(toDelete);
  }
}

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
    return NextResponse.json({ error: "Selecione uma foto." }, { status: 400 });
  }

  const ext = ALLOWED_TYPES[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "Use apenas imagens PNG, JPG ou WebP." },
      { status: 400 }
    );
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "A foto deve ter no máximo 1 MB." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: barb } = await admin
    .from("barbeiros")
    .select("id")
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id)
    .maybeSingle();

  if (!barb) {
    return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
  }

  const folder = `${ctx.barbearia.id}/${id}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const objectPath = `${folder}/foto-${Date.now()}.${ext}`;

  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
      cacheControl: "31536000",
    });

  if (uploadError) {
    const msg = uploadError.message.toLowerCase().includes("bucket")
      ? "Execute a migration 0021_prompt8_metas_e_capa.sql no SQL Editor do Supabase."
      : `Erro ao enviar foto: ${uploadError.message}`;
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const { data: pubData } = admin.storage.from(BUCKET).getPublicUrl(objectPath);
  const newUrl = pubData.publicUrl;

  const { error: dbError } = await admin
    .from("barbeiros")
    .update({ foto_url: newUrl })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (dbError) {
    await admin.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  await limparFotosAntigas(admin, folder, objectPath);
  return NextResponse.json({ foto_url: newUrl });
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

  const { error: dbError } = await admin
    .from("barbeiros")
    .update({ foto_url: null })
    .eq("id", id)
    .eq("barbearia_id", ctx.barbearia.id);

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  await limparFotosAntigas(admin, `${ctx.barbearia.id}/${id}`);
  return NextResponse.json({ foto_url: null });
}
