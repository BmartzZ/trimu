/**
 * Configurações e helpers puros do Site de Vendas Trimmu (Prompt 11).
 * Alinhados ao PDF "Imersão de Marca e Diagnóstico Estratégico" (Jéssica / B4).
 * Sem imports @/ para testes diretos em Node.
 */

export interface FaixaPreco {
  ate: number;
  label: string;
  preco: number;
}

export interface SiteConfigData {
  precos_json: FaixaPreco[];
  preco_acima_texto: string;
  acompanhamento_preco_mensal: number;
  mostrar_nome_piloto: boolean;
  nome_piloto: string;
  mostrar_resultado_piloto: boolean;
  resultado_piloto_texto: string | null;
  hero_foto_url: string | null;
  hero_video_url: string | null;
  hero_video_legenda_url: string | null;
  texto_migracao: string;
  whatsapp_suporte: string;
  horario_atendimento: string;
  horario_inicio_hora: number;
  horario_fim_hora: number;
}

export const DEFAULT_PRECOS_PDF: FaixaPreco[] = [
  { ate: 1, label: "Autônomo", preco: 50 },
  { ate: 2, label: "2 pessoas", preco: 85 },
  { ate: 5, label: "3 a 5 pessoas", preco: 145 },
];

export const DEFAULT_SITE_CONFIG: SiteConfigData = {
  precos_json: DEFAULT_PRECOS_PDF,
  preco_acima_texto: "Sob consulta",
  acompanhamento_preco_mensal: 347,
  // PDF p. 13: VOSS e B4 só entram com aprovação dos sócios envolvidos
  mostrar_nome_piloto: false,
  nome_piloto: "VOSS Barber Lounge",
  mostrar_resultado_piloto: false,
  resultado_piloto_texto: null,
  hero_foto_url: null,
  hero_video_url: null,
  hero_video_legenda_url: null,
  texto_migracao:
    "A gente ajuda você a trazer seus clientes. Importe sua lista com conferência antes de salvar e faça a transição da agenda em cerca de uma semana, sem parar de atender.",
  whatsapp_suporte: "",
  horario_atendimento: "Seg a Sex, das 09h às 18h",
  horario_inicio_hora: 9,
  horario_fim_hora: 18,
};

/**
 * Calcula faixa mensal conforme quantidade de profissionais (1–10+).
 * Valores acima da maior faixa configurada retornam sobConsulta = true.
 */
export function calcularPrecoPorBarbeiros(
  qtd: number,
  faixas: FaixaPreco[] = DEFAULT_PRECOS_PDF
): {
  sobConsulta: boolean;
  preco: number | null;
  label: string;
} {
  const n = Math.max(1, Math.trunc(qtd));
  const ordenadas = [...faixas].sort((a, b) => a.ate - b.ate);
  for (const f of ordenadas) {
    if (n <= f.ate) {
      return { sobConsulta: false, preco: f.preco, label: f.label };
    }
  }
  return {
    sobConsulta: true,
    preco: null,
    label: `Acima de ${ordenadas[ordenadas.length - 1]?.ate ?? 5} pessoas`,
  };
}

/**
 * Calculadora de faltas (sem prometer recuperar tudo!).
 */
export function calcularPerdaFaltas(
  faltasPorMes: number,
  valorMedioReais: number
): { mensal: number; anual: number } {
  const f = Math.max(0, Math.min(500, Number(faltasPorMes) || 0));
  const v = Math.max(0, Math.min(5000, Number(valorMedioReais) || 0));
  const mensal = Math.round(f * v * 100) / 100;
  return { mensal, anual: Math.round(mensal * 12 * 100) / 100 };
}

/**
 * Verifica se estamos dentro do horário comercial informado (Seg–Sex, hora local BR).
 */
export function estaNoHorarioAtendimento(
  date: Date = new Date(),
  inicioHora = 9,
  fimHora = 18
): boolean {
  const brStr = date.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" });
  const br = new Date(brStr);
  const dow = br.getDay(); // 0 = dom, 6 = sab
  if (dow === 0 || dow === 6) return false;
  const hour = br.getHours();
  return hour >= inicioHora && hour < fimHora;
}

/**
 * Regra do Prompt 11: carrossel de avaliações fica escondido com menos de 3 reais aprovadas.
 */
export function deveMostrarAvaliacoesSite(qtdAprovadas: number): boolean {
  return qtdAprovadas >= 3;
}
