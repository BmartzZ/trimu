/**
 * Helpers puros para B14 — Vale-presente pago (separado de voucher de cortesia).
 * Regra financeira 5.6:
 *   - A VENDA do vale entra UMA ÚNICA VEZ no faturamento/caixa na data da venda (sem comissão).
 *   - No USO em uma comanda: motivo_ajuste = 'vale_presente', abate saldo_atual,
 *     NÃO duplica no faturamento (apenas o complemento pago entra como receita nova),
 *     e GERA comissão normal para o barbeiro sobre o valor total do atendimento!
 *
 * Sem imports "@/" para compatibilidade direta com Node test runner.
 */

export type StatusValePresente = "ativo" | "esgotado" | "expirado" | "cancelado";

export type FormaPagamentoVale =
  | "pix"
  | "credito"
  | "debito"
  | "dinheiro"
  | "outro";

export const FORMAS_PAGAMENTO_VALE: { value: FormaPagamentoVale; label: string }[] = [
  { value: "pix", label: "Pix" },
  { value: "credito", label: "Crédito" },
  { value: "debito", label: "Débito" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "outro", label: "Outro" },
];

// Alfabeto sem caracteres ambíguos (0/O/1/I/L) para facilitar leitura no balcão
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function gerarCodigoValePresente(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `VP-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}`;
}

export function normalizeCodigoVale(raw: string): string {
  return (raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

export function avaliarStatusVale(params: {
  status: StatusValePresente;
  saldoCentavos: number;
  dataValidade: string;
  todayStr: string;
}): StatusValePresente {
  if (params.status === "cancelado") return "cancelado";
  if (params.saldoCentavos <= 0) return "esgotado";
  if (params.dataValidade < params.todayStr) return "expirado";
  return "ativo";
}

/**
 * Calcula exatamente o abatimento de vale-presente pago em uma comanda.
 * Suporta uso parcial ou total + complemento em outra forma de pagamento.
 * Garante ZERO dupla contagem financeira (regra 5.6).
 */
export function calcularUsoValePresente(params: {
  totalComandaCentavos: number;
  saldoValeCentavos: number;
  valorSolicitadoCentavos?: number | null;
}): {
  ok: true;
  valorAbatidoValeCentavos: number;
  complementoCentavos: number;
  faturamentoNovoComandaCentavos: number;
  saldoRestanteValeCentavos: number;
  baseComissaoBarbeiroCentavos: number;
  novoStatusVale: "ativo" | "esgotado";
} | {
  ok: false;
  error: string;
} {
  const totalComanda = Math.max(0, Math.trunc(params.totalComandaCentavos));
  const saldoVale = Math.max(0, Math.trunc(params.saldoValeCentavos));

  if (saldoVale <= 0) {
    return { ok: false, error: "Este vale-presente não possui saldo disponível." };
  }
  if (totalComanda <= 0) {
    return { ok: false, error: "A comanda precisa ter valor maior que R$ 0,00." };
  }

  const maxPermitido = Math.min(totalComanda, saldoVale);
  const solicitado =
    params.valorSolicitadoCentavos === undefined ||
    params.valorSolicitadoCentavos === null
      ? maxPermitido
      : Math.trunc(params.valorSolicitadoCentavos);

  if (solicitado <= 0) {
    return { ok: false, error: "Informe um valor de abatimento maior que R$ 0,00." };
  }
  if (solicitado > saldoVale) {
    return { ok: false, error: "Valor informado é maior que o saldo do vale." };
  }
  if (solicitado > totalComanda) {
    return { ok: false, error: "Valor do vale não pode ultrapassar o total da comanda." };
  }

  const complemento = totalComanda - solicitado;
  const saldoRestante = saldoVale - solicitado;

  return {
    ok: true,
    valorAbatidoValeCentavos: solicitado,
    complementoCentavos: complemento,
    // ZERO dupla contagem: só o complemento entra como receita nova!
    faturamentoNovoComandaCentavos: complemento,
    saldoRestanteValeCentavos: saldoRestante,
    // Barbeiro recebe comissão normal sobre o valor integral do atendimento!
    baseComissaoBarbeiroCentavos: totalComanda,
    novoStatusVale: saldoRestante <= 0 ? "esgotado" : "ativo",
  };
}

/**
 * Helper de auditoria/consolidação financeira:
 * Faturamento líquido = receitas de comandas (sem vale abatido) + vendas de vales pagos.
 * NUNCA soma o valor de uso do vale novamente!
 */
export function calcularFaturamentoSemDuplaContagem(params: {
  vendasValesCentavos: number;
  receitaComandasBrutaCentavos: number;
  totalUsosValeAbatidosCentavos: number;
}): {
  faturamentoComandasNovasCentavos: number;
  faturamentoTotalCentavos: number;
} {
  const vendas = Math.max(0, Math.trunc(params.vendasValesCentavos));
  const comandas = Math.max(0, Math.trunc(params.receitaComandasBrutaCentavos));
  const usosAbatidos = Math.max(0, Math.trunc(params.totalUsosValeAbatidosCentavos));

  const comandasNovas = Math.max(0, comandas - usosAbatidos);
  return {
    faturamentoComandasNovasCentavos: comandasNovas,
    faturamentoTotalCentavos: comandasNovas + vendas,
  };
}
