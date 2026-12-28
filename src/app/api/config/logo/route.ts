import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "logos-barbearias";
const MAX_BYTES = 512 * 1024; // 512 KB máximo armazenado
const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Remove TODOS os arquivos antigos da pasta da barbearia (exceto keepPath),
 * garantindo que nenhuma logo antiga ou órfã fique ocupando armazenamento.
 */
async function limparLogosAntigas(
  admin: ReturnType<typeof createAdminClient>,
  barbeariaId: string,
  keepPath?: string
) {
  const { data: files, error } = await admin.storage
    .from(BUCKET)
    .list(barbeariaId, { limit: 100 });

  if (error || !files || files.length === 0) return;

  const toDelete = files
    .filter((f) => f.name)
    .map((f) => `${barbeariaId}/${f.name}`)
    .filter((fullPath) => fullPath !== keepPath);

  if (toDelete.length > 0) {
    await admin.storage.from(BUCKET).remove(toDelete);
  }
}

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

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
  if (!ext) {
    return NextResponse.json(
      { error: "Use apenas imagens PNG, JPG ou WebP." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "A logo deve ter no máximo 500 KB após otimização." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const objectPath = `${ctx.barbearia.id}/logo-${Date.now()}.${ext}`;

  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
      cacheControl: "31536000",
    });

  if (uploadError) {
    const msg = uploadError.message.toLowerCase().includes("bucket")
      ? "Execute a migration 0007_logo_barbearia.sql no SQL Editor do Supabase para criar o bucket de logos."
      : `Erro ao enviar imagem: ${uploadError.message}`;
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const { data: pubData } = admin.storage.from(BUCKET).getPublicUrl(objectPath);
  const newUrl = pubData.publicUrl;

  const { error: dbError } = await admin
    .from("barbearias")
    .update({ logo_url: newUrl })
    .eq("id", ctx.barbearia.id);

  if (dbError) {
    await admin.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  // Deleta qualquer logo anterior desta barbearia para liberar espaço imediatamente
  await limparLogosAntigas(admin, ctx.barbearia.id, objectPath);

  return NextResponse.json({ logo_url: newUrl });
}

export async function DELETE() {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const admin = createAdminClient();

  const { error: dbError } = await admin
    .from("barbearias")
    .update({ logo_url: null })
    .eq("id", ctx.barbearia.id);

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  // Remove todos os arquivos de logo desta barbearia do Storage
  await limparLogosAntigas(admin, ctx.barbearia.id);

  return NextResponse.json({ logo_url: null });
}
