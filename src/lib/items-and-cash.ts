/**
 * Regras puras do Prompt 6 (Onda 2):
 *   - B3 + 5.2: comissão por item (Serviço, Produto, Bebida) com precisão HALF-UP exata (BigInt).
 *   - B13: pagamento dividido (até 2 formas), gorjeta 100% separada e conferência de caixa diário.
 *
 * Módulo puro (zero imports @/) para compatibilidade com Next.js e Node test runner direto.
 */

export type TipoItemVendavel = "servico" | "produto" | "bebida";

export type FormaPagamentoComanda =
  | "pix"
  | "credito"
  | "debito"
  | "dinheiro"
  | "vale_presente"
  | "outro";

export type FormaPagamentoLegacy =
  | "pix"
  | "cartao_credito"
  | "cartao_debito"
  | "dinheiro"
  | "vale_presente"
  | "outro";

export const FORMAS_PAGAMENTO_COMANDA: {
  value: FormaPagamentoComanda;
  label: string;
}[] = [
  { value: "pix", label: "Pix" },
  { value: "credito", label: "Crédito" },
  { value: "debito", label: "Débito" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "vale_presente", label: "Vale-presente" },
  { value: "outro", label: "Outro" },
];

export function toFormaPagamentoComanda(
  forma: FormaPagamentoLegacy | string | null | undefined
): FormaPagamentoComanda {
  switch (forma) {
    case "pix":
      return "pix";
    case "cartao_credito":
    case "credito":
      return "credito";
    case "cartao_debito":
    case "debito":
      return "debito";
    case "dinheiro":
      return "dinheiro";
    case "vale_presente":
      return "vale_presente";
    default:
      return "outro";
  }
}

export function fromFormaPagamentoComanda(
  forma: FormaPagamentoComanda
): FormaPagamentoLegacy {
  if (forma === "credito") return "cartao_credito";
  if (forma === "debito") return "cartao_debito";
  return forma;
}

export function getFormaPagamentoComandaLabel(
  forma: FormaPagamentoComanda | string | null | undefined
): string {
  const norm = toFormaPagamentoComanda(forma);
  return (
    FORMAS_PAGAMENTO_COMANDA.find((f) => f.value === norm)?.label ?? "Outro"
  );
}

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
    const result = BigInt(intPart + fracPart.padEnd(scale, "0"));
    return negative ? -result : result;
  }
  const keep = fracPart.slice(0, scale);
  let result = BigInt(intPart + keep);
  if (Number(fracPart[scale]) >= 5) result += 1n;
  return negative ? -result : result;
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  const neg = (numerator < 0n) !== (denominator < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const q = absNum / absDen;
  const r = absNum % absDen;
  const rounded = r * 2n >= absDen ? q + 1n : q;
  return neg ? -rounded : rounded;
}

function pctHalfUpCentavos(
  valorCentavos: number,
  percentual: number | string
): number {
  const base = BigInt(Math.max(0, Math.trunc(valorCentavos)));
  const pctScaled = toScaledBigInt(percentual, 4); // 100% = 1_000_000
  return Number(divRoundHalfUp(base * pctScaled, 1_000_000n));
}

export interface ComissaoItemInput {
  tipo: TipoItemVendavel;
  precoVendaUnitCentavos: number;
  precoCustoUnitCentavos?: number;
  quantidade?: number;
  pctComissao: number | string;
}

export interface ComissaoItemOutput {
  quantidade: number;
  precoVendaTotalCentavos: number;
  precoCustoTotalCentavos: number;
  margemCentavos: number;
  comissaoCentavos: number;
  pctEfetivo: number;
}

/**
 * Regra exata B3 + 5.2 (HALF-UP):
 *  - 'bebida': comissão SEMPRE R$ 0,00 (0%).
 *  - 'produto': max(0, (preco_venda_total - preco_custo_total)) * % do barbeiro.
 *  - 'servico': preco_venda_total * % do barbeiro.
 */
export function calcularComissaoItemHalfUp(
  input: ComissaoItemInput
): ComissaoItemOutput {
  const qtd = Math.max(1, Math.trunc(input.quantidade ?? 1));
  const vendaTotal = Math.max(0, Math.trunc(input.precoVendaUnitCentavos)) * qtd;
  const custoTotal =
    Math.max(0, Math.trunc(input.precoCustoUnitCentavos ?? 0)) * qtd;

  if (input.tipo === "bebida") {
    return {
      quantidade: qtd,
      precoVendaTotalCentavos: vendaTotal,
      precoCustoTotalCentavos: custoTotal,
      margemCentavos: Math.max(0, vendaTotal - custoTotal),
      comissaoCentavos: 0,
      pctEfetivo: 0,
    };
  }

  if (input.tipo === "produto") {
    const margem = Math.max(0, vendaTotal - custoTotal);
    const comissao =
      margem > 0 ? pctHalfUpCentavos(margem, input.pctComissao) : 0;
    return {
      quantidade: qtd,
      precoVendaTotalCentavos: vendaTotal,
      precoCustoTotalCentavos: custoTotal,
      margemCentavos: margem,
      comissaoCentavos: comissao,
      pctEfetivo: Number(input.pctComissao) || 0,
    };
  }

  return {
    quantidade: qtd,
    precoVendaTotalCentavos: vendaTotal,
    precoCustoTotalCentavos: 0,
    margemCentavos: vendaTotal,
    comissaoCentavos: pctHalfUpCentavos(vendaTotal, input.pctComissao),
    pctEfetivo: Number(input.pctComissao) || 0,
  };
}

