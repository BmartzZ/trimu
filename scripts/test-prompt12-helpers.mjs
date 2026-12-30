import assert from "node:assert/strict";
import {
  buildHistoricoChave,
  filtrarAgendamentosFinanceiro,
  normalizeStatusHistorico,
  parseDataFlexivel,
  parseHoraFlexivel,
  parseValorCentavosFlexivel,
  processHistoricoRows,
} from "../src/lib/historico-import.ts";
import {
  avaliarStatusVale,
  calcularFaturamentoSemDuplaContagem,
  calcularUsoValePresente,
  gerarCodigoValePresente,
  normalizeCodigoVale,
} from "../src/lib/vales-presente.ts";
import { calcularComissaoExtrasComandaHalfUp } from "../src/lib/items-and-cash.ts";

// ==========================================================
// B6 — Importação de histórico (parsing, duplicidade e filtro)
// ==========================================================
assert.equal(parseDataFlexivel("15/11/2026"), "2026-11-15");
assert.equal(parseDataFlexivel("2026-11-15"), "2026-11-15");
assert.equal(parseDataFlexivel("15/11/26"), "2026-11-15");
assert.equal(parseDataFlexivel("31/02/2026"), null);

assert.equal(parseHoraFlexivel("9:30"), "09:30");
assert.equal(parseHoraFlexivel("14:05:00"), "14:05");
assert.equal(parseHoraFlexivel("18h15"), "18:15");
assert.equal(parseHoraFlexivel("25:00"), null);

assert.equal(parseValorCentavosFlexivel("R$ 59,90"), 5990);
assert.equal(parseValorCentavosFlexivel("1.250,50"), 125050);
assert.equal(parseValorCentavosFlexivel("95.00"), 9500);
assert.equal(parseValorCentavosFlexivel(""), 0);

assert.equal(normalizeStatusHistorico("Concluído"), "concluido");
assert.equal(normalizeStatusHistorico("Não veio"), "falta");
assert.equal(normalizeStatusHistorico("Cancelado pelo cliente"), "cancelado");
assert.equal(normalizeStatusHistorico("Agendado"), "agendado");

const chaveA = buildHistoricoChave({
  data: "2026-11-15",
  hora: "14:00",
  barbeiroKey: "b1",
  clienteKey: "c1",
});

const preview = processHistoricoRows({
  rows: [
    ["15/11/2026", "14:00", "Rafael", "João Silva", "11999998888", "Corte", "55,00", "Concluído"],
    ["15/11/2026", "14:00", "Rafael", "João Silva", "11999998888", "Corte", "55,00", "Concluído"], // dup planilha
    ["16/11/2026", "15:00", "Inexistente", "João Silva", "11999998888", "Corte", "55,00", "Concluído"], // erro barbeiro
    ["17/11/2026", "16:00", "Rafael", "Novo Cliente", "11988887777", "Barba", "45,00", "Concluído"], // novo cliente
    ["18/11/2026", "10:00", "Rafael", "João Silva", "11999998888", "Corte", "55,00", "Concluído"], // dup banco
  ],
  mapping: {
    data: 0,
    hora: 1,
    barbeiro: 2,
    cliente_nome: 3,
    cliente_telefone: 4,
    servico: 5,
    valor: 6,
    status: 7,
    observacoes: -1,
  },
  barbeiros: [{ id: "b1", nome: "Rafael Souza", apelido: "Rafael" }],
  servicos: [{ id: "s1", nome: "Corte", preco_centavos: 5500, duracao_min: 30 }],
  clientes: [{ id: "c1", nome: "João Silva", telefone_normalizado: "11999998888" }],
  existingKeys: new Set([
    buildHistoricoChave({ data: "2026-11-18", hora: "10:00", barbeiroKey: "b1", clienteKey: "c1" }),
  ]),
  criarClientesFaltantes: true,
});

assert.equal(preview.resumo.novos, 2);
assert.equal(preview.resumo.duplicados_planilha, 1);
assert.equal(preview.resumo.duplicados_banco, 1);
assert.equal(preview.resumo.erros, 1);
assert.equal(preview.resumo.clientes_a_criar, 1);
assert.equal(preview.itens[0].chave, chaveA);

// Regra crítica B6: histórico importado NÃO entra no faturamento/comissão por padrão!
const mixedRows = [
  { id: "1", valor_total_centavos: 5500, importado_historico: false },
  { id: "2", valor_total_centavos: 9500, importado_historico: true },
  { id: "3", valor_total_centavos: 4500 },
];
assert.equal(
  filtrarAgendamentosFinanceiro(mixedRows, false).reduce((s, r) => s + r.valor_total_centavos, 0),
  10000
);
assert.equal(
  filtrarAgendamentosFinanceiro(mixedRows, true).reduce((s, r) => s + r.valor_total_centavos, 0),
  19500
);

