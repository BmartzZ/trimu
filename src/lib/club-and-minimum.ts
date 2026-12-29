/**
 * Regras puras do Prompt 7 (Onda 2):
 *   - B4 + 5.3: Mínimo garantido mensal (padrão servicos_produtos_clube ou so_servicos)
 *   - 5.4 + 5.6: Clube de assinatura (vencimento, renovação antecipada, rateio exato Largest Remainder)
 *
 * Módulo puro (zero imports @/) para compatibilidade com Next.js e Node test runner.
 */

export type BaseMinimoGarantido = "so_servicos" | "servicos_produtos_clube";

export interface MinimoGarantidoInput {
  moduloAtivo: boolean;
  barbeiroMinimoAtivo: boolean;
  minimoValorCentavos: number;
  base: BaseMinimoGarantido;
  comissaoServicosCentavos: number;
  comissaoProdutosCentavos: number;
  comissaoClubeCentavos: number;
}

export interface MinimoGarantidoResult {
  aplicado: boolean;
  comissaoCalculadaTotalCentavos: number;
  baseElegivelCentavos: number;
  complementoCentavos: number;
  totalFinalCentavos: number;
}

/**
 * Garante que o barbeiro receba max(mínimo, comissão elegível)
 * e que a barbearia desconte o valor UMA ÚNICA VEZ (nunca soma mínimo + comissão!).
 */
export function calcularMinimoGarantidoMensal(
  input: MinimoGarantidoInput
): MinimoGarantidoResult {
  const serv = Math.max(0, Math.trunc(input.comissaoServicosCentavos));
  const prod = Math.max(0, Math.trunc(input.comissaoProdutosCentavos));
  const clube = Math.max(0, Math.trunc(input.comissaoClubeCentavos));
  const totalCalc = serv + prod + clube;
  const minimo = Math.max(0, Math.trunc(input.minimoValorCentavos));

  if (!input.moduloAtivo || !input.barbeiroMinimoAtivo || minimo <= 0) {
    return {
      aplicado: false,
      comissaoCalculadaTotalCentavos: totalCalc,
      baseElegivelCentavos: input.base === "so_servicos" ? serv : totalCalc,
      complementoCentavos: 0,
      totalFinalCentavos: totalCalc,
    };
  }

  if (input.base === "so_servicos") {
    const complemento = Math.max(0, minimo - serv);
    return {
      aplicado: complemento > 0,
      comissaoCalculadaTotalCentavos: totalCalc,
      baseElegivelCentavos: serv,
      complementoCentavos: complemento,
      totalFinalCentavos: Math.max(minimo, serv) + prod + clube,
    };
  }

  // Padrão confirmado: servicos_produtos_clube
  const complemento = Math.max(0, minimo - totalCalc);
  return {
    aplicado: complemento > 0,
    comissaoCalculadaTotalCentavos: totalCalc,
    baseElegivelCentavos: totalCalc,
    complementoCentavos: complemento,
    totalFinalCentavos: Math.max(minimo, totalCalc),
  };
}

/**
 * Regra 5.6: vencimento = data_pagamento + validade_dias (UTC puro, sem drift de fuso).
 * Em renovação antecipada, os novos dias começam SEMPRE na data do novo pagamento.
 */
export function calcularDataVencimentoClube(
  dataPagamentoStr: string,
  validadeDias = 30
): string {
  const [y, m, d] = dataPagamentoStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.max(1, Math.trunc(validadeDias)));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysDateStr(fromStr: string, toStr: string): number {
  const [fy, fm, fd] = fromStr.split("-").map(Number);
  const [ty, tm, td] = toStr.split("-").map(Number);
  const msA = Date.UTC(fy, fm - 1, fd);
  const msB = Date.UTC(ty, tm - 1, td);
  return Math.round((msB - msA) / 86_400_000);
}

export interface VisitaContagemBarbeiro {
  barbeiroId: string;
  visitas: number;
}

export interface RateioClubeShare {
  barbeiroId: string;
  visitas: number;
  comissaoCentavos: number;
}

