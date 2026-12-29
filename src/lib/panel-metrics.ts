/**
 * Helpers puros do Prompt 8 (Painel Geral — 10 métricas, variação %, ritmo de metas e ocupação).
 * Sem imports @/ para compatibilidade direta com Node test runner.
 */

export type StatusRitmoMeta =
  | "sem_meta"
  | "batida"
  | "no_ritmo"
  | "atencao"
  | "atrasado";

export interface RitmoMetaResult {
  realizado: number;
  meta: number;
  falta: number;
  pctRealizado: number;
  pctEsperado: number;
  status: StatusRitmoMeta;
}

/**
 * Calcula variação percentual entre valor atual e mês anterior.
 * Se anterior = 0 e atual = 0 -> 0.
 * Se anterior = 0 e atual > 0 -> null (exibir "Novo" na UI).
 */
export function calcularVariacaoPct(
  atual: number,
  anterior: number
): number | null {
  if (anterior === 0) {
    return atual === 0 ? 0 : null;
  }
  const pct = ((atual - anterior) / Math.abs(anterior)) * 100;
  return Number(pct.toFixed(1));
}

/**
 * Avalia progresso e ritmo de uma meta mensal com base no avanço do mês.
 */
export function calcularRitmoMeta(params: {
  realizado: number;
  meta: number;
  diaAtual: number;
  totalDiasMes: number;
  isMesPassado?: boolean;
  isMesFuturo?: boolean;
}): RitmoMetaResult {
  const realizado = Math.max(0, params.realizado);
  const meta = Math.max(0, params.meta);

  if (meta <= 0) {
    return {
      realizado,
      meta: 0,
      falta: 0,
      pctRealizado: 0,
      pctEsperado: 0,
      status: "sem_meta",
    };
  }

  const falta = Math.max(0, meta - realizado);
  const pctRealizado = Number(((realizado / meta) * 100).toFixed(1));

  const pctEsperado = params.isMesPassado
    ? 100
    : params.isMesFuturo
      ? 0
      : Number(
          (
            (Math.max(1, Math.min(params.diaAtual, params.totalDiasMes)) /
              Math.max(1, params.totalDiasMes)) *
            100
          ).toFixed(1)
        );

  let status: StatusRitmoMeta;
  if (realizado >= meta) {
    status = "batida";
  } else if (params.isMesFuturo) {
    status = "no_ritmo";
  } else if (pctRealizado >= pctEsperado - 10) {
    status = "no_ritmo";
  } else if (pctRealizado >= pctEsperado - 25) {
    status = "atencao";
  } else {
    status = "atrasado";
  }

  return {
    realizado,
    meta,
    falta,
    pctRealizado,
    pctEsperado,
    status,
  };
}

/**
 * Calcula ocupação da agenda (%) clamped em [0, 100] com 1 casa decimal.
 */
export function calcularOcupacaoAgendaPct(
  minutosOcupados: number,
  minutosDisponiveis: number
): number {
  if (minutosDisponiveis <= 0 || minutosOcupados <= 0) return 0;
  const pct = (minutosOcupados / minutosDisponiveis) * 100;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(1));
}

export function getPreviousMesAno(mesAno: string): string {
  const [y, m] = mesAno.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function getMonthDateRange(mesAno: string): {
  inicio: string;
  fim: string;
  totalDias: number;
} {
  const [y, m] = mesAno.split("-").map(Number);
  const totalDias = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    inicio: `${y}-${String(m).padStart(2, "0")}-01`,
    fim: `${y}-${String(m).padStart(2, "0")}-${String(totalDias).padStart(2, "0")}`,
    totalDias,
  };
}
