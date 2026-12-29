import {
  addDaysToDateStr,
  computeWorkWindows,
  getDayOfWeekFromDateStr,
  subtractIntervals,
  type TimeIntervalMs,
} from "@/lib/slots";
import type {
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  StatusAgendamento,
} from "@/types/database";

export interface LossAppointmentInput {
  barbeiro_id: string;
  inicio: string;
  fim: string;
  duracao_min: number;
  preco_servico_centavos: number;
  status: StatusAgendamento;
}

export interface LossSummary {
  qtd_faltas: number;
  perda_falta_centavos: number;

  qtd_cancelados: number;
  perda_cancelamento_bruta_centavos: number;
  qtd_cancelados_recuperados: number;
  cancelamento_recuperado_centavos: number;
  perda_cancelamento_liquida_centavos: number;

  minutos_vazios: number;
  slots_vazios: number;
  ticket_medio_centavos: number;
  duracao_media_min: number;
  usou_fallback_servicos: boolean;
  perda_horario_vazio_centavos: number;

  perda_total_centavos: number;
}

function mergeIntervals(intervals: TimeIntervalMs[]): TimeIntervalMs[] {
  const valid = intervals
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);

  if (valid.length === 0) return [];
  const merged: TimeIntervalMs[] = [{ ...valid[0] }];
  for (let i = 1; i < valid.length; i++) {
    const cur = valid[i];
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Calcula exatamente "quanto dinheiro ficou na mesa" sem dupla contagem:
 * - Faltas: soma exata dos agendamentos 'falta' (até now()).
 * - Cancelamentos: bruta, recuperada (reocupada por ativo no mesmo barbeiro/horário) e líquida.
 * - Horários vazios (estimativa): apenas blocos passados sem nenhum atendimento
 *   ('agendado' | 'concluido' | 'falta' | 'cancelado'), almoço, janta ou bloqueio.
 */
export function calcularPerdas(params: {
  startDate: string;
  endDate: string;
  timeZone: string;
  nowMs?: number;
  barbeiroIds: string[];
  horariosLoja: HorarioBarbearia[];
  horariosBarbeiros: HorarioBarbeiro[];
  bloqueios: { barbeiro_id: string | null; inicio: string; fim: string }[];
  excecoes?: ExcecaoCalendario[];
  agendamentos: LossAppointmentInput[];
  /** Atendimentos concluídos de referência (últimos 30 dias) para ticket e duração média */
  referenciaConcluidos: { preco_servico_centavos: number; duracao_min: number }[];
  /** Serviços ativos para fallback caso ainda não existam atendimentos concluídos */
  servicosAtivos: { preco_centavos: number; duracao_min: number }[];
}): LossSummary {
  const {
    startDate,
    endDate,
    timeZone,
    nowMs = Date.now(),
    barbeiroIds,
    horariosLoja,
    horariosBarbeiros,
    bloqueios,
    excecoes = [],
    agendamentos,
    referenciaConcluidos,
    servicosAtivos,
  } = params;

  const barberSet = new Set(barbeiroIds);
  const scopedAgs = agendamentos.filter((a) => barberSet.has(a.barbeiro_id));

  // 1) Faltas (exatas)
  const faltas = scopedAgs.filter((a) => a.status === "falta");
  const perdaFalta = faltas.reduce((s, a) => s + a.preco_servico_centavos, 0);

  // 2) Cancelamentos (bruta / recuperada / líquida)
  const ativos = scopedAgs.filter(
    (a) => a.status === "agendado" || a.status === "concluido"
  );
  const cancelados = scopedAgs.filter((a) => a.status === "cancelado");

  let perdaCancBruta = 0;
  let cancRecuperado = 0;
  let qtdRecuperados = 0;

  for (const c of cancelados) {
    perdaCancBruta += c.preco_servico_centavos;
    const cStart = new Date(c.inicio).getTime();
    const cEnd = new Date(c.fim).getTime();
    const foiReocupado = ativos.some((a) => {
      if (a.barbeiro_id !== c.barbeiro_id) return false;
      const aStart = new Date(a.inicio).getTime();
      const aEnd = new Date(a.fim).getTime();
      return aStart < cEnd && aEnd > cStart;
    });
    if (foiReocupado) {
      cancRecuperado += c.preco_servico_centavos;
      qtdRecuperados += 1;
    }
  }
  const perdaCancLiquida = Math.max(0, perdaCancBruta - cancRecuperado);

  // 3) Referência de ticket médio e duração média
  let ticketMedioCentavos = 0;
  let duracaoMediaMin = 30;
  let usouFallbackServicos = false;

  if (referenciaConcluidos.length > 0) {
    ticketMedioCentavos = Math.round(
      referenciaConcluidos.reduce((s, r) => s + r.preco_servico_centavos, 0) /
        referenciaConcluidos.length
    );
    duracaoMediaMin = Math.max(
      15,
      Math.round(
        referenciaConcluidos.reduce((s, r) => s + r.duracao_min, 0) /
          referenciaConcluidos.length
      )
    );
  } else if (servicosAtivos.length > 0) {
    usouFallbackServicos = true;
    ticketMedioCentavos = Math.round(
      servicosAtivos.reduce((s, r) => s + r.preco_centavos, 0) /
        servicosAtivos.length
    );
    duracaoMediaMin = Math.max(
      15,
      Math.round(
        servicosAtivos.reduce((s, r) => s + r.duracao_min, 0) /
          servicosAtivos.length
      )
    );
  }

  const menorServicoMin =
    servicosAtivos.length > 0
      ? Math.max(15, Math.min(...servicosAtivos.map((s) => s.duracao_min)))
      : duracaoMediaMin;

  // 4) Horários vazios reais no passado (sem dupla contagem)
  let minutosVazios = 0;
  let slotsVazios = 0;

  const excecoesByDate = new Map<string, ExcecaoCalendario>(
    excecoes.map((ex) => [ex.data, ex])
  );

  let cursorDate = startDate;
  let guard = 0;
  while (cursorDate <= endDate && guard < 370) {
    guard += 1;
    const dow = getDayOfWeekFromDateStr(cursorDate);
    const lojaDia = horariosLoja.find((h) => h.dia_semana === dow);
    const excecaoDia = excecoesByDate.get(cursorDate) ?? null;

    for (const barbeiroId of barbeiroIds) {
      const escDia = horariosBarbeiros.find(
        (h) => h.barbeiro_id === barbeiroId && h.dia_semana === dow
      );
      const barbBloqs = bloqueios.filter(
        (bl) => bl.barbeiro_id === null || bl.barbeiro_id === barbeiroId
      );

      const { windows } = computeWorkWindows({
        dateStr: cursorDate,
        timeZone,
        horarioLoja: lojaDia,
        horarioBarbeiro: escDia,
        bloqueios: barbBloqs,
        excecao: excecaoDia,
      });

      // Recorta apenas o passado (até nowMs)
      const pastWindows = windows
        .map((w) => ({ start: w.start, end: Math.min(w.end, nowMs) }))
        .filter((w) => w.end > w.start);

      if (pastWindows.length === 0) continue;

      // Subtrai TODOS os agendamentos do barbeiro (inclui falta e cancelado para não duplicar!)
      const occupiedMerged = mergeIntervals(
        scopedAgs
          .filter((a) => a.barbeiro_id === barbeiroId)
          .map((a) => ({
            start: new Date(a.inicio).getTime(),
            end: new Date(a.fim).getTime(),
          }))
      );

      const freeBlocks = subtractIntervals(pastWindows, occupiedMerged);

      for (const block of freeBlocks) {
        const blockMin = Math.floor((block.end - block.start) / 60_000);
        if (blockMin >= menorServicoMin) {
          minutosVazios += blockMin;
          slotsVazios += Math.floor(blockMin / duracaoMediaMin);
        }
      }
    }

    cursorDate = addDaysToDateStr(cursorDate, 1, timeZone);
  }

  const perdaHorarioVazio = slotsVazios * ticketMedioCentavos;

  return {
    qtd_faltas: faltas.length,
    perda_falta_centavos: perdaFalta,
    qtd_cancelados: cancelados.length,
    perda_cancelamento_bruta_centavos: perdaCancBruta,
    qtd_cancelados_recuperados: qtdRecuperados,
    cancelamento_recuperado_centavos: cancRecuperado,
    perda_cancelamento_liquida_centavos: perdaCancLiquida,
    minutos_vazios: minutosVazios,
    slots_vazios: slotsVazios,
    ticket_medio_centavos: ticketMedioCentavos,
    duracao_media_min: duracaoMediaMin,
    usou_fallback_servicos: usouFallbackServicos,
    perda_horario_vazio_centavos: perdaHorarioVazio,
    perda_total_centavos: perdaFalta + perdaCancLiquida + perdaHorarioVazio,
  };
}
