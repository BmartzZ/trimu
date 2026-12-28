/**
 * Labels e utilitários de dias da semana (0 = Domingo .. 6 = Sábado).
 */

export const DIAS_SEMANA = [
  { valor: 1, nome: "Segunda-feira", curto: "Seg" },
  { valor: 2, nome: "Terça-feira", curto: "Ter" },
  { valor: 3, nome: "Quarta-feira", curto: "Qua" },
  { valor: 4, nome: "Quinta-feira", curto: "Qui" },
  { valor: 5, nome: "Sexta-feira", curto: "Sex" },
  { valor: 6, nome: "Sábado", curto: "Sáb" },
  { valor: 0, nome: "Domingo", curto: "Dom" },
] as const;

export function normalizeTimeHHMM(value: string | null | undefined): string {
  if (!value) return "";
  return value.slice(0, 5);
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function getInitials(nome: string): string {
  // Remove conteúdo entre parênteses (ex.: "Carlos Gestor (Piloto)") e pontuação
  const cleaned = nome
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
