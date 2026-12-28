import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MAX_IMPORT_ROWS, processImportRows } from "@/lib/clientes-import";

const previewSchema = z.object({
  rows: z.array(z.array(z.string())).min(1).max(MAX_IMPORT_ROWS),
  mapping: z.object({
    nome: z.number().int().min(0),
    sobrenome: z.number().int().min(-1),
    whatsapp: z.number().int().min(0),
    email: z.number().int().min(-1),
    origem: z.number().int().min(-1),
    observacoes: z.number().int().min(-1),
  }),
});

/**
 * POST /api/clientes/importar/preview
 * Valida, limpa telefones e detecta duplicados (na planilha e na barbearia atual).
 * Somente leitura — NÃO grava nada no banco.
 */
export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao dono." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const parsed = previewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Selecione pelo menos as colunas de Nome e WhatsApp para continuar.",
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: existingData, error: existErr } = await supabase
    .from("clientes")
    .select("telefone_normalizado")
    .eq("barbearia_id", ctx.barbearia.id);

  if (existErr) {
    return NextResponse.json(
      { error: "Erro ao consultar clientes já cadastrados." },
      { status: 500 }
    );
  }

  const existingPhones = new Set(
    (existingData ?? []).map((c) => c.telefone_normalizado)
  );

  const result = processImportRows(
    parsed.data.rows,
    parsed.data.mapping,
    existingPhones
  );

  return NextResponse.json(result);
}
