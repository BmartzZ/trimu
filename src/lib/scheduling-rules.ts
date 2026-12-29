/**
 * Regras puras do Prompt 9 (Onda 2):
 *   - B8: Duração customizada por (barbeiro, serviço)
 *   - C2: Serviços habilitados por barbeiro
 *   - C3: Rodízio justo no "Qualquer disponível"
 *   - C6: Múltiplos serviços no mesmo horário
 *   - C8: Prazo mínimo de cancelamento / remarcação
 *
 * Sem imports @/ para compatibilidade direta com Node test runner.
 */

export interface VinculoBarbeiroServico {
  barbeiro_id: string;
  servico_id: string;
  habilitado: boolean;
  duracao_min_custom: number | null;
}

export interface ServicoBasico {
  id: string;
  nome: string;
  duracao_min: number;
  preco_centavos: number;
}

/**
 * B8: Retorna a duração customizada do barbeiro ou a duração padrão do serviço.
 */
export function resolverDuracaoServicoBarbeiro(
  duracaoPadraoMin: number,
  barbeiroId: string,
  servicoId: string,
  vinculos: VinculoBarbeiroServico[]
): number {
  const match = vinculos.find(
    (v) => v.barbeiro_id === barbeiroId && v.servico_id === servicoId
  );
  if (match && typeof match.duracao_min_custom === "number" && match.duracao_min_custom >= 5) {
    return Math.trunc(match.duracao_min_custom);
  }
  return Math.max(5, Math.trunc(duracaoPadraoMin));
}

/**
 * C2: Sem linha explícita em barbeiro_servicos, o barbeiro permanece habilitado por padrão.
 * Para múltiplos serviços (C6), o barbeiro precisa executar TODOS os selecionados.
 */
export function barbeiroHabilitadoParaServicos(
  barbeiroId: string,
  servicoIds: string[],
  vinculos: VinculoBarbeiroServico[]
): boolean {
  for (const sid of servicoIds) {
    const match = vinculos.find(
      (v) => v.barbeiro_id === barbeiroId && v.servico_id === sid
    );
    if (match && match.habilitado === false) {
      return false;
    }
  }
  return true;
}

/**
 * C6: Calcula soma de preço, duração (com override B8) e rótulo combinado.
 */
export function calcularResumoMultiServicos(params: {
  servicos: ServicoBasico[];
  barbeiroId: string;
  vinculos: VinculoBarbeiroServico[];
}): {
  nomeCombinado: string;
  precoTotalCentavos: number;
  duracaoTotalMin: number;
} {
  const { servicos, barbeiroId, vinculos } = params;
  const nomeCombinado = servicos.map((s) => s.nome).join(" + ");
  const precoTotalCentavos = servicos.reduce(
    (sum, s) => sum + Math.max(0, Math.trunc(s.preco_centavos)),
    0
  );
  const duracaoTotalMin = servicos.reduce(
    (sum, s) =>
      sum + resolverDuracaoServicoBarbeiro(s.duracao_min, barbeiroId, s.id, vinculos),
    0
  );
  return {
    nomeCombinado,
    precoTotalCentavos,
    duracaoTotalMin: Math.max(5, duracaoTotalMin),
  };
}

/**
 * C3: Ordena candidatos livres no "Qualquer disponível":
 *  - 'fila_ordem': menor ordem_fila_rodizio -> mais tempo sem receber atribuição -> menos atendimentos no dia.
 *  - 'menos_atendimentos' (padrão): menos atendimentos no dia -> mais tempo sem atribuição -> ordem_fila_rodizio.
 */
export function ordenarCandidatosRodizio(params: {
  candidateIds: string[];
  modoRodizio: "menos_atendimentos" | "fila_ordem";
  loadMap: Map<string, number>;
  ordemFilaMap: Map<string, number>;
  ultimaAtribuicaoMap: Map<string, string | null>;
}): string[] {
  const { candidateIds, modoRodizio, loadMap, ordemFilaMap, ultimaAtribuicaoMap } = params;

  const ts = (id: string) => {
    const raw = ultimaAtribuicaoMap.get(id);
    if (!raw) return 0; // nunca atribuído = prioridade máxima
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  };

  return [...candidateIds].sort((a, b) => {
    const loadDiff = (loadMap.get(a) ?? 0) - (loadMap.get(b) ?? 0);
    const ordemDiff = (ordemFilaMap.get(a) ?? 0) - (ordemFilaMap.get(b) ?? 0);
    const timeDiff = ts(a) - ts(b);

    if (modoRodizio === "fila_ordem") {
      if (timeDiff !== 0) return timeDiff;
      if (ordemDiff !== 0) return ordemDiff;
      return loadDiff;
    }

    if (loadDiff !== 0) return loadDiff;
    if (timeDiff !== 0) return timeDiff;
    return ordemDiff;
  });
}

/**
 * C8: Verifica se ainda está dentro do prazo permitido para cliente cancelar ou remarcar online.
 */
export function podeGerenciarPeloLinkPublico(params: {
  inicioIso: string;
  nowMs?: number;
  prazoCancelamentoHoras: number;
}): {
  permitido: boolean;
  limiteIso: string | null;
  horasRestantes: number;
} {
  const nowMs = params.nowMs ?? Date.now();
  const inicioMs = new Date(params.inicioIso).getTime();
  const horasRestantes = Number(((inicioMs - nowMs) / 3_600_000).toFixed(2));
  const prazo = Math.max(0, Math.trunc(params.prazoCancelamentoHoras));

  if (prazo <= 0) {
    return { permitido: inicioMs > nowMs, limiteIso: null, horasRestantes };
  }

  const limiteMs = inicioMs - prazo * 3_600_000;
  return {
    permitido: nowMs < limiteMs,
    limiteIso: new Date(limiteMs).toISOString(),
    horasRestantes,
  };
}
