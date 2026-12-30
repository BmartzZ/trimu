import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTodayDateStr } from "@/lib/slots";
import {
  avaliarStatusVale,
  normalizeCodigoVale,
  type StatusValePresente,
} from "@/lib/vales-presente";

/**
 * GET /api/vales/consultar?codigo=VP-XXXX-XXXX
 * Acessível para dono e barbeiro (validar código e saldo durante o fechamento da comanda).
 */
export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const codigo = normalizeCodigoVale(searchParams.get("codigo") ?? "");
  if (codigo.length < 4) {
    return NextResponse.json(
      { error: "Informe o código do vale-presente." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vales_presente")
    .select(
      "id, codigo, destinatario_nome, valor_inicial, saldo_atual, data_venda, data_validade, status, forma_pagamento"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .ilike("codigo", codigo)
    .maybeSingle();

  if (error) {
    if (
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      (error.message ?? "").includes("vales_presente")
    ) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0027_prompt12_historico_e_vales.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json(
      { error: "Vale-presente não encontrado nesta barbearia." },
      { status: 404 }
    );
  }

  const fuso = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const today = getTodayDateStr(fuso);
  const valorInicialCent = Math.round(Number(data.valor_inicial) * 100);
  const saldoCent = Math.round(Number(data.saldo_atual) * 100);
  const statusEfetivo = avaliarStatusVale({
    status: data.status as StatusValePresente,
    saldoCentavos: saldoCent,
    dataValidade: data.data_validade as string,
    todayStr: today,
  });

  return NextResponse.json({
    vale: {
      id: data.id,
      codigo: data.codigo,
      destinatario_nome: data.destinatario_nome,
      valor_inicial_centavos: valorInicialCent,
      saldo_atual_centavos: saldoCent,
      data_venda: data.data_venda,
      data_validade: data.data_validade,
      status: statusEfetivo,
      pode_usar: statusEfetivo === "ativo" && saldoCent > 0,
    },
  });
}
