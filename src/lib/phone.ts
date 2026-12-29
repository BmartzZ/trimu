/**
 * Helpers para normalização, máscara e link WhatsApp de telefones brasileiros
 * e internacionais (com + e código do país, 12 a 15 dígitos — B11).
 */

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Normaliza telefone BR ou internacional para dígitos consistentes (10–15 dígitos).
 * - BR local (10 ou 11 dígitos): prefixa DDI 55 -> "5511987654321"
 * - Internacional com "+" (ex.: "+351 912 345 678", "+1 415 555 0199") ou 12–15 dígitos:
 *   mantém TODOS os dígitos (sem cortar para 11!).
 */
export function normalizePhoneBR(value: string): string {
  const trimmed = value.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = onlyDigits(trimmed).replace(/^0+/, "");
  if (!digits) return "";

  if (hasPlus) {
    // Se for +55 com 10/11 ou 12/13 dígitos, mantém 55...
    return digits.slice(0, 15);
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits.slice(0, 15);
}

/**
 * Indica se o telefone deve ser tratado como internacional (sem máscara BR).
 */
export function isInternationalPhone(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  const digits = onlyDigits(trimmed);
  if (!digits) return false;
  if (trimmed.startsWith("+") && !digits.startsWith("55")) {
    return true;
  }
  if (digits.length >= 12 && !digits.startsWith("55")) {
    return true;
  }
  if (digits.length > 13 && digits.startsWith("55")) {
    return true;
  }
  return false;
}

/**
 * Extrai apenas os dígitos locais BR (10 ou 11 dígitos) para exibição/máscara BR.
 */
export function localDigitsBR(value: string): string {
  const digits = onlyDigits(value);
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return digits.slice(2);
  }
  return digits.slice(0, 11);
}

/**
 * Formata telefone brasileiro como "(11) 98765-4321" ou preserva internacionais
 * (12 a 15 dígitos) como "+351912345678" sem cortar dígitos (B11).
 */
export function formatPhoneBR(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  if (isInternationalPhone(trimmed)) {
    const digits = onlyDigits(trimmed).slice(0, 15);
    return digits ? `+${digits}` : "";
  }

  // Enquanto o usuário digita "+" antes dos dígitos
  if (trimmed === "+") return "+";

  const d = localDigitsBR(trimmed);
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