export interface ExtraLinhaCalculo {
  tipo_item: TipoItemVendavel;
  valor_centavos: number;
  preco_custo_centavos_snapshot: number;
  quantidade: number;
  comissao_centavos: number;
  comissao_override?: boolean;
}

/**
 * Espelho em TypeScript do cálculo de comissão de extras na comanda
 * considerando desconto proporcional (preservando bebida=0 e override manual).
 */
export function calcularComissaoExtrasComandaHalfUp(params: {
  precoServicoCentavos: number;
  valorPagoCentavos: number;
  extras: ExtraLinhaCalculo[];
  pctServico: number | string;
  pctExtra: number | string;
  motivoAjuste?: string | null;
}): {
  comissaoServicoCentavos: number;
  comissaoExtrasCentavos: number;
  comissaoTotalCentavos: number;
} {
  const { precoServicoCentavos, valorPagoCentavos, extras, pctServico, pctExtra, motivoAjuste } =
    params;
  const precoServ = Math.max(0, Math.trunc(precoServicoCentavos));
  const pago = Math.max(0, Math.trunc(valorPagoCentavos));
  const extrasValor = extras.reduce((s, e) => s + Math.max(0, Math.trunc(e.valor_centavos)), 0);
  const tabela = precoServ + extrasValor;

  if (motivoAjuste === "voucher_cortesia") {
    return {
      comissaoServicoCentavos: 0,
      comissaoExtrasCentavos: 0,
      comissaoTotalCentavos: 0,
    };
  }
  if (motivoAjuste === "vale_presente") {
    const comServ = pctHalfUpCentavos(precoServ, pctServico);
    const comExt = extras.reduce((s, e) => s + Math.max(0, Math.trunc(e.comissao_centavos)), 0);
    return {
      comissaoServicoCentavos: comServ,
      comissaoExtrasCentavos: comExt,
      comissaoTotalCentavos: comServ + comExt,
    };
  }
  if (pago === 0) {
    return {
      comissaoServicoCentavos: 0,
      comissaoExtrasCentavos: 0,
      comissaoTotalCentavos: 0,
    };
  }
  if (pago >= tabela) {
    const comServ = pctHalfUpCentavos(precoServ + (pago - tabela), pctServico);
    const comExt = extras.reduce((s, e) => s + Math.max(0, Math.trunc(e.comissao_centavos)), 0);
    return {
      comissaoServicoCentavos: comServ,
      comissaoExtrasCentavos: comExt,
      comissaoTotalCentavos: comServ + comExt,
    };
  }

  // Comanda com desconto: 0 < pago < tabela
  const nonBebidaExtras = extras
    .filter((e) => e.tipo_item !== "bebida")
    .reduce((s, e) => s + Math.max(0, Math.trunc(e.valor_centavos)), 0);

  const pagoServ =
    extrasValor <= 0
      ? pago
      : Number(divRoundHalfUp(BigInt(pago) * BigInt(precoServ), BigInt(Math.max(1, tabela))));
  const comServ = pctHalfUpCentavos(pagoServ, pctServico);

  if (nonBebidaExtras <= 0) {
    const comExtOverride = extras
      .filter((e) => e.comissao_override)
      .reduce((s, e) => s + Math.max(0, Math.trunc(e.comissao_centavos)), 0);
    return {
      comissaoServicoCentavos: comServ,
      comissaoExtrasCentavos: comExtOverride,
      comissaoTotalCentavos: comServ + comExtOverride,
    };
  }

  let remPagoExtras = Math.max(0, pago - pagoServ);
  let remNonBebida = nonBebidaExtras;
  let comExt = 0;

  for (const ex of extras) {
    if (ex.comissao_override) {
      comExt += Math.max(0, Math.trunc(ex.comissao_centavos));
    } else if (ex.tipo_item === "bebida") {
      comExt += 0;
    } else {
      const val = Math.max(0, Math.trunc(ex.valor_centavos));
      const linhaPago =
        remNonBebida <= 0
          ? 0
          : Math.min(
              remPagoExtras,
              Number(
                divRoundHalfUp(
                  BigInt(remPagoExtras) * BigInt(val),
                  BigInt(remNonBebida)
                )
              )
            );
      remPagoExtras = Math.max(0, remPagoExtras - linhaPago);
      remNonBebida = Math.max(0, remNonBebida - val);
      const calc = calcularComissaoItemHalfUp({
        tipo: ex.tipo_item,
        precoVendaUnitCentavos: linhaPago,
        precoCustoUnitCentavos:
          Math.max(0, Math.trunc(ex.preco_custo_centavos_snapshot)) *
          Math.max(1, Math.trunc(ex.quantidade)),
        quantidade: 1,
        pctComissao: pctExtra,
      });
      comExt += calc.comissaoCentavos;
    }
  }

  return {
    comissaoServicoCentavos: comServ,
    comissaoExtrasCentavos: comExt,
    comissaoTotalCentavos: comServ + comExt,
  };
}

