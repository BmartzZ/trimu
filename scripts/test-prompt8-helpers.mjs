import assert from "node:assert/strict";
import {
  calcularOcupacaoAgendaPct,
  calcularRitmoMeta,
  calcularVariacaoPct,
  getMonthDateRange,
  getPreviousMesAno,
} from "../src/lib/panel-metrics.ts";

// Variação %
assert.equal(calcularVariacaoPct(150, 100), 50);
assert.equal(calcularVariacaoPct(75, 100), -25);
assert.equal(calcularVariacaoPct(0, 0), 0);
assert.equal(calcularVariacaoPct(100, 0), null);

// Ritmo de metas
const batida = calcularRitmoMeta({
  realizado: 10500,
  meta: 10000,
  diaAtual: 20,
  totalDiasMes: 30,
});
assert.equal(batida.status, "batida");
assert.equal(batida.falta, 0);

const noRitmo = calcularRitmoMeta({
  realizado: 4800,
  meta: 10000,
  diaAtual: 15,
  totalDiasMes: 30,
});
assert.equal(noRitmo.status, "no_ritmo");
assert.equal(noRitmo.falta, 5200);

const atencao = calcularRitmoMeta({
  realizado: 3200,
  meta: 10000,
  diaAtual: 15,
  totalDiasMes: 30,
});
assert.equal(atencao.status, "atencao");

const atrasado = calcularRitmoMeta({
  realizado: 1000,
  meta: 10000,
  diaAtual: 15,
  totalDiasMes: 30,
});
assert.equal(atrasado.status, "atrasado");

const semMeta = calcularRitmoMeta({
  realizado: 500,
  meta: 0,
  diaAtual: 15,
  totalDiasMes: 30,
});
assert.equal(semMeta.status, "sem_meta");

// Ocupação
assert.equal(calcularOcupacaoAgendaPct(0, 600), 0);
assert.equal(calcularOcupacaoAgendaPct(300, 600), 50);
assert.equal(calcularOcupacaoAgendaPct(700, 600), 100);
assert.equal(calcularOcupacaoAgendaPct(120, 0), 0);

// Meses
assert.equal(getPreviousMesAno("2026-01"), "2025-12");
assert.equal(getPreviousMesAno("2026-12"), "2026-11");
assert.deepEqual(getMonthDateRange("2026-02"), {
  inicio: "2026-02-01",
  fim: "2026-02-28",
  totalDias: 28,
});

console.log("✅ Todos os testes do Prompt 8 (variação %, metas, ritmo e ocupação) passaram!");
