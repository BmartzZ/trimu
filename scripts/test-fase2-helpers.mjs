import assert from "node:assert/strict";

// Replica idêntica dos helpers puros de money-half-up.ts e service-categories.ts
// para execução rápida sem build/transpilador (node scripts/test-fase2-helpers.mjs).
import {
  roundHalfUpCentavos,
  roundHalfUpDecimalString,
  calcularPercentualHalfUpCentavos,
  calcularComissaoComTaxas,
  calcularComandaHalfUp,
  centavosToDecimalString,
} from "../src/lib/money-half-up.ts";
import { sugerirCategoriaServico } from "../src/lib/service-categories.ts";
import {
  formatPhoneBR,
  isInternationalPhone,
  normalizePhoneBR,
} from "../src/lib/phone.ts";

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

// 5) Prompt 3 — Comanda editável, motivo obrigatório e regras de comissão (HALF-UP)
// Caso 1: R$ 59,90 -> R$ 40,00 com motivo 'desconto' (50% = R$ 20,00)
const desc40 = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 4000,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "desconto",
});
assert.equal(desc40.valorTabelaCentavos, 5990);
assert.equal(desc40.descontoCentavos, 1990);
assert.equal(desc40.valorPagoCentavos, 4000);
assert.equal(desc40.comissaoTotalCentavos, 2000);
assert.equal(desc40.erroValidacao, null);

// Caso 2: R$ 59,90 -> R$ 0,00 sem motivo (bloqueado!)
const zeroSemMotivo = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 0,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: null,
});
assert.equal(zeroSemMotivo.exigeMotivo, true);
assert.ok(zeroSemMotivo.erroValidacao?.includes("zerada"));

// Caso 3: R$ 59,90 -> R$ 40,00 sem motivo (bloqueado!)
const descSemMotivo = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 4000,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: null,
});
assert.equal(descSemMotivo.exigeMotivo, true);
assert.ok(descSemMotivo.erroValidacao?.includes("desconto"));

// Caso 4: R$ 0,00 com 'outro' sem texto livre (bloqueado!)
const outroSemTexto = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 0,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "outro",
  obsComanda: " ",
});
assert.ok(outroSemTexto.erroValidacao?.includes("Outro"));

// Caso 5: R$ 0,00 'voucher_cortesia' -> comissão R$ 0,00
const cortesia = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 0,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "voucher_cortesia",
});
assert.equal(cortesia.erroValidacao, null);
assert.equal(cortesia.comissaoTotalCentavos, 0);

// Caso 6: R$ 0,00 'vale_presente' pago -> comissão sobre valor de tabela (R$ 29,95)
const valePresente = calcularComandaHalfUp({
  precoServicoCentavos: 5990,
  extrasValorCentavos: 0,
  extrasComissaoCentavos: 0,
  valorPagoCentavos: 0,
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "vale_presente",
});
assert.equal(valePresente.erroValidacao, null);
assert.equal(valePresente.comissaoTotalCentavos, 2995);

// Caso 7: Comanda com desconto e extras proporcionais (serviço 60 + extra 40 = 100, pago 80)
const comExtras = calcularComandaHalfUp({
  precoServicoCentavos: 6000,
  extrasValorCentavos: 4000,
  extrasComissaoCentavos: 1200,
  valorPagoCentavos: 8000,
  pctServico: 50,
  pctExtra: 30,
  motivoAjuste: "desconto",
});
// pagoServ = 4800 (50% = 2400), pagoExt = 3200 (30% = 960), total = 3360
assert.equal(comExtras.comissaoServicoCentavos, 2400);
assert.equal(comExtras.comissaoExtrasCentavos, 960);
assert.equal(comExtras.comissaoTotalCentavos, 3360);

// 6) Prompt 4 (B11) — Telefones internacionais (12–15 dígitos) preservados sem corte!
assert.equal(normalizePhoneBR("(11) 98765-4321"), "5511987654321");
assert.equal(formatPhoneBR("5511987654321"), "(11) 98765-4321");
assert.equal(normalizePhoneBR("+351 912 345 678"), "351912345678");
assert.equal(isInternationalPhone("+351912345678"), true);
assert.equal(formatPhoneBR("+351912345678"), "+351912345678");
assert.equal(normalizePhoneBR("+44 7700 900123"), "447700900123");
assert.equal(formatPhoneBR("447700900123"), "+447700900123");
assert.equal(normalizePhoneBR("+1 415 555 0199"), "14155550199");
assert.equal(isInternationalPhone("+1 415 555 0199"), true);
assert.equal(formatPhoneBR("+1 415 555 0199"), "+14155550199");

console.log("✅ Todos os testes de money-half-up, sugerirCategoriaServico, calcularComandaHalfUp e phone (B11) passaram!");
