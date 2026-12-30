/**
 * Helpers monetários: TODO valor financeiro no Trimmu é armazenado em centavos inteiros.
 */

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(centavos: number): string {
  return brlFormatter.format((centavos || 0) / 100);
}

/**
 * Converte string digitada pelo usuário (ex.: "50", "50,00", "1.250,50", "R$ 45,90")
 * para centavos inteiros. Retorna NaN se inválido.
 */
export function parseBRLToCentavos(raw: string): number {
  const cleaned = raw
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();

  if (!cleaned) return Number.NaN;

  // Se houver vírgula, assume formato BR (pontos = milhar, vírgula = decimal)
  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return Number.NaN;
  return Math.round(parsed * 100);
}

export function centavosToInput(centavos: number): string {
  return (centavos / 100).toFixed(2).replace(".", ",");
}

export function calcularComissaoCentavos(valorCentavos: number, pct: number): number {
  return Math.round((valorCentavos * pct) / 100);
}

export function formatPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return "Igual serviço";
  return `${Number(pct).toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}%`;
}
