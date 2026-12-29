import assert from "node:assert/strict";
import {
  calcularComissaoItemHalfUp,
  calcularComissaoExtrasComandaHalfUp,
  validarPagamentosDivididos,
  calcularConferenciaCaixa,
  toFormaPagamentoComanda,
  fromFormaPagamentoComanda,
} from "../src/lib/items-and-cash.ts";
import { calcularBreakdownLucroB9 } from "../src/lib/profit-b9.ts";

// ============================================================
// Tabela 5.2 EXATA (PDF 1 — Avaliação Trimu VOSS)
// ============================================================
// Pomada Brilho: 45,00 - 17,90 = 27,10 → 50% = 13,55 | 35% = 9,49 (half-up de 9,485)
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 4500,
    precoCustoUnitCentavos: 1790,
    quantidade: 1,
    pctComissao: 50,
  }).comissaoCentavos,
  1355
);
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 4500,
    precoCustoUnitCentavos: 1790,
    quantidade: 1,
    pctComissao: 35,
  }).comissaoCentavos,
  949
);

// Pomada Matte: 50,00 - 19,90 = 30,10 → 50% = 15,05 | 35% = 10,54 (half-up de 10,535)
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 5000,
    precoCustoUnitCentavos: 1990,
    quantidade: 1,
    pctComissao: 50,
  }).comissaoCentavos,
  1505
);
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 5000,
    precoCustoUnitCentavos: 1990,
    quantidade: 1,
    pctComissao: 35,
  }).comissaoCentavos,
  1054
);

// Máscara capilar: 100,00 - 50,00 = 50,00 → 50% = 25,00 | 35% = 17,50
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 10000,
    precoCustoUnitCentavos: 5000,
    quantidade: 1,
    pctComissao: 50,
  }).comissaoCentavos,
  2500
);
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 10000,
    precoCustoUnitCentavos: 5000,
    quantidade: 1,
    pctComissao: 35,
  }).comissaoCentavos,
  1750
);

// Bebida (qualquer): SEMPRE 0,00
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "bebida",
    precoVendaUnitCentavos: 1200,
    precoCustoUnitCentavos: 400,
    quantidade: 3,
    pctComissao: 50,
  }).comissaoCentavos,
  0
);

// Produto com preço de venda <= preço de custo: 0,00
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 2000,
    precoCustoUnitCentavos: 2500,
    quantidade: 1,
    pctComissao: 50,
  }).comissaoCentavos,
  0
);
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 2000,
    precoCustoUnitCentavos: 2000,
    quantidade: 1,
    pctComissao: 50,
  }).comissaoCentavos,
  0
);

// Quantidade > 1 na Pomada Brilho (2 × 27,10 = 54,20 → 35% = 18,97 exato)
assert.equal(
  calcularComissaoItemHalfUp({
    tipo: "produto",
    precoVendaUnitCentavos: 4500,
    precoCustoUnitCentavos: 1790,
    quantidade: 2,
    pctComissao: 35,
  }).comissaoCentavos,
  1897
);

// ============================================================
// Comanda completa: 1 bebida + 1 Pomada Brilho + serviço (PDF 1 parte 7)
// ============================================================
const mixFull = calcularComissaoExtrasComandaHalfUp({
  precoServicoCentavos: 6000,
  valorPagoCentavos: 11500, // 60 + 45 + 10 bebida
  pctServico: 50,
  pctExtra: 50,
  extras: [
    {
      tipo_item: "produto",
      valor_centavos: 4500,
      preco_custo_centavos_snapshot: 1790,
      quantidade: 1,
      comissao_centavos: 1355,
    },
    {
      tipo_item: "bebida",
      valor_centavos: 1000,
      preco_custo_centavos_snapshot: 400,
      quantidade: 1,
      comissao_centavos: 0,
    },
  ],
});
assert.equal(mixFull.comissaoServicoCentavos, 3000);
assert.equal(mixFull.comissaoExtrasCentavos, 1355);
assert.equal(mixFull.comissaoTotalCentavos, 4355);