/**
 * Rateio proporcional exato por visitas usando Largest Remainder Method (centavos inteiros).
 * Garante que a soma dos barbeiros SEMPRE feche exatamente comissaoTotalCentavos.
 *
 * Exemplo 5.4/5.6: 14495 centavos (R$ 144,95), 4 visitas (3 A, 1 B)
 *   → A = 10871 (R$ 108,71), B = 3624 (R$ 36,24) | soma = 14495 exato!
 */
export function calcularRateioClubeExato(params: {
  comissaoTotalCentavos: number;
  visitasPorBarbeiro: VisitaContagemBarbeiro[];
  barbeiroVendedorId: string | null;
}): RateioClubeShare[] {
  const total = Math.max(0, Math.trunc(params.comissaoTotalCentavos));
  if (total === 0) return [];

  const valid = params.visitasPorBarbeiro.filter((v) => v.visitas > 0);
  const totalVisitas = valid.reduce((s, v) => s + Math.trunc(v.visitas), 0);

  if (valid.length === 0 || totalVisitas === 0) {
    if (!params.barbeiroVendedorId) return [];
    return [
      {
        barbeiroId: params.barbeiroVendedorId,
        visitas: 0,
        comissaoCentavos: total,
      },
    ];
  }

  const totalBig = BigInt(total);
  const denBig = BigInt(totalVisitas);

  const items = valid.map((v) => {
    const num = totalBig * BigInt(Math.trunc(v.visitas));
    const q = Number(num / denBig);
    const r = Number(num % denBig);
    return {
      barbeiroId: v.barbeiroId,
      visitas: Math.trunc(v.visitas),
      comissaoCentavos: q,
      remainder: r,
    };
  });

  const somaFloor = items.reduce((s, i) => s + i.comissaoCentavos, 0);
  let restante = total - somaFloor;

  items.sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    if (b.visitas !== a.visitas) return b.visitas - a.visitas;
    return a.barbeiroId.localeCompare(b.barbeiroId);
  });

  for (let i = 0; i < items.length && restante > 0; i += 1) {
    items[i].comissaoCentavos += 1;
    restante -= 1;
  }

  return items.map((i) => ({
    barbeiroId: i.barbeiroId,
    visitas: i.visitas,
    comissaoCentavos: i.comissaoCentavos,
  }));
}

export function buildMensagemRenovacaoClube(params: {
  clienteNome: string;
  planoNome: string;
  dataVencimento: string;
  nomeBarbearia: string;
  vencido?: boolean;
}): string {
  const primeiroNome = params.clienteNome.trim().split(" ")[0] || "amigo";
  const dataFmt = params.dataVencimento.split("-").reverse().join("/");
  if (params.vencido) {
    return `Olá ${primeiroNome}! Seu plano ${params.planoNome} na ${params.nomeBarbearia} venceu em ${dataFmt}. Quer renovar agora para continuar com seus benefícios do Clube?`;
  }
  return `Olá ${primeiroNome}! Passando para avisar que seu plano ${params.planoNome} na ${params.nomeBarbearia} vence em ${dataFmt}. Quer já renovar e garantir seu próximo ciclo?`;
}

/**
 * Calcula percentual HALF-UP em centavos (espelho puro de calcular_percentual_half_up).
 */
export function calcularComissaoClubeHalfUp(
  valorPagoCentavos: number,
  pct: number | string
): number {
  const str = (typeof pct === "number" ? pct.toString() : pct).trim();
  const [intPartRaw, fracPartRaw = ""] = str.split(".");
  const intPart = intPartRaw.replace(/\D/g, "") || "0";
  const fracPart = fracPartRaw.replace(/\D/g, "");
  const scale = 4;
  let pctScaled: bigint;
  if (fracPart.length <= scale) {
    pctScaled = BigInt(intPart + fracPart.padEnd(scale, "0"));
  } else {
    pctScaled = BigInt(intPart + fracPart.slice(0, scale));
    if (Number(fracPart[scale]) >= 5) pctScaled += 1n;
  }
  const num = BigInt(Math.max(0, Math.trunc(valorPagoCentavos))) * pctScaled;
  const den = 1_000_000n;
  const q = num / den;
  const r = num % den;
  return Number(r * 2n >= den ? q + 1n : q);
}
