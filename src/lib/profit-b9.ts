/**
 * Cálculo exato HALF-UP de imposto e taxa de cartão em % no Lucro Líquido (B9).
 * Módulo puro (zero imports de alias @/) para compatibilidade com Next.js e Node test runner.
 */

function toScaledBigInt(value: string | number, scale: number): bigint {
  const str = (typeof value === "number" ? value.toString() : value).trim();
  if (!str) return 0n;
  const normalized =
    str.includes("e") || str.includes("E")
      ? Number(str).toFixed(Math.max(scale + 4, 8))
      : str;
  const negative = normalized.startsWith("-");
  const unsigned = normalized.replace(/^[+-]/, "");
  const [intPartRaw, fracPartRaw = ""] = unsigned.split(".");
  const intPart = intPartRaw.replace(/\D/g, "") || "0";
  const fracPart = fracPartRaw.replace(/\D/g, "");
  if (fracPart.length <= scale) {
    const res = BigInt(intPart + fracPart.padEnd(scale, "0"));
    return negative ? -res : res;
  }
  const keep = fracPart.slice(0, scale);
  let res = BigInt(intPart + keep);
  if (Number(fracPart[scale]) >= 5) res += 1n;
  return negative ? -res : res;
}

function pctHalfUpCentavos(valorCentavos: number, pct: number | string): number {
  const valorBig = BigInt(Math.max(0, Math.trunc(valorCentavos)));
  const pctScaled = toScaledBigInt(pct, 4); // 100% = 1_000_000
  const num = valorBig * pctScaled;
  const den = 1_000_000n;
  const q = num / den;
  const r = num % den;
  return Number(r * 2n >= den ? q + 1n : q);
}

export interface ProfitB9Input {
  faturamentoBrutoCentavos: number;
  /** Faturamento pago no cartão (crédito + débito). Se não informado, usa o bruto. */
  baseCartaoCentavos?: number;
  comissaoOriginalCentavos: number;
  custosFixosPeriodoCentavos: number;
  impostoPercentual: number;
  taxaCartaoPercentual: number;
  descontarTaxasAntesComissao: boolean;
}

export interface ProfitB9Result {
  faturamentoBrutoCentavos: number;
  taxaCartaoCentavos: number;
  impostoCentavos: number;
  comissaoEfetivaCentavos: number;
  custosFixosCentavos: number;
  lucroLiquidoCentavos: number;
  margemLiquidaPct: number;
  economiaComissaoTaxasCentavos: number;
  descontarTaxasAntesComissao: boolean;
}

/**
 * Breakdown transparente:
 *   Bruto − Taxa cartão − Imposto − Comissões − Custos fixos = Lucro líquido
 *
 * Quando `descontarTaxasAntesComissao` é true, reduz a comissão proporcionalmente às
 * taxas incidentes sobre o faturamento (padrão = false: desconta apenas do lucro da barbearia).
 */
export function calcularBreakdownLucroB9(input: ProfitB9Input): ProfitB9Result {
  const bruto = Math.max(0, Math.trunc(input.faturamentoBrutoCentavos));
  const baseCartao =
    input.baseCartaoCentavos !== undefined
      ? Math.max(0, Math.trunc(input.baseCartaoCentavos))
      : bruto;
  const comissaoOrig = Math.max(0, Math.trunc(input.comissaoOriginalCentavos));
  const custos = Math.max(0, Math.trunc(input.custosFixosPeriodoCentavos));

  const taxaCartao =
    input.taxaCartaoPercentual > 0
      ? pctHalfUpCentavos(baseCartao, input.taxaCartaoPercentual)
      : 0;
  const imposto =
    input.impostoPercentual > 0
      ? pctHalfUpCentavos(bruto, input.impostoPercentual)
      : 0;

  let comissaoEfetiva = comissaoOrig;
  let economiaComissao = 0;

  if (input.descontarTaxasAntesComissao && bruto > 0 && comissaoOrig > 0) {
    const taxasTotais = Math.min(bruto, taxaCartao + imposto);
    const liquidoAntesComissao = BigInt(Math.max(0, bruto - taxasTotais));
    const comBig = BigInt(comissaoOrig);
    const brutoBig = BigInt(bruto);
    const num = comBig * liquidoAntesComissao;
    const q = num / brutoBig;
    const r = num % brutoBig;
    comissaoEfetiva = Number(r * 2n >= brutoBig ? q + 1n : q);
    economiaComissao = Math.max(0, comissaoOrig - comissaoEfetiva);
  }

  const lucroLiquido = bruto - taxaCartao - imposto - comissaoEfetiva - custos;
  const margemLiquidaPct =
    bruto > 0 ? Math.round((lucroLiquido / bruto) * 100) : 0;

  return {
    faturamentoBrutoCentavos: bruto,
    taxaCartaoCentavos: taxaCartao,
    impostoCentavos: imposto,
    comissaoEfetivaCentavos: comissaoEfetiva,
    custosFixosCentavos: custos,
    lucroLiquidoCentavos: lucroLiquido,
    margemLiquidaPct,
    economiaComissaoTaxasCentavos: economiaComissao,
    descontarTaxasAntesComissao: input.descontarTaxasAntesComissao,
  };
}
