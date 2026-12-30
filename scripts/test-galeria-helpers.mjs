import assert from "node:assert/strict";
import {
  deveAnimarCarrossel,
  resolverStatusInicialFoto,
  validarConsentimentoGaleria,
  validarLimiteGaleria,
} from "../src/lib/galeria-rules.ts";

// Limites (12 loja / 20 barbeiro)
assert.equal(validarLimiteGaleria({ barbeiroId: null, quantidadeAtualAtiva: 11 }).ok, true);
assert.equal(validarLimiteGaleria({ barbeiroId: null, quantidadeAtualAtiva: 12 }).ok, false);
assert.equal(validarLimiteGaleria({ barbeiroId: "b1", quantidadeAtualAtiva: 19 }).ok, true);
assert.equal(validarLimiteGaleria({ barbeiroId: "b1", quantidadeAtualAtiva: 20 }).ok, false);

// LGPD obrigatório
assert.equal(validarConsentimentoGaleria({ autorizacaoTrimu: false, semMenorIdade: true }).ok, false);
assert.equal(validarConsentimentoGaleria({ autorizacaoTrimu: true, semMenorIdade: false }).ok, false);
assert.equal(validarConsentimentoGaleria({ autorizacaoTrimu: true, semMenorIdade: true }).ok, true);

// Carrossel (<4 parado, 4+ animado)
assert.equal(deveAnimarCarrossel(0), false);
assert.equal(deveAnimarCarrossel(3), false);
assert.equal(deveAnimarCarrossel(4), true);

// Status inicial
assert.equal(resolverStatusInicialFoto("dono"), "aprovada");
assert.equal(resolverStatusInicialFoto("barbeiro"), "pendente");

console.log("✅ Todos os testes da Galeria (Etapa 1) passaram!");
