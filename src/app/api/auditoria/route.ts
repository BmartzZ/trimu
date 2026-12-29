import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getUtcRangeForLocalDate } from "@/lib/slots";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const usuarioId = searchParams.get("usuarioId") || "";
  const entidade = searchParams.get("entidade") || "";
  const acao = searchParams.get("acao") || "";
  const inicio = searchParams.get("inicio") || "";
  const fim = searchParams.get("fim") || "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = 40;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = await createClient();

  let query = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .eq("barbearia_id", ctx.barbearia.id)
    .order("created_at", { ascending: false });

  if (usuarioId && usuarioId !== "todos") {
    query = query.eq("usuario_id", usuarioId);
  }
  if (entidade && entidade !== "todas") {
    query = query.eq("entidade", entidade);
  }
  if (acao && acao !== "todas") {
    query = query.eq("acao", acao);
  }
  if (inicio && DATE_RE.test(inicio)) {
    const { startIso } = getUtcRangeForLocalDate(inicio, fuso);
    query = query.gte("created_at", startIso);
  }
  if (fim && DATE_RE.test(fim)) {
    const { endIso } = getUtcRangeForLocalDate(fim, fuso);
    query = query.lt("created_at", endIso);
  }

  const [logsRes, perfisRes] = await Promise.all([
    query.range(from, to),
    supabase
      .from("perfis")
      .select("id, nome, email, papel, ativo")
      .eq("barbearia_id", ctx.barbearia.id)
      .order("nome", { ascending: true }),
  ]);

  if (logsRes.error) {
    return NextResponse.json(
      { error: logsRes.error.message || "Erro ao carregar histórico de auditoria." },
      { status: 500 }
    );
  }

  const perfisMap = new Map(
    (perfisRes.data ?? []).map((p) => [
      p.id as string,
      { nome: p.nome as string, email: p.email as string, papel: p.papel as string },
    ])
  );

  const logs = (logsRes.data ?? []).map((row) => {
    const snapNome = (row as { usuario_nome_snapshot?: string | null }).usuario_nome_snapshot;
    const snapEmail = (row as { usuario_email_snapshot?: string | null }).usuario_email_snapshot;
    const perf = row.usuario_id ? perfisMap.get(row.usuario_id as string) : null;
    return {
      id: row.id as string,
      usuario_id: (row.usuario_id as string | null) ?? null,
      usuario_nome: snapNome || perf?.nome || (row.usuario_id ? "Usuário removido" : "Sistema"),
      usuario_email: snapEmail || perf?.email || null,
      entidade: row.entidade as string,
      entidade_id: (row.entidade_id as string | null) ?? null,
      acao: row.acao as string,
      antes: (row.antes as Record<string, unknown> | null) ?? null,
      depois: (row.depois as Record<string, unknown> | null) ?? null,
      motivo: (row.motivo as string | null) ?? null,
      created_at: row.created_at as string,
    };
  });

  return NextResponse.json({
    logs,
    total: logsRes.count ?? logs.length,
    page,
    pageSize,
    fusoHorario: fuso,
    perfis: (perfisRes.data ?? []).map((p) => ({
      id: p.id as string,
      nome: p.nome as string,
      papel: p.papel as string,
      ativo: Boolean(p.ativo),
    })),
  });
}
