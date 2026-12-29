/**
 * Helpers puros de segurança (Prompt 10 — S8, S11):
 *   - Sanitização de mensagens de erro para remover dados pessoais (PII)
 *   - Validação de força de senha (mínimo 8 caracteres)
 *
 * Sem imports @/ para compatibilidade direta com Node test runner.
 */

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d[\d\s().-]{8,18}\d)/g;

/**
 * Remove e-mails, telefones e excesso de caracteres antes de gravar em system_errors.
 */
export function sanitizeErrorMessage(raw: string, maxLen = 400): string {
  const cleaned = String(raw || "Erro desconhecido")
    .replace(EMAIL_RE, "[email]")
    .replace(PHONE_RE, "[telefone]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

/**
 * Normaliza rota para evitar vazar tokens longos ou query strings sensíveis.
 */
export function sanitizeErrorRoute(raw: string, maxLen = 160): string {
  const withoutQuery = String(raw || "/").split("?")[0].split("#")[0];
  const maskedTokens = withoutQuery
    .replace(/\/cancelar\/[^/]+/gi, "/cancelar/[token]")
    .replace(/\/ics\/[^/]+/gi, "/ics/[token]")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]");
  return maskedTokens.length > maxLen
    ? `${maskedTokens.slice(0, maxLen)}…`
    : maskedTokens || "/";
}

/**
 * S11: Valida política mínima de senha (8+ caracteres).
 */
export function validateStrongPassword(password: string): {
  ok: boolean;
  error?: string;
} {
  if (!password || password.length < 8) {
    return { ok: false, error: "A senha deve ter pelo menos 8 caracteres." };
  }
  if (password.length > 128) {
    return { ok: false, error: "A senha deve ter no máximo 128 caracteres." };
  }
  return { ok: true };
}
