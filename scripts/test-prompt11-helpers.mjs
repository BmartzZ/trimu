import assert from "node:assert/strict";
import {
  calcularPerdaFaltas,
  calcularPrecoPorBarbeiros,
  DEFAULT_PRECOS_PDF,
  deveMostrarAvaliacoesSite,
  estaNoHorarioAtendimento,
} from "../src/lib/marketing-config.ts";

// Preços do PDF de Marca (R$ 50 autônomo · R$ 85 2 · R$ 145 3–5 · >5 sob consulta)
assert.deepEqual(calcularPrecoPorBarbeiros(1, DEFAULT_PRECOS_PDF), {
  sobConsulta: false,
  preco: 50,
  label: "Autônomo",
});
assert.deepEqual(calcularPrecoPorBarbeiros(2, DEFAULT_PRECOS_PDF), {
  sobConsulta: false,
  preco: 85,
  label: "2 pessoas",
});
assert.equal(calcularPrecoPorBarbeiros(3, DEFAULT_PRECOS_PDF).preco, 145);
assert.equal(calcularPrecoPorBarbeiros(5, DEFAULT_PRECOS_PDF).preco, 145);
assert.equal(calcularPrecoPorBarbeiros(6, DEFAULT_PRECOS_PDF).sobConsulta, true);

// Calculadora de faltas
assert.deepEqual(calcularPerdaFaltas(10, 60), { mensal: 600, anual: 7200 });
assert.deepEqual(calcularPerdaFaltas(0, 50), { mensal: 0, anual: 0 });

// Avaliações (<3 escondido)
assert.equal(deveMostrarAvaliacoesSite(0), false);
assert.equal(deveMostrarAvaliacoesSite(2), false);
assert.equal(deveMostrarAvaliacoesSite(3), true);

// Horário comercial (UTC -> America/Sao_Paulo = -3h)
assert.equal(estaNoHorarioAtendimento(new Date("2026-12-30T14:00:00Z"), 9, 18), true); // Qua 11h
assert.equal(estaNoHorarioAtendimento(new Date("2026-12-30T23:00:00Z"), 9, 18), false); // Qua 20h
assert.equal(estaNoHorarioAtendimento(new Date("2026-12-27T15:00:00Z"), 9, 18), false); // Domingo

console.log("✅ Todos os testes do Prompt 11 (Site de Vendas Trimmu) passaram!");
