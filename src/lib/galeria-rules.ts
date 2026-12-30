/**
 * Regras puras da Etapa 1 de Galerias (sem imports @/ para testes em Node).
 */

export const GALERIA_MAX_LOJA = 12;
export const GALERIA_MAX_BARBEIRO = 20;
export const GALERIA_AUTOPLAY_MIN_FOTOS = 4;

export const GALERIA_CATEGORIAS = [
  "corte",
  "degrade",
  "barba",
  "coloracao",
  "visagismo",
  "ambiente",
  "outro",
] as const;

export type GaleriaCategoria = (typeof GALERIA_CATEGORIAS)[number];

export const GALERIA_CATEGORIA_LABELS = {
  corte: "Corte",
  degrade: "Degradê",
  barba: "Barba",
  coloracao: "Coloração",
  visagismo: "Visagismo",
  ambiente: "Ambiente",
  outro: "Outro",
} as Record<GaleriaCategoria, string>;

/**
 * Verifica se ainda há espaço na galeria (loja = 12; barbeiro = 20).
 * Fotos 'recusadas' não consomem cota.
 */
export function validarLimiteGaleria(params: {
  barbeiroId: string | null;
  quantidadeAtualAtiva: number;
}): { ok: boolean; limite: number; error?: string } {
  const limite = params.barbeiroId ? GALERIA_MAX_BARBEIRO : GALERIA_MAX_LOJA;
  if (params.quantidadeAtualAtiva >= limite) {
    return {
      ok: false,
      limite,
      error: params.barbeiroId
        ? `Este barbeiro já atingiu o limite de ${limite} fotos. Remova uma antes de adicionar outra.`
        : `A faixa "Nossos trabalhos" já atingiu o limite de ${limite} fotos. Remova uma antes de adicionar outra.`,
    };
  }
  return { ok: true, limite };
}

/**
 * Trava LGPD obrigatória antes de salvar qualquer foto.
 */
export function validarConsentimentoGaleria(params: {
  autorizacaoTrimu: boolean;
  semMenorIdade: boolean;
}): { ok: boolean; error?: string } {
  if (!params.autorizacaoTrimu) {
    return {
      ok: false,
      error:
        "É obrigatório confirmar que a pessoa da foto autorizou a exibição na Trimmu.",
    };
  }
  if (!params.semMenorIdade) {
    return {
      ok: false,
      error:
        "Por proteção de imagem, não é permitido publicar fotos de crianças ou adolescentes.",
    };
  }
  return { ok: true };
}

/**
 * Regra de movimento do carrossel do Passo 1:
 * - Menos de 4 fotos -> parado (evita repetir imagem)
 * - 4+ fotos -> movimento lento contínuo (pausado quando prefers-reduced-motion)
 */
export function deveAnimarCarrossel(qtdFotos: number): boolean {
  return qtdFotos >= GALERIA_AUTOPLAY_MIN_FOTOS;
}

/**
 * Status inicial da foto:
 * - Dono -> entra aprovada na hora
 * - Barbeiro -> fica pendente aguardando aprovação do dono
 */
export function resolverStatusInicialFoto(papel: "dono" | "barbeiro"): "aprovada" | "pendente" {
  return papel === "dono" ? "aprovada" : "pendente";
}
