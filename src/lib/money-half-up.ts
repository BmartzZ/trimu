/**
 * Aritmética monetária decimal exata com arredondamento HALF-UP (padrão contábil/financeiro).
 * Nunca usa float direto para evitar erros como 1.005 * 100 === 100.49999999999999.
 * Todos os cálculos trabalham sobre inteiros escalados (BigInt) compatíveis com NUMERIC(10,2).
 */

/**
 * Converte um valor decimal em string ou número para inteiro escalado (10^scale).
 */
function toScaledBigInt(value: string | number, scale: number): bigint {
  const str = (typeof value === "number" ? value.toString() : value).trim();
  if (!str) return 0n;

  // Trata notação científica (ex.: 1e-7)
  const normalized = str.includes("e") || str.includes("E")
    ? Number(str).toFixed(Math.max(scale + 4, 8))
    : str;

  const negative = normalized.startsWith("-");
  const unsigned = normalized.replace(/^[+-]/, "");
  const [intPartRaw, fracPartRaw = ""] = unsigned.split(".");
  const intPart = intPartRaw.replace(/\D/g, "") || "0";
  const fracPart = fracPartRaw.replace(/\D/g, "");

  if (fracPart.length <= scale) {
    const padded = fracPart.padEnd(scale, "0");
    const result = BigInt(intPart + padded);
    return negative ? -result : result;
  }

  // Arredonda HALF-UP no dígito seguinte à escala
  const keep = fracPart.slice(0, scale);
  const nextDigit = Number(fracPart[scale]);
  let result = BigInt(intPart + keep);
  if (nextDigit >= 5) {
    result += 1n;
  }
  return negative ? -result : result;
}

/**
 * Formata um inteiro escalado em centavos (scale=2) para string NUMERIC(10,2), ex.: "123.45".
 */
export function centavosToDecimalString(centavos: number | bigint): string {
  const big = typeof centavos === "bigint" ? centavos : BigInt(Math.trunc(centavos));
  const neg = big < 0n;
  const abs = neg ? -big : big;
  const intPart = abs / 100n;
  const fracPart = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart}.${fracPart}`;
}

/**
 * Arredonda qualquer valor decimal (string/number) para 2 casas usando HALF-UP.
 * Ex.: roundHalfUp2("1.005") -> 1.01 | roundHalfUp2("10.125") -> 10.13
 */
export function roundHalfUpCentavos(value: string | number): number {
  return Number(toScaledBigInt(value, 2));
}

export function roundHalfUpDecimalString(value: string | number): string {
  return centavosToDecimalString(toScaledBigInt(value, 2));
}

/**
 * Divide dois inteiros BigInt com arredondamento HALF-UP.
 */
function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new Error("Divisão por zero em cálculo monetário.");
  }
  const neg = (numerator < 0n) !== (denominator < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const q = absNum / absDen;
  const r = absNum % absDen;
  const rounded = r * 2n >= absDen ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/**
 * Calcula percentual de um valor em centavos com arredondamento HALF-UP exato.
 * Suporta percentuais com até 4 casas decimais (ex.: 2.495%).
 */
export function calcularPercentualHalfUpCentavos(
  valorCentavos: number,
  percentual: string | number
): number {
  const valorBig = BigInt(Math.trunc(valorCentavos));
  const pctScaled = toScaledBigInt(percentual, 4); // 100% = 1_000_000
  const result = divRoundHalfUp(valorBig * pctScaled, 1_000_000n);
  return Number(result);
}

/**
 * Calcula imposto, taxa de cartão e comissão (respeitando descontar_taxas_antes_comissao)
 * com precisão decimal exata HALF-UP.
 */
export function calcularComissaoComTaxas(params: {
  valorPagoCentavos: number;
  pctComissao: number | string;
  impostoPct?: number | string;
  taxaCartaoPct?: number | string;
  descontarTaxasAntesComissao?: boolean;
}): {
  impostoCentavos: number;
  taxaCartaoCentavos: number;
  baseComissaoCentavos: number;
  comissaoCentavos: number;
} {
  const {
    valorPagoCentavos,
    pctComissao,
    impostoPct = 0,
    taxaCartaoPct = 0,
    descontarTaxasAntesComissao = false,
  } = params;

  const impostoCentavos = calcularPercentualHalfUpCentavos(
    valorPagoCentavos,
    impostoPct
  );
  const taxaCartaoCentavos = calcularPercentualHalfUpCentavos(
    valorPagoCentavos,
    taxaCartaoPct
  );
  const baseComissaoCentavos = descontarTaxasAntesComissao
    ? Math.max(0, valorPagoCentavos - impostoCentavos - taxaCartaoCentavos)
    : valorPagoCentavos;
  const comissaoCentavos = calcularPercentualHalfUpCentavos(
    baseComissaoCentavos,
    pctComissao
  );

  return {
    impostoCentavos,
    taxaCartaoCentavos,
    baseComissaoCentavos,
    comissaoCentavos,
  };
}
