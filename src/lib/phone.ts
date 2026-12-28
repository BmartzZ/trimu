/**
 * Helpers para normalização, máscara e link WhatsApp de telefones brasileiros.
 */

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Normaliza telefone BR para dígitos consistentes (com DDI 55 quando BR 10/11 dígitos).
 * Ex.: "(11) 98765-4321" -> "5511987654321"
 *      "+55 11 98765-4321" -> "5511987654321"
 */
export function normalizePhoneBR(value: string): string {
  const digits = onlyDigits(value).replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

/**
 * Extrai apenas os dígitos locais BR (10 ou 11 dígitos) para exibição/máscara.
 */
export function localDigitsBR(value: string): string {
  const digits = onlyDigits(value);
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return digits.slice(2);
  }
  return digits.slice(0, 11);
}

/**
 * Formata telefone para "(11) 98765-4321" ou "(11) 3456-7890".
 */
export function formatPhoneBR(value: string | null | undefined): string {
  if (!value) return "";
  const d = localDigitsBR(value);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const normalized = normalizePhoneBR(phone);
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${normalized}${query}`;
}
