import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isInternationalPhone, normalizePhoneBR, onlyDigits } from "@/lib/phone";
import type { OrigemCliente } from "@/types/database";

const novoClienteSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do cliente.").max(120),
  telefone_whatsapp: z.string().trim().max(30).optional().or(z.literal("")),
  sem_contato: z.boolean().optional().default(false),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .optional()
    .or(z.literal("")),
  origem_inicial: z
    .enum(["instagram", "google", "ads", "porta", "indicacao", "nao_informada"])
    .default("porta"),
  observacoes: z.string().trim().max(500).nullable().optional(),
});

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
  const statusAtivo = searchParams.get("statusAtivo") ?? "ativos"; // 'ativos' | 'arquivados' | 'todos'

  const supabase = await createClient();
  const [{ data: clientesData, error: clientesErr }, { data: visitsData }] =
    await Promise.all([
      supabase
        .from("clientes")
        .select(
          "id, nome, email, telefone_whatsapp, telefone_normalizado, sem_contato, ativo, origem_inicial, observacoes, created_at"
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

  let clientesRows = clientesData;
  if (clientesErr && (clientesErr.message ?? "").includes("ativo")) {
    // Fallback temporário antes da migration 0020 ser aplicada
    const fallback = await supabase
      .from("clientes")
      .select(
        "id, nome, email, telefone_whatsapp, telefone_normalizado, sem_contato, origem_inicial, observacoes, created_at"
      )
      .eq("barbearia_id", ctx.barbearia.id)
      .order("nome", { ascending: true });
    clientesRows = (fallback.data ?? []).map((c) => ({ ...c, ativo: true }));
  }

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

  const todosRaw = (clientesRows ?? []).map((c) => {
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
      telefone_normalizado: (c.telefone_normalizado as string | null) ?? null,
      sem_contato: Boolean((c as { sem_contato?: boolean }).sem_contato),
      ativo: (c as { ativo?: boolean }).ativo !== false,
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

  const arquivadosQtd = todosRaw.filter((c) => !c.ativo).length;
  const todos =
    statusAtivo === "arquivados"
      ? todosRaw.filter((c) => !c.ativo)
      : statusAtivo === "todos"
        ? todosRaw
        : todosRaw.filter((c) => c.ativo);

  const contadores = {
    todos: todos.length,
    sumidos: todos.filter((c) => c.status_retencao === "sumido").length,
    recorrentes: todos.filter((c) => c.status_retencao === "recorrente").length,
    novos: todos.filter((c) => c.status_retencao === "novo").length,
    arquivados: arquivadosQtd,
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
      const matchTel =
        qDigits.length >= 2 && (c.telefone_normalizado ?? "").includes(qDigits);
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
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = novoClienteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  let telefoneNorm: string | null = null;
  let telefoneDisplay = "";

  if (!d.sem_contato) {
    if (!d.telefone_whatsapp) {
      return NextResponse.json(
        { error: "Informe o WhatsApp ou marque 'Cliente sem contato'." },
        { status: 400 }
      );
    }
    telefoneNorm = normalizePhoneBR(d.telefone_whatsapp);
    if (!/^[0-9]{10,15}$/.test(telefoneNorm)) {
      return NextResponse.json(
        {
          error:
            "Informe um WhatsApp válido com DDD ou código do país (+XX, 10 a 15 dígitos).",
        },
        { status: 400 }
      );
    }
    telefoneDisplay = isInternationalPhone(d.telefone_whatsapp)
      ? `+${telefoneNorm}`
      : telefoneNorm;
  }

  const supabase = await createClient();

  if (telefoneNorm) {
    const { data: dup } = await supabase
      .from("clientes")
      .select("id, nome")
      .eq("barbearia_id", ctx.barbearia.id)
      .eq("telefone_normalizado", telefoneNorm)
      .maybeSingle();

    if (dup) {
      return NextResponse.json(
        { error: `Já existe um cliente cadastrado com este número: ${dup.nome}.` },
        { status: 409 }
      );
    }
  }

  const { data: criado, error } = await supabase
    .from("clientes")
    .insert({
      barbearia_id: ctx.barbearia.id,
      nome: d.nome,
      telefone_whatsapp: telefoneDisplay,
      telefone_normalizado: telefoneNorm,
      sem_contato: d.sem_contato,
      email: d.email ? d.email : null,
      origem_inicial: d.origem_inicial,
      observacoes: d.observacoes?.trim() || null,
    })
    .select("*")
    .single();

  if (error) {
    const msg =
      error.code === "23505"
        ? "Este número já está cadastrado para outro cliente."
        : (error.message ?? "").toLowerCase().includes("sem_contato")
          ? "Execute a migration 0015_onda1_quickwins.sql no SQL Editor do Supabase."
          : error.message;
    return NextResponse.json(
      { error: msg },
      { status: error.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ cliente: criado }, { status: 201 });
}
