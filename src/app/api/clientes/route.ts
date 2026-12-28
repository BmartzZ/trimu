import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { onlyDigits } from "@/lib/phone";
import type { OrigemCliente } from "@/types/database";

export async function GET(request: Request) {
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

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();
  const qDigits = onlyDigits(q);
  const filtro = searchParams.get("filtro") ?? "todos";
  const origemFiltro = searchParams.get("origem") ?? "todas";

  const supabase = await createClient();
  const [{ data: clientesData }, { data: visitsData }] = await Promise.all([
    supabase
      .from("clientes")
      .select(
        "id, nome, email, telefone_whatsapp, telefone_normalizado, origem_inicial, observacoes, created_at"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .order("nome", { ascending: true }),
    supabase
      .from("agendamentos")
      .select("cliente_id, inicio, valor_total_centavos, servico_nome_snapshot, barbeiro:barbeiros(nome, apelido)")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("status", "concluido")
      .order("inicio", { ascending: true }),
  ]);

  const statsMap = new Map<
    string,
    {
      totalVisitas: number;
      totalGastoCentavos: number;
      primeiraVisita: string;
      ultimaVisita: string;
      ultimoServico: string;
      ultimoBarbeiro: string;
    }
  >();

  for (const v of visitsData ?? []) {
    const barb = Array.isArray(v.barbeiro) ? v.barbeiro[0] : v.barbeiro;
    const barbNome =
      (barb as { apelido?: string | null; nome?: string } | null)?.apelido ||
      (barb as { nome?: string } | null)?.nome ||
      "—";
    const cur = statsMap.get(v.cliente_id);
    if (!cur) {
      statsMap.set(v.cliente_id, {
        totalVisitas: 1,
        totalGastoCentavos: v.valor_total_centavos ?? 0,
        primeiraVisita: v.inicio,
        ultimaVisita: v.inicio,
        ultimoServico: v.servico_nome_snapshot,
        ultimoBarbeiro: barbNome,
      });
    } else {
      cur.totalVisitas += 1;
      cur.totalGastoCentavos += v.valor_total_centavos ?? 0;
      cur.ultimaVisita = v.inicio;
      cur.ultimoServico = v.servico_nome_snapshot;
      cur.ultimoBarbeiro = barbNome;
    }
  }

  const nowMs = Date.now();
  const limitSumido = ctx.barbearia.dias_cliente_sumido;

  const todos = (clientesData ?? []).map((c) => {
    const st = statsMap.get(c.id);
    const diasSemVoltar = st
      ? Math.floor((nowMs - new Date(st.ultimaVisita).getTime()) / 86_400_000)
      : null;

    let statusRetencao: "sumido" | "recorrente" | "novo" | "sem_visita" = "sem_visita";
    if (st) {
      if (diasSemVoltar !== null && diasSemVoltar > limitSumido) {
        statusRetencao = "sumido";
      } else if (st.totalVisitas > 1) {
        statusRetencao = "recorrente";
      } else {
        statusRetencao = "novo";
      }
    }

    return {
      id: c.id,
      nome: c.nome,
      email: (c.email as string | null) ?? null,
      telefone_whatsapp: c.telefone_whatsapp,
      telefone_normalizado: c.telefone_normalizado,
      origem_inicial: c.origem_inicial as OrigemCliente,
      observacoes: (c.observacoes as string | null) ?? null,
      total_visitas: st?.totalVisitas ?? 0,
      total_gasto_centavos: st?.totalGastoCentavos ?? 0,
      ultima_visita_em: st?.ultimaVisita ?? null,
      ultimo_servico: st?.ultimoServico ?? null,
      ultimo_barbeiro: st?.ultimoBarbeiro ?? null,
      dias_sem_voltar: diasSemVoltar,
      status_retencao: statusRetencao,
    };
  });

  const contadores = {
    todos: todos.length,
    sumidos: todos.filter((c) => c.status_retencao === "sumido").length,
    recorrentes: todos.filter((c) => c.status_retencao === "recorrente").length,
    novos: todos.filter((c) => c.status_retencao === "novo").length,
  };

  const filtrados = todos.filter((c) => {
    if (filtro === "sumidos" && c.status_retencao !== "sumido") return false;
    if (filtro === "recorrentes" && c.status_retencao !== "recorrente") return false;
    if (filtro === "novos" && c.status_retencao !== "novo") return false;

    if (origemFiltro !== "todas" && c.origem_inicial !== origemFiltro) {
      return false;
    }

    if (q) {
      const matchNome = c.nome.toLowerCase().includes(q);
      const matchTel = qDigits.length >= 2 && c.telefone_normalizado.includes(qDigits);
      const matchEmail = (c.email ?? "").toLowerCase().includes(q);
      if (!matchNome && !matchTel && !matchEmail) return false;
    }
    return true;
  });

  return NextResponse.json({
    diasClienteSumido: limitSumido,
    contadores,
    clientes: filtrados,
  });
}
