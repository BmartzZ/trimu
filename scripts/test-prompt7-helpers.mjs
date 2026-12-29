import assert from "node:assert/strict";
import {
  calcularMinimoGarantidoMensal,
  calcularDataVencimentoClube,
  calcularRateioClubeExato,
  calcularComissaoClubeHalfUp,
  diffDaysDateStr,
} from "../src/lib/club-and-minimum.ts";

// ============================================================
// Tabela 5.3 EXATA (mínimo R$ 4.500, comissão 50%) — so_servicos
// ============================================================
const c6000 = calcularMinimoGarantidoMensal({
  moduloAtivo: true,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "so_servicos",
  comissaoServicosCentavos: 300000, // 50% de R$ 6.000
  comissaoProdutosCentavos: 0,
  comissaoClubeCentavos: 0,
});
assert.equal(c6000.aplicado, true);
assert.equal(c6000.complementoCentavos, 150000);
assert.equal(c6000.totalFinalCentavos, 450000);

const c9000 = calcularMinimoGarantidoMensal({
  moduloAtivo: true,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "so_servicos",
  comissaoServicosCentavos: 450000, // 50% de R$ 9.000
  comissaoProdutosCentavos: 0,
  comissaoClubeCentavos: 0,
});
assert.equal(c9000.aplicado, false);
assert.equal(c9000.complementoCentavos, 0);
assert.equal(c9000.totalFinalCentavos, 450000);

const c12000 = calcularMinimoGarantidoMensal({
  moduloAtivo: true,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "so_servicos",
  comissaoServicosCentavos: 600000, // 50% de R$ 12.000
  comissaoProdutosCentavos: 0,
  comissaoClubeCentavos: 0,
});
assert.equal(c12000.aplicado, false);
assert.equal(c12000.complementoCentavos, 0);
assert.equal(c12000.totalFinalCentavos, 600000);

// Base padrão: servicos_produtos_clube (deduzida UMA ÚNICA VEZ)
const padraoAcima = calcularMinimoGarantidoMensal({
  moduloAtivo: true,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "servicos_produtos_clube",
  comissaoServicosCentavos: 300000,
  comissaoProdutosCentavos: 50000,
  comissaoClubeCentavos: 120000,
});
assert.equal(padraoAcima.aplicado, false);
assert.equal(padraoAcima.totalFinalCentavos, 470000);
assert.equal(padraoAcima.complementoCentavos, 0);

const padraoAbaixo = calcularMinimoGarantidoMensal({
  moduloAtivo: true,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "servicos_produtos_clube",
  comissaoServicosCentavos: 300000,
  comissaoProdutosCentavos: 20000,
  comissaoClubeCentavos: 30000,
});
assert.equal(padraoAbaixo.aplicado, true);
assert.equal(padraoAbaixo.complementoCentavos, 100000);
assert.equal(padraoAbaixo.totalFinalCentavos, 450000);

// Módulo desligado ignora mínimo
const desligado = calcularMinimoGarantidoMensal({
  moduloAtivo: false,
  barbeiroMinimoAtivo: true,
  minimoValorCentavos: 450000,
  base: "servicos_produtos_clube",
  comissaoServicosCentavos: 300000,
  comissaoProdutosCentavos: 0,
  comissaoClubeCentavos: 0,
});
assert.equal(desligado.aplicado, false);
assert.equal(desligado.totalFinalCentavos, 300000);

// ============================================================
// Clube 5.4 / 5.6: comissão mensalidade & rateio exato R$ 144,95
// ============================================================
assert.equal(calcularComissaoClubeHalfUp(28990, 50), 14495);

const rateio = calcularRateioClubeExato({
  comissaoTotalCentavos: 14495,
  visitasPorBarbeiro: [
    { barbeiroId: "barb-a", visitas: 3 },
    { barbeiroId: "barb-b", visitas: 1 },
  ],
  barbeiroVendedorId: "barb-a",
});
const shareA = rateio.find((r) => r.barbeiroId === "barb-a");
const shareB = rateio.find((r) => r.barbeiroId === "barb-b");
assert.equal(shareA?.comissaoCentavos, 10871); // R$ 108,71
assert.equal(shareB?.comissaoCentavos, 3624); // R$ 36,24
assert.equal(
  rateio.reduce((s, r) => s + r.comissaoCentavos, 0),
  14495
);

// Rateio sem visitas volta 100% ao vendedor
const semVisitas = calcularRateioClubeExato({
  comissaoTotalCentavos: 14495,
  visitasPorBarbeiro: [],
  barbeiroVendedorId: "vendedor-x",
});
assert.equal(semVisitas.length, 1);
assert.equal(semVisitas[0].barbeiroId, "vendedor-x");
assert.equal(semVisitas[0].comissaoCentavos, 14495);

// Renovação antecipada (5.6): começa sempre na data do novo pagamento!
assert.equal(calcularDataVencimentoClube("2026-12-25", 30), "2027-01-24");
assert.equal(calcularDataVencimentoClube("2026-12-01", 30), "2026-12-31");
assert.equal(diffDaysDateStr("2026-12-26", "2026-12-31"), 5);

console.log(
  "✅ Todos os testes do Prompt 7 (Tabela 5.3, base padrão, Clube 5.4/5.6, rateio 144,95 e renovação) passaram!"
);
