import type { CategoriaServicoPadrao } from "@/types/database";

export const CATEGORIAS_SERVICO: {
  value: CategoriaServicoPadrao;
  label: string;
}[] = [
  { value: "corte", label: "Corte" },
  { value: "barba", label: "Barba" },
  { value: "corte_barba", label: "Corte + Barba" },
  { value: "sobrancelha", label: "Sobrancelha" },
  { value: "acabamento", label: "Acabamento / Pezinho" },
  { value: "hidratacao", label: "Hidratação" },
  { value: "limpeza_pele", label: "Limpeza de pele" },
  { value: "coloracao", label: "Coloração / Luzes" },
  { value: "pigmentacao", label: "Pigmentação" },
  { value: "outro", label: "Outro" },
];

export function getCategoriaServicoLabel(
  categoria: CategoriaServicoPadrao | null | undefined
): string {
  if (!categoria) return "Outro";
  return (
    CATEGORIAS_SERVICO.find((c) => c.value === categoria)?.label ?? "Outro"
  );
}

/**
 * Sugere automaticamente a categoria padrão pelo nome do serviço (case-insensitive,
 * sem acentos). Fallback seguro: "outro".
 */
export function sugerirCategoriaServico(nome: string): CategoriaServicoPadrao {
  const norm = nome
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (!norm) return "outro";
  if (/(corte.*barba|barba.*corte|\bcombo\b)/.test(norm)) return "corte_barba";
  if (/pigment/.test(norm)) return "pigmentacao";
  if (/(colora|tinta|luzes|platinad|nevou|reflexo|mecha)/.test(norm)) {
    return "coloracao";
  }
  if (/(limpeza.*pele|cravo|mascara negra|black mask|esfolia)/.test(norm)) {
    return "limpeza_pele";
  }
  if (/(hidrata|nutri|botox|selagem|progressiva|alisamento)/.test(norm)) {
    return "hidratacao";
  }
  if (/(sobrancelha|design)/.test(norm)) return "sobrancelha";
  if (/(pezinho|acabamento|contorno|navalha)/.test(norm)) return "acabamento";
  if (/(barba|bigode)/.test(norm)) return "barba";
  if (
    /(corte|degrade|fade|social|navalhado|tesoura|maquina|infantil)/.test(norm)
  ) {
    return "corte";
  }
  return "outro";
}
