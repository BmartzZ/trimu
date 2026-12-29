import assert from "node:assert/strict";
import {
  barbeiroHabilitadoParaServicos,
  calcularResumoMultiServicos,
  ordenarCandidatosRodizio,
  podeGerenciarPeloLinkPublico,
  resolverDuracaoServicoBarbeiro,
} from "../src/lib/scheduling-rules.ts";

const vinculos = [
  { barbeiro_id: "b1", servico_id: "s1", habilitado: true, duracao_min_custom: 45 },
  { barbeiro_id: "b2", servico_id: "s2", habilitado: false, duracao_min_custom: null },
];

// B8: override de duração
assert.equal(resolverDuracaoServicoBarbeiro(30, "b1", "s1", vinculos), 45);
assert.equal(resolverDuracaoServicoBarbeiro(30, "b2", "s1", vinculos), 30);

// C2: habilitação por serviço (sem linha = habilitado por padrão)
assert.equal(barbeiroHabilitadoParaServicos("b1", ["s1", "s2"], vinculos), true);
assert.equal(barbeiroHabilitadoParaServicos("b2", ["s1"], vinculos), true);
assert.equal(barbeiroHabilitadoParaServicos("b2", ["s1", "s2"], vinculos), false);

// C6: múltiplos serviços
const multi = calcularResumoMultiServicos({
  servicos: [
    { id: "s1", nome: "Corte", duracao_min: 30, preco_centavos: 5990 },
    { id: "s2", nome: "Sobrancelha", duracao_min: 15, preco_centavos: 3000 },
  ],
  barbeiroId: "b1",
  vinculos,
});
assert.equal(multi.nomeCombinado, "Corte + Sobrancelha");
assert.equal(multi.precoTotalCentavos, 8990);
assert.equal(multi.duracaoTotalMin, 60); // 45 (override b1) + 15

// C3: rodízio justo — modo menos atendimentos
const ordemLoad = ordenarCandidatosRodizio({
  candidateIds: ["a", "b", "c"],
  modoRodizio: "menos_atendimentos",
  loadMap: new Map([["a", 4], ["b", 1], ["c", 1]]),
  ordemFilaMap: new Map([["a", 0], ["b", 1], ["c", 2]]),
  ultimaAtribuicaoMap: new Map([
    ["a", "2026-12-29T10:00:00Z"],
    ["b", "2026-12-29T12:00:00Z"],
    ["c", "2026-12-29T09:00:00Z"],
  ]),
});
assert.deepEqual(ordemLoad, ["c", "b", "a"]);

// C3: rodízio justo — modo fila_ordem (quem está há mais tempo sem receber primeiro)
const ordemFila = ordenarCandidatosRodizio({
  candidateIds: ["a", "b", "c"],
  modoRodizio: "fila_ordem",
  loadMap: new Map([["a", 1], ["b", 5], ["c", 0]]),
  ordemFilaMap: new Map([["a", 0], ["b", 1], ["c", 2]]),
  ultimaAtribuicaoMap: new Map([
    ["a", "2026-12-29T12:00:00Z"],
    ["b", null],
    ["c", "2026-12-29T11:00:00Z"],
  ]),
});
assert.deepEqual(ordemFila, ["b", "c", "a"]);

// C8: prazo mínimo de cancelamento / remarcação
const now = new Date("2026-12-29T12:00:00Z").getTime();
assert.equal(
  podeGerenciarPeloLinkPublico({
    inicioIso: "2026-12-29T15:00:00Z",
    nowMs: now,
    prazoCancelamentoHoras: 2,
  }).permitido,
  true
);
assert.equal(
  podeGerenciarPeloLinkPublico({
    inicioIso: "2026-12-29T13:30:00Z",
    nowMs: now,
    prazoCancelamentoHoras: 2,
  }).permitido,
  false
);

console.log("✅ Todos os testes do Prompt 9 (B8, C2, C3, C6, C8) passaram!");