export interface PagamentoLinhaInput {
  forma: FormaPagamentoComanda;
  valor_centavos: number;
}

const FORMAS_VALIDAS = new Set<string>([
  "pix",
  "credito",
  "debito",
  "dinheiro",
  "vale_presente",
  "outro",
]);

/**
 * Valida pagamento dividido (B13):
 *  - Se valorPagoCentavos == 0: aceita lista vazia ([]).
 *  - Se valorPagoCentavos > 0: exige 1 ou 2 linhas positivas cuja soma == valorPagoCentavos.
 */
export function validarPagamentosDivididos(params: {
  valorPagoCentavos: number;
  pagamentos: PagamentoLinhaInput[];
}): { ok: true; formaPrincipal: FormaPagamentoLegacy } | { ok: false; error: string } {
  const valorPago = Math.max(0, Math.trunc(params.valorPagoCentavos));
  const list = params.pagamentos ?? [];

  if (valorPago === 0) {
    return { ok: true, formaPrincipal: "outro" };
  }

  if (list.length === 0) {
    return { ok: false, error: "Escolha ao menos uma forma de pagamento." };
  }
  if (list.length > 2) {
    return {
      ok: false,
      error: "É permitido dividir em no máximo 2 formas de pagamento.",
    };
  }

  let soma = 0;
  let maiorValor = -1;
  let maiorForma: FormaPagamentoComanda = "pix";

  for (const item of list) {
    if (!FORMAS_VALIDAS.has(item.forma)) {
      return { ok: false, error: "Forma de pagamento inválida." };
    }
    const v = Math.trunc(item.valor_centavos);
    if (!Number.isFinite(v) || v <= 0) {
      return {
        ok: false,
        error: "Cada forma de pagamento deve ter valor maior que R$ 0,00.",
      };
    }
    soma += v;
    if (v > maiorValor) {
      maiorValor = v;
      maiorForma = item.forma;
    }
  }

  if (soma !== valorPago) {
    return {
      ok: false,
      error: "A soma das formas de pagamento precisa bater exatamente com o valor a receber.",
    };
  }

  return { ok: true, formaPrincipal: fromFormaPagamentoComanda(maiorForma) };
}

export type MapaValoresCaixa = Record<FormaPagamentoComanda, number>;

export function emptyMapaValoresCaixa(): MapaValoresCaixa {
  return {
    pix: 0,
    credito: 0,
    debito: 0,
    dinheiro: 0,
    vale_presente: 0,
    outro: 0,
  };
}

/**
 * Calcula a diferença por forma e no total na conferência diária de caixa (B13).
 * Gorjetas entram em linha separada e NUNCA se misturam ao faturamento.
 */
export function calcularConferenciaCaixa(params: {
  esperado: Partial<MapaValoresCaixa>;
  conferido: Partial<MapaValoresCaixa>;
  gorjetasEsperadasCentavos?: number;
  gorjetasConferidasCentavos?: number;
}): {
  diferencasPorForma: MapaValoresCaixa;
  totalEsperadoCentavos: number;
  totalConferidoCentavos: number;
  diferencaTotalCentavos: number;
  diferencaGorjetasCentavos: number;
} {
  const diferencas = emptyMapaValoresCaixa();
  let totalEsperado = 0;
  let totalConferido = 0;

  for (const { value: forma } of FORMAS_PAGAMENTO_COMANDA) {
    const esp = Math.max(0, Math.trunc(params.esperado[forma] ?? 0));
    const conf = Math.max(0, Math.trunc(params.conferido[forma] ?? 0));
    diferencas[forma] = conf - esp;
    totalEsperado += esp;
    totalConferido += conf;
  }

  const gEsp = Math.max(0, Math.trunc(params.gorjetasEsperadasCentavos ?? 0));
  const gConf = Math.max(0, Math.trunc(params.gorjetasConferidasCentavos ?? gEsp));

  return {
    diferencasPorForma: diferencas,
    totalEsperadoCentavos: totalEsperado,
    totalConferidoCentavos: totalConferido,
    diferencaTotalCentavos: totalConferido - totalEsperado,
    diferencaGorjetasCentavos: gConf - gEsp,
  };
}
