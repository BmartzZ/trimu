import assert from "node:assert/strict";
import {
  computePinLockoutState,
  hashPin,
  isValidPinFormat,
  verifyPin,
} from "../src/lib/security/pin.ts";
import { buildPartialPatch } from "../src/lib/patch-diff.ts";
import { calcularBreakdownLucroB9 } from "../src/lib/profit-b9.ts";

// ============================================================
// 1) Testes PIN scrypt e Lockout (B2 + S6)
// ============================================================
assert.equal(isValidPinFormat("1234"), true);
assert.equal(isValidPinFormat("123"), false);
assert.equal(isValidPinFormat("12ab"), false);

const hash = hashPin("4829");
assert.ok(hash.startsWith("scrypt:"));
assert.equal(verifyPin("4829", hash), true);
assert.equal(verifyPin("4828", hash), false);
assert.equal(verifyPin("abcd", hash), false);

const baseNow = Date.UTC(2026, 11, 29, 12, 0, 0);

// Erros 1 a 4 mantêm desbloqueado
let state = computePinLockoutState({
  tentativasErradas: 0,
  bloqueadoAteIso: null,
  nowMs: baseNow,
  acertou: false,
});
assert.equal(state.bloqueado, false);
assert.equal(state.tentativasErradas, 1);
assert.equal(state.tentativasRestantes, 4);

state = computePinLockoutState({
  tentativasErradas: 3,
  bloqueadoAteIso: null,
  nowMs: baseNow,
  acertou: false,
});
assert.equal(state.bloqueado, false);
assert.equal(state.tentativasErradas, 4);
assert.equal(state.tentativasRestantes, 1);

// 5º erro bloqueia por 15 min
state = computePinLockoutState({
  tentativasErradas: 4,
  bloqueadoAteIso: null,
  nowMs: baseNow,
  bloqueioMin: 15,
  acertou: false,
});
assert.equal(state.bloqueado, true);
assert.equal(state.bloqueouAgora, true);
assert.equal(state.tentativasRestantes, 0);
assert.equal(state.minutosRestantes, 15);
assert.ok(state.bloqueadoAteIso);

// Durante o bloqueio, até o PIN certo é recusado
const lockedCheck = computePinLockoutState({
  tentativasErradas: 5,
  bloqueadoAteIso: state.bloqueadoAteIso,
  nowMs: baseNow + 5 * 60_000,
  acertou: true,
});
assert.equal(lockedCheck.permitido, false);
assert.equal(lockedCheck.bloqueado, true);
assert.equal(lockedCheck.minutosRestantes, 10);

// Após expirar os 15 min, PIN certo libera e zera tentativas
const afterExpiry = computePinLockoutState({
  tentativasErradas: 5,
  bloqueadoAteIso: state.bloqueadoAteIso,
  nowMs: baseNow + 16 * 60_000,
  acertou: true,
});
assert.equal(afterExpiry.permitido, true);
assert.equal(afterExpiry.bloqueado, false);
assert.equal(afterExpiry.tentativasErradas, 0);

// ============================================================
// 2) Testes PATCH parcial (B10)
// ============================================================
const baseConfig = {
  nome: "Barbearia A",
  slug: "barbearia-a",
  intervalo_grade_min: 30,
  dias_cliente_sumido: 30,
};
const samePatch = buildPartialPatch(baseConfig, { ...baseConfig });
assert.equal(samePatch.hasChanges, false);
assert.deepEqual(samePatch.patch, {});

const partial = buildPartialPatch(baseConfig, {
  ...baseConfig,
  dias_cliente_sumido: 45,
});
assert.equal(partial.hasChanges, true);
assert.deepEqual(partial.patch, { dias_cliente_sumido: 45 });
assert.deepEqual(partial.changedKeys, ["dias_cliente_sumido"]);

// ============================================================
// 3) Testes cálculo B9 (Imposto + Taxa cartão % no Lucro Líquido)
// ============================================================
// Cenário A: descontar_taxas_antes_comissao = false (padrão)
// Bruto R$ 1.000,00 | Cartão R$ 500,00 @ 3% (= R$ 15,00) | Imposto 6% s/ bruto (= R$ 60,00)
// Comissão 50% (= R$ 500,00) | Custos fixos R$ 200,00
// Lucro = 1000 - 15 - 60 - 500 - 200 = R$ 225,00
const b9False = calcularBreakdownLucroB9({
  faturamentoBrutoCentavos: 100_000,
  baseCartaoCentavos: 50_000,
  comissaoOriginalCentavos: 50_000,
  custosFixosPeriodoCentavos: 20_000,
  impostoPercentual: 6,
  taxaCartaoPercentual: 3,
  descontarTaxasAntesComissao: false,
});
assert.equal(b9False.taxaCartaoCentavos, 1_500);
assert.equal(b9False.impostoCentavos, 6_000);
assert.equal(b9False.comissaoEfetivaCentavos, 50_000);
assert.equal(b9False.lucroLiquidoCentavos, 22_500);

// Cenário B: descontar_taxas_antes_comissao = true
// Taxas totais = R$ 75,00 -> base líquida = R$ 925,00 -> comissão efetiva = 50000 * 92500 / 100000 = R$ 462,50
// Lucro = 1000 - 15 - 60 - 462,50 - 200 = R$ 262,50
const b9True = calcularBreakdownLucroB9({
  faturamentoBrutoCentavos: 100_000,
  baseCartaoCentavos: 50_000,
  comissaoOriginalCentavos: 50_000,
  custosFixosPeriodoCentavos: 20_000,
  impostoPercentual: 6,
  taxaCartaoPercentual: 3,
  descontarTaxasAntesComissao: true,
});
assert.equal(b9True.comissaoEfetivaCentavos, 46_250);
assert.equal(b9True.economiaComissaoTaxasCentavos, 3_750);
assert.equal(b9True.lucroLiquidoCentavos, 26_250);

console.log("✅ Todos os testes do Prompt 5 (PIN lockout/scrypt, B10 patch e B9 lucro) passaram!");