// ==========================================================
// B14 — Vale-presente pago (regra 5.6: zero dupla contagem!)
// ==========================================================
const cod = gerarCodigoValePresente();
assert.match(cod, /^VP-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
assert.equal(normalizeCodigoVale("  vp-abcd-2345 "), "VP-ABCD-2345");

assert.equal(
  avaliarStatusVale({ status: "ativo", saldoCentavos: 4000, dataValidade: "2027-01-01", todayStr: "2026-12-30" }),
  "ativo"
);
assert.equal(
  avaliarStatusVale({ status: "ativo", saldoCentavos: 0, dataValidade: "2027-01-01", todayStr: "2026-12-30" }),
  "esgotado"
);
assert.equal(
  avaliarStatusVale({ status: "ativo", saldoCentavos: 5000, dataValidade: "2026-12-01", todayStr: "2026-12-30" }),
  "expirado"
);
assert.equal(
  avaliarStatusVale({ status: "cancelado", saldoCentavos: 5000, dataValidade: "2027-01-01", todayStr: "2026-12-30" }),
  "cancelado"
);

// Cenário exato do prompt:
// 1) Venda vale R$ 100,00 -> entra R$ 100,00 no faturamento (sem comissão ainda).
// 2) Uso R$ 60,00 numa comanda de R$ 60,00 -> saldo R$ 40,00, faturamento TOTAL permanece R$ 100,00 (NÃO R$ 160,00!)
const uso1 = calcularUsoValePresente({
  totalComandaCentavos: 6000,
  saldoValeCentavos: 10000,
  valorSolicitadoCentavos: 6000,
});
assert.equal(uso1.ok, true);
if (uso1.ok) {
  assert.equal(uso1.valorAbatidoValeCentavos, 6000);
  assert.equal(uso1.complementoCentavos, 0);
  assert.equal(uso1.faturamentoNovoComandaCentavos, 0);
  assert.equal(uso1.saldoRestanteValeCentavos, 4000);
  assert.equal(uso1.baseComissaoBarbeiroCentavos, 6000);
  assert.equal(uso1.novoStatusVale, "ativo");
}

const fatPosUso1 = calcularFaturamentoSemDuplaContagem({
  vendasValesCentavos: 10000,
  receitaComandasBrutaCentavos: 6000,
  totalUsosValeAbatidosCentavos: 6000,
});
assert.equal(fatPosUso1.faturamentoTotalCentavos, 10000); // ZERO dupla contagem!

// 3) Uso do saldo restante R$ 40,00 numa comanda de R$ 95,00 -> complemento R$ 55,00 no Pix!
const uso2 = calcularUsoValePresente({
  totalComandaCentavos: 9500,
  saldoValeCentavos: 4000,
  valorSolicitadoCentavos: 4000,
});
assert.equal(uso2.ok, true);
if (uso2.ok) {
  assert.equal(uso2.complementoCentavos, 5500);
  assert.equal(uso2.faturamentoNovoComandaCentavos, 5500);
  assert.equal(uso2.saldoRestanteValeCentavos, 0);
  assert.equal(uso2.baseComissaoBarbeiroCentavos, 9500);
  assert.equal(uso2.novoStatusVale, "esgotado");
}

const fatPosUso2 = calcularFaturamentoSemDuplaContagem({
  vendasValesCentavos: 10000,
  receitaComandasBrutaCentavos: 6000 + 9500,
  totalUsosValeAbatidosCentavos: 6000 + 4000,
});
assert.equal(fatPosUso2.faturamentoTotalCentavos, 15500); // R$ 100 (vale) + R$ 55 (complemento)!

// 4) Comissão barbeiro: vale_presente gera comissão NORMAL (R$ 60 @ 50% = R$ 30); voucher_cortesia = R$ 0!
const comVale = calcularComissaoExtrasComandaHalfUp({
  precoServicoCentavos: 6000,
  valorPagoCentavos: 0,
  extras: [],
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "vale_presente",
});
assert.equal(comVale.comissaoTotalCentavos, 3000);

const comCortesia = calcularComissaoExtrasComandaHalfUp({
  precoServicoCentavos: 6000,
  valorPagoCentavos: 0,
  extras: [],
  pctServico: 50,
  pctExtra: 50,
  motivoAjuste: "voucher_cortesia",
});
assert.equal(comCortesia.comissaoTotalCentavos, 0);

// 5) Bloqueia tentativa de usar mais que o saldo
const usoExcedido = calcularUsoValePresente({
  totalComandaCentavos: 10000,
  saldoValeCentavos: 4000,
  valorSolicitadoCentavos: 5000,
});
assert.equal(usoExcedido.ok, false);

console.log("Prompt 12 unit tests PASS (B6 histórico + B14 vale-presente zero dupla contagem).");
