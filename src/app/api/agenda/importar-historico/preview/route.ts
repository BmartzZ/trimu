import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MAX_IMPORT_ROWS } from "@/lib/clientes-import";
import { processHistoricoRows } from "@/lib/historico-import";

const previewSchema = z.object({
  rows: z.array(z.array(z.string())).min(1).max(MAX_IMPORT_ROWS),
  mapping: z.object({
    data: z.number().int().min(0),
    hora: z.number().int().min(0),
    barbeiro: z.number().int().min(0),
    cliente_nome: z.number().int().min(-1),
    cliente_telefone: z.number().int().min(-1),
    servico: z.number().int().min(0),
    valor: z.number().int().min(-1),
    status: z.number().int().min(-1),
    observacoes: z.number().int().min(-1),
  }),
  criarClientesFaltantes: z.boolean().optional().default(true),
});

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
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const parsed = previewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Mapeie ao menos Data, Hora, Barbeiro, Cliente e Serviço." },
      { status: 400 }
    );
  }

  const { mapping, rows, criarClientesFaltantes } = parsed.data;
  if (mapping.cliente_nome < 0 && mapping.cliente_telefone < 0) {
    return NextResponse.json(
      { error: "Mapeie Nome ou Telefone do cliente para continuar." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const [barbRes, srvRes, cliRes, keyRes] = await Promise.all([
    supabase
      .from("barbeiros")
      .select("id, nome, apelido")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("servicos")
      .select("id, nome, preco_centavos, duracao_min")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("tipo", "servico"),
    supabase
      .from("clientes")
      .select("id, nome, telefone_normalizado")
      .eq("barbearia_id", ctx.barbearia.id),
    supabase
      .from("agendamentos")
      .select("historico_chave_importacao")
      .eq("barbearia_id", ctx.barbearia.id)
      .not("historico_chave_importacao", "is", null),
  ]);

  if (keyRes.error && (keyRes.error.message ?? "").includes("historico_chave_importacao")) {
    return NextResponse.json(
      {
        error:
          "Execute a migration 0027_prompt12_historico_e_vales.sql no SQL Editor do Supabase.",
      },
      { status: 500 }
    );
  }

  const existingKeys = new Set<string>(
    (keyRes.data ?? [])
      .map((r) => r.historico_chave_importacao as string | null)
      .filter((k): k is string => Boolean(k))
  );

  const result = processHistoricoRows({
    rows,
    mapping,
    barbeiros: barbRes.data ?? [],
    servicos: srvRes.data ?? [],
    clientes: cliRes.data ?? [],
    existingKeys,
    criarClientesFaltantes,
  });

  return NextResponse.json(result);
}