// Override manual preservado no desconto e em comanda cheia
const mixOverride = calcularComissaoExtrasComandaHalfUp({
  precoServicoCentavos: 6000,
  valorPagoCentavos: 10000, // desconto de R$ 15 sobre 115
  pctServico: 50,
  pctExtra: 50,
  extras: [
    {
      tipo_item: "produto",
      valor_centavos: 4500,
      preco_custo_centavos_snapshot: 1790,
      quantidade: 1,
      comissao_centavos: 1000,
      comissao_override: true,
    },
    {
      tipo_item: "bebida",
      valor_centavos: 1000,
      preco_custo_centavos_snapshot: 400,
      quantidade: 1,
      comissao_centavos: 0,
    },
  ],
});
assert.equal(mixOverride.comissaoExtrasCentavos, 1000);

// ============================================================
// Pagamento dividido (B13)
// ============================================================
assert.equal(
  validarPagamentosDivididos({
    valorPagoCentavos: 10000,
    pagamentos: [
      { forma: "pix", valor_centavos: 5000 },
      { forma: "credito", valor_centavos: 5000 },
    ],
  }).ok,
  true
);
assert.equal(
  validarPagamentosDivididos({
    valorPagoCentavos: 10000,
    pagamentos: [
      { forma: "pix", valor_centavos: 4000 },
      { forma: "credito", valor_centavos: 5000 },
    ],
  }).ok,
  false
);
assert.equal(
  validarPagamentosDivididos({
    valorPagoCentavos: 10000,
    pagamentos: [
      { forma: "pix", valor_centavos: 3000 },
      { forma: "credito", valor_centavos: 3000 },
      { forma: "dinheiro", valor_centavos: 4000 },
    ],
  }).ok,
  false
);
assert.equal(
  validarPagamentosDivididos({ valorPagoCentavos: 0, pagamentos: [] }).ok,
  true
);

// Mapeadores
assert.equal(toFormaPagamentoComanda("cartao_credito"), "credito");
assert.equal(toFormaPagamentoComanda("cartao_debito"), "debito");
assert.equal(fromFormaPagamentoComanda("credito"), "cartao_credito");
assert.equal(fromFormaPagamentoComanda("debito"), "cartao_debito");

// ============================================================
// Conferência de caixa e isolamento da gorjeta (B13)
// ============================================================
const conf = calcularConferenciaCaixa({
  esperado: { pix: 15000, credito: 5000, dinheiro: 10000 },
  conferido: { pix: 15000, credito: 5000, dinheiro: 9500 },
  gorjetasEsperadasCentavos: 1000,
  gorjetasConferidasCentavos: 1000,
});
assert.equal(conf.totalEsperadoCentavos, 30000);
assert.equal(conf.totalConferidoCentavos, 29500);
assert.equal(conf.diferencaTotalCentavos, -500);
assert.equal(conf.diferencasPorForma.dinheiro, -500);
assert.equal(conf.diferencaGorjetasCentavos, 0);

// Gorjeta não entra no faturamento/taxa/imposto (B9)
const semGorjeta = calcularBreakdownLucroB9({
  faturamentoBrutoCentavos: 10000, // R$ 100 sem a gorjeta de R$ 10
  baseCartaoCentavos: 5000, // split R$ 50 Pix + R$ 50 Crédito
  comissaoOriginalCentavos: 5000,
  custosFixosPeriodoCentavos: 0,
  impostoPercentual: 6,
  taxaCartaoPercentual: 3,
  descontarTaxasAntesComissao: false,
});
assert.equal(semGorjeta.taxaCartaoCentavos, 150); // 3% de R$ 50,00
assert.equal(semGorjeta.impostoCentavos, 600); // 6% de R$ 100,00
assert.equal(semGorjeta.lucroLiquidoCentavos, 4250);

console.log(
  "✅ Todos os testes do Prompt 6 (Tabela 5.2 exata, override, split, gorjeta e caixa) passaram!"
);
