import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  GALERIA_CATEGORIAS,
  resolverStatusInicialFoto,
  validarConsentimentoGaleria,
  validarLimiteGaleria,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";

const BUCKET = "galerias-barbearias";
const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function isMissingMigrationError(msg?: string): boolean {
  if (!msg) return false;
  return (
    msg.includes("galeria_fotos") ||
    msg.includes("galeria_ativa") ||
    msg.includes("bucket") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope"); // "minhas" para barbeiro ver só as próprias
  const supabase = await createClient();
  const isDono = ctx.perfil.papel === "dono";

  let fotosQuery = supabase
    .from("galeria_fotos")
    .select("*")
    .eq("barbearia_id", ctx.barbearia.id)
    .order("ordem", { ascending: true })
    .order("created_at", { ascending: false });

  if (!isDono || scope === "minhas") {
    if (!ctx.barbeiro) {
      return NextResponse.json({
        galeriaAtiva: false,
        migrationPendente: false,
        fotos: [],
        barbeiros: [],
      });
    }
    fotosQuery = fotosQuery.eq("barbeiro_id", ctx.barbeiro.id);
  }

  const [fotosRes, cfgRes, barbRes] = await Promise.all([
    fotosQuery,
    supabase
      .from("configuracoes_barbearia")
      .select("galeria_ativa")
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle<{ galeria_ativa: boolean }>(),
    supabase
      .from("barbeiros")
      .select("id, nome, apelido, ativo, foto_url")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("ordem", { ascending: true }),
  ]);

  const migrationPendente =
    isMissingMigrationError(fotosRes.error?.message) ||
    isMissingMigrationError(cfgRes.error?.message);

  return NextResponse.json({
    migrationPendente,
    galeriaAtiva: Boolean(cfgRes.data?.galeria_ativa),
    fotos: fotosRes.error ? [] : (fotosRes.data ?? []),
    barbeiros: barbRes.data ?? [],
    meuBarbeiroId: ctx.barbeiro?.id ?? null,
    isDono,
  });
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

  const isDono = ctx.perfil.papel === "dono";
  const rawBarbeiroId = String(formData.get("barbeiroId") ?? "").trim();
  const barbeiroId = isDono
    ? rawBarbeiroId || null
    : ctx.barbeiro?.id ?? null;

  if (!isDono && !barbeiroId) {
    return NextResponse.json(
      { error: "Perfil de barbeiro não encontrado." },
      { status: 403 }
    );
  }

  const autorizacaoTrimu = formData.get("autorizacaoTrimu") === "true";
  const autorizacaoRedes = formData.get("autorizacaoRedes") === "true";
  const semMenorIdade = formData.get("semMenorIdade") === "true";

  const consentCheck = validarConsentimentoGaleria({
    autorizacaoTrimu,
    semMenorIdade,
  });
  if (!consentCheck.ok) {
    return NextResponse.json({ error: consentCheck.error }, { status: 400 });
  }

  const rawCat = String(formData.get("categoria") ?? "corte").trim();
  const categoria: GaleriaCategoria = (GALERIA_CATEGORIAS as readonly string[]).includes(rawCat)
    ? (rawCat as GaleriaCategoria)
    : "corte";
  const legenda = String(formData.get("legenda") ?? "").trim().slice(0, 120) || null;

  const fileMain = formData.get("file");
  const fileThumb = formData.get("thumb");
  const fileAntes = formData.get("fileAntes");

  if (!(fileMain instanceof File) || !(fileThumb instanceof File)) {
    return NextResponse.json({ error: "Selecione uma foto válida." }, { status: 400 });
  }

  const mainExt = ALLOWED_TYPES[fileMain.type];
  const thumbExt = ALLOWED_TYPES[fileThumb.type];
  if (!mainExt || !thumbExt) {
    return NextResponse.json(
      { error: "Use apenas imagens JPG, PNG ou WebP." },
      { status: 400 }
    );
  }
  if (fileMain.size === 0 || fileMain.size > MAX_BYTES || fileThumb.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "A foto otimizada ultrapassou 3 MB. Tente outra imagem." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  if (barbeiroId) {
    const { data: barb } = await admin
      .from("barbeiros")
      .select("id")
      .eq("id", barbeiroId)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle();
    if (!barb) {
      return NextResponse.json({ error: "Barbeiro não encontrado." }, { status: 404 });
    }
  }

  // Checa limite: 12 fotos loja / 20 fotos barbeiro (recusadas não ocupam cota)
  let countQuery = admin
    .from("galeria_fotos")
    .select("id", { count: "exact", head: true })
    .eq("barbearia_id", ctx.barbearia.id)
    .in("status", ["pendente", "aprovada"]);

  if (barbeiroId) {
    countQuery = countQuery.eq("barbeiro_id", barbeiroId);
  } else {
    countQuery = countQuery.is("barbeiro_id", null);
  }

  const { count, error: countErr } = await countQuery;
  if (countErr) {
    if (isMissingMigrationError(countErr.message)) {
      return NextResponse.json(
        { error: "Execute a migration 0024_galeria_etapa1.sql no SQL Editor do Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Erro ao verificar limite da galeria." }, { status: 500 });
  }

  const limCheck = validarLimiteGaleria({
    barbeiroId,
    quantidadeAtualAtiva: count ?? 0,
  });
  if (!limCheck.ok) {
    return NextResponse.json({ error: limCheck.error }, { status: 400 });
  }

  const folder = `${ctx.barbearia.id}/${barbeiroId ?? "loja"}`;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const mainPath = `${folder}/${stamp}.${mainExt}`;
  const thumbPath = `${folder}/${stamp}-thumb.${thumbExt}`;
  const uploadedPaths: string[] = [];

  const mainBuf = Buffer.from(await fileMain.arrayBuffer());
  const thumbBuf = Buffer.from(await fileThumb.arrayBuffer());

  const [upMain, upThumb] = await Promise.all([
    admin.storage.from(BUCKET).upload(mainPath, mainBuf, {
      contentType: fileMain.type,
      cacheControl: "31536000",
    }),
    admin.storage.from(BUCKET).upload(thumbPath, thumbBuf, {
      contentType: fileThumb.type,
      cacheControl: "31536000",
    }),
  ]);

  if (upMain.error || upThumb.error) {
    await admin.storage.from(BUCKET).remove([mainPath, thumbPath]);
    const errMsg = upMain.error?.message || upThumb.error?.message || "";
    return NextResponse.json(
      {
        error: isMissingMigrationError(errMsg)
          ? "Execute a migration 0024_galeria_etapa1.sql no SQL Editor do Supabase."
          : `Erro ao salvar foto: ${errMsg}`,
      },
      { status: 500 }
    );
  }
  uploadedPaths.push(mainPath, thumbPath);

  let imagemAntesUrl: string | null = null;
  let imagemAntesPath: string | null = null;
  if (fileAntes instanceof File && fileAntes.size > 0) {
    const antesExt = ALLOWED_TYPES[fileAntes.type];
    if (antesExt && fileAntes.size <= MAX_BYTES) {
      imagemAntesPath = `${folder}/${stamp}-antes.${antesExt}`;
      const antesBuf = Buffer.from(await fileAntes.arrayBuffer());
      const upAntes = await admin.storage.from(BUCKET).upload(imagemAntesPath, antesBuf, {
        contentType: fileAntes.type,
        cacheControl: "31536000",
      });
      if (!upAntes.error) {
        uploadedPaths.push(imagemAntesPath);
        imagemAntesUrl = admin.storage.from(BUCKET).getPublicUrl(imagemAntesPath).data.publicUrl;
      } else {
        imagemAntesPath = null;
      }
    }
  }

  const url = admin.storage.from(BUCKET).getPublicUrl(mainPath).data.publicUrl;
  const thumbUrl = admin.storage.from(BUCKET).getPublicUrl(thumbPath).data.publicUrl;
  const statusInicial = resolverStatusInicialFoto(isDono ? "dono" : "barbeiro");

  const { data: inserted, error: insErr } = await admin
    .from("galeria_fotos")
    .insert({
      barbearia_id: ctx.barbearia.id,
      barbeiro_id: barbeiroId,
      url,
      thumb_url: thumbUrl,
      storage_path: mainPath,
      thumb_storage_path: thumbPath,
      imagem_antes_url: imagemAntesUrl,
      imagem_antes_storage_path: imagemAntesPath,
      categoria,
      legenda,
      ordem: count ?? 0,
      status: statusInicial,
      enviado_por: ctx.userId,
      aprovado_por: isDono ? ctx.userId : null,
      aprovado_em: isDono ? new Date().toISOString() : null,
      autorizacao_trimu: true,
      autorizacao_redes: autorizacaoRedes,
      sem_menor_idade: true,
      autorizacao_registrada_em: new Date().toISOString(),
      autorizacao_registrada_por: ctx.userId,
    })
    .select("*")
    .single();

  if (insErr) {
    await admin.storage.from(BUCKET).remove(uploadedPaths);
    return NextResponse.json(
      { error: "Não foi possível registrar a foto." },
      { status: 500 }
    );
  }

  // Auditoria obrigatória
  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    usuario_nome_snapshot: ctx.perfil.nome,
    entidade: "galeria_fotos",
    entidade_id: inserted.id,
    acao: "galeria_foto_enviada",
    depois: {
      barbeiro_id: barbeiroId,
      categoria,
      status: statusInicial,
      autorizacao_trimu: true,
      autorizacao_redes: autorizacaoRedes,
      antes_depois: Boolean(imagemAntesUrl),
    },
    motivo:
      statusInicial === "pendente"
        ? "Foto enviada pelo barbeiro — aguardando aprovação"
        : "Foto publicada pelo administrador",
  });

  return NextResponse.json({ foto: inserted }, { status: 201 });
}
