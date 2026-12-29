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

export type MotivoAjusteComandaCore =
  | "visita_clube"
  | "cliente_modelo"
  | "voucher_cortesia"
  | "vale_presente"
  | "fidelidade"
  | "desconto"
  | "outro";

const MOTIVOS_AJUSTE_VALIDOS = new Set<string>([
  "visita_clube",
  "cliente_modelo",
  "voucher_cortesia",
  "vale_presente",
  "fidelidade",
  "desconto",
  "outro",
]);

export interface CalculoComandaInput {
  precoServicoCentavos: number;
  extrasValorCentavos: number;
  extrasComissaoCentavos: number;
  valorPagoCentavos: number;
  pctServico: number | string;
  pctExtra: number | string;
  motivoAjuste?: MotivoAjusteComandaCore | null;
  obsComanda?: string | null;
}

export interface CalculoComandaOutput {
  valorTabelaCentavos: number;
  valorPagoCentavos: number;
  descontoCentavos: number;
  exigeMotivo: boolean;
  comissaoServicoCentavos: number;
  comissaoExtrasCentavos: number;
  comissaoTotalCentavos: number;
  erroValidacao: string | null;
}

/**
 * Espelho exato em TypeScript da RPC concluir_agendamento_v2 (migration 0014).
 * Usa BigInt / HALF-UP (nunca float) para preview e testes unitários.
 */
export function calcularComandaHalfUp(
  input: CalculoComandaInput
): CalculoComandaOutput {
  const precoServ = Math.max(0, Math.trunc(input.precoServicoCentavos));
  const extrasVal = Math.max(0, Math.trunc(input.extrasValorCentavos));
  const extrasCom = Math.max(0, Math.trunc(input.extrasComissaoCentavos));
  const valorTabela = precoServ + extrasVal;
  const valorPago = Math.max(0, Math.trunc(input.valorPagoCentavos));
  const desconto = Math.max(0, valorTabela - valorPago);
  const exigeMotivo = valorPago < valorTabela;
  const motivo = input.motivoAjuste ?? null;
  const obs = (input.obsComanda ?? "").trim();

  let erroValidacao: string | null = null;
  if (exigeMotivo) {
    if (!motivo || !MOTIVOS_AJUSTE_VALIDOS.has(motivo)) {
      erroValidacao =
        valorPago === 0
          ? "Informe por que esta comanda está zerada."
          : "Informe por que esta comanda está com desconto.";
    } else if (motivo === "outro" && obs.length < 2) {
      erroValidacao = 'Descreva o motivo nas notas quando escolher "Outro".';
    }
  }

  let comServ = 0;
  let comExt = 0;

  if (motivo === "voucher_cortesia") {
    comServ = 0;
    comExt = 0;
  } else if (motivo === "vale_presente") {
    comServ = calcularPercentualHalfUpCentavos(precoServ, input.pctServico);
    comExt = extrasCom;
  } else if (valorPago === 0) {
    comServ = 0;
    comExt = 0;
  } else if (valorPago < valorTabela) {
    if (extrasVal <= 0) {
      comServ = calcularPercentualHalfUpCentavos(valorPago, input.pctServico);
      comExt = 0;
    } else {
      const pagoServBig = divRoundHalfUp(
        BigInt(valorPago) * BigInt(precoServ),
        BigInt(valorTabela)
      );
      const pagoServ = Number(pagoServBig);
      const pagoExt = Math.max(0, valorPago - pagoServ);
      comServ = calcularPercentualHalfUpCentavos(pagoServ, input.pctServico);
      comExt = calcularPercentualHalfUpCentavos(pagoExt, input.pctExtra);
    }
  } else {
    comServ = calcularPercentualHalfUpCentavos(
      precoServ + (valorPago - valorTabela),
      input.pctServico
    );
    comExt = extrasCom;
  }

  return {
    valorTabelaCentavos: valorTabela,
    valorPagoCentavos: valorPago,
    descontoCentavos: desconto,
    exigeMotivo,
    comissaoServicoCentavos: comServ,
    comissaoExtrasCentavos: comExt,
    comissaoTotalCentavos: comServ + comExt,
    erroValidacao,
  };
}
