import assert from "node:assert/strict";

// Replica idêntica dos helpers puros de money-half-up.ts e service-categories.ts
// para execução rápida sem build/transpilador (node scripts/test-fase2-helpers.mjs).
import {
  roundHalfUpCentavos,
  roundHalfUpDecimalString,
  calcularPercentualHalfUpCentavos,
  calcularComissaoComTaxas,
  centavosToDecimalString,
} from "../src/lib/money-half-up.ts";
import { sugerirCategoriaServico } from "../src/lib/service-categories.ts";

// 1) Testes clássicos IEEE-754 onde Math.round(x * 100) erra
assert.equal(roundHalfUpDecimalString("1.005"), "1.01");
assert.equal(roundHalfUpDecimalString("10.125"), "10.13");
assert.equal(roundHalfUpDecimalString("2.505"), "2.51");
assert.equal(roundHalfUpDecimalString("35.855"), "35.86");
assert.equal(roundHalfUpCentavos("1.004"), 100);
assert.equal(roundHalfUpCentavos("1.005"), 101);
assert.equal(roundHalfUpCentavos("0.005"), 1);
assert.equal(roundHalfUpCentavos("0.004"), 0);
assert.equal(roundHalfUpDecimalString("-1.005"), "-1.01");
assert.equal(centavosToDecimalString(12345), "123.45");
assert.equal(centavosToDecimalString(50), "0.50");

// 2) Percentuais e taxas com HALF-UP exato
// R$ 10,05 * 50% = R$ 5,025 -> R$ 5,03 (503 centavos)
assert.equal(calcularPercentualHalfUpCentavos(1005, 50), 503);
// R$ 1,00 * 33.5% = R$ 0,335 -> R$ 0,34 (34 centavos)
assert.equal(calcularPercentualHalfUpCentavos(100, "33.5"), 34);
// R$ 100,00 * 0% = 0
assert.equal(calcularPercentualHalfUpCentavos(10000, 0), 0);

// 3) Comissão com/sem desconto de taxas
const semDesconto = calcularComissaoComTaxas({
  valorPagoCentavos: 10000,
  pctComissao: 50,
  impostoPct: 6,
  taxaCartaoPct: 3,
  descontarTaxasAntesComissao: false,
});
assert.deepEqual(semDesconto, {
  impostoCentavos: 600,
  taxaCartaoCentavos: 300,
  baseComissaoCentavos: 10000,
  comissaoCentavos: 5000,
});

const comDesconto = calcularComissaoComTaxas({
  valorPagoCentavos: 10000,
  pctComissao: 50,
  impostoPct: 6,
  taxaCartaoPct: 3,
  descontarTaxasAntesComissao: true,
});
assert.deepEqual(comDesconto, {
  impostoCentavos: 600,
  taxaCartaoCentavos: 300,
  baseComissaoCentavos: 9100,
  comissaoCentavos: 4550,
});

// 4) Sugestão automática das 10 categorias + fallback 'outro'
assert.equal(sugerirCategoriaServico("Corte degradê"), "corte");
assert.equal(sugerirCategoriaServico("Barba completa"), "barba");
assert.equal(sugerirCategoriaServico("Corte + Barba"), "corte_barba");
assert.equal(sugerirCategoriaServico("Combo Premium"), "corte_barba");
assert.equal(sugerirCategoriaServico("Sobrancelha na pinça"), "sobrancelha");
assert.equal(sugerirCategoriaServico("Pezinho e acabamento"), "acabamento");
assert.equal(sugerirCategoriaServico("Hidratação capilar"), "hidratacao");
assert.equal(sugerirCategoriaServico("Limpeza de pele"), "limpeza_pele");
assert.equal(sugerirCategoriaServico("Platinado / Nevou"), "coloracao");
assert.equal(sugerirCategoriaServico("Pigmentação de barba"), "pigmentacao");
assert.equal(sugerirCategoriaServico("Pomada matte"), "outro");
assert.equal(sugerirCategoriaServico(""), "outro");

console.log("✅ Todos os testes de money-half-up e sugerirCategoriaServico passaram!");
