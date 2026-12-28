import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "avatares-usuarios";
const MAX_BYTES = 512 * 1024; // 512 KB máximo após otimização 256×256 WebP
const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Remove TODOS os avatares anteriores do próprio usuário (exceto keepPath)
 * para não acumular arquivos órfãos no Supabase Storage.
 */
async function limparAvataresAntigos(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  keepPath?: string
) {
  const { data: files, error } = await admin.storage
    .from(BUCKET)
    .list(userId, { limit: 100 });

  if (error || !files || files.length === 0) return;

  const toDelete = files
    .filter((f) => f.name)
    .map((f) => `${userId}/${f.name}`)
    .filter((fullPath) => fullPath !== keepPath);

  if (toDelete.length > 0) {
    await admin.storage.from(BUCKET).remove(toDelete);
  }
}

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Selecione uma imagem." },
      { status: 400 }
    );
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
      { error: "A foto deve ter no máximo 500 KB após otimização." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const objectPath = `${ctx.userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
      cacheControl: "31536000",
    });

  if (uploadError) {
    const msg = uploadError.message.toLowerCase().includes("bucket")
      ? "Execute a migration 0011_perfil_conta.sql no SQL Editor do Supabase para criar o bucket de fotos de perfil."
      : `Erro ao enviar foto: ${uploadError.message}`;
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const { data: pubData } = admin.storage.from(BUCKET).getPublicUrl(objectPath);
  const newUrl = pubData.publicUrl;

  const { error: dbError } = await admin
    .from("perfis")
    .update({ avatar_url: newUrl })
    .eq("id", ctx.userId);

  if (dbError) {
    await admin.storage.from(BUCKET).remove([objectPath]);
    const msg = dbError.message.toLowerCase().includes("avatar_url")
      ? "Execute a migration 0011_perfil_conta.sql no SQL Editor do Supabase para salvar fotos de perfil."
      : "Não foi possível salvar sua foto de perfil.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  if (ctx.barbeiro) {
    await admin
      .from("barbeiros")
      .update({ foto_url: newUrl })
      .eq("id", ctx.barbeiro.id)
      .eq("perfil_id", ctx.userId)
      .eq("barbearia_id", ctx.barbearia.id);
  }

  await limparAvataresAntigos(admin, ctx.userId, objectPath);

  return NextResponse.json({ avatar_url: newUrl });
}

export async function DELETE() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const admin = createAdminClient();

  const { error: dbError } = await admin
    .from("perfis")
    .update({ avatar_url: null })
    .eq("id", ctx.userId);

  if (dbError && !dbError.message.toLowerCase().includes("avatar_url")) {
    return NextResponse.json(
      { error: "Não foi possível remover a foto agora." },
      { status: 500 }
    );
  }

  if (ctx.barbeiro) {
    await admin
      .from("barbeiros")
      .update({ foto_url: null })
      .eq("id", ctx.barbeiro.id)
      .eq("perfil_id", ctx.userId)
      .eq("barbearia_id", ctx.barbearia.id);
  }

  await limparAvataresAntigos(admin, ctx.userId);

  return NextResponse.json({ avatar_url: null });
}
