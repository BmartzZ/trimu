import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const PIN_MAX_TENTATIVAS = 5;
export const PIN_BLOQUEIO_PADRAO_MIN = 15;
const PIN_RE = /^\d{4}$/;

export function isValidPinFormat(pin: string): boolean {
  return PIN_RE.test(pin.trim());
}

/**
 * Gera hash forte scrypt com salt aleatório de 16 bytes (nunca salva PIN em texto puro).
 */
export function hashPin(pin: string): string {
  const clean = pin.trim();
  if (!isValidPinFormat(clean)) {
    throw new Error("O PIN deve conter exatamente 4 dígitos numéricos.");
  }
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(clean, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/**
 * Compara o PIN informado com o hash scrypt em tempo constante (timingSafeEqual).
 */
export function verifyPin(pin: string, storedHash: string): boolean {
  const clean = pin.trim();
  if (!isValidPinFormat(clean)) return false;

  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;

  try {
    const derived = scryptSync(clean, salt, 32);
    const stored = Buffer.from(hexHash, "hex");
    if (derived.length !== stored.length) return false;
    return timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export interface PinLockoutInput {
  tentativasErradas: number;
  bloqueadoAteIso: string | null;
  nowMs?: number;
  maxTentativas?: number;
  bloqueioMin?: number;
  acertou: boolean;
}

export interface PinLockoutResult {
  permitido: boolean;
  bloqueado: boolean;
  bloqueouAgora: boolean;
  tentativasErradas: number;
  tentativasRestantes: number;
  bloqueadoAteIso: string | null;
  minutosRestantes: number;
}

/**
 * Calcula de forma pura e testável a máquina de estados de lockout do PIN (S6).
 * - Se já está bloqueado e agora < bloqueado_ate -> nega sem incrementar.
 * - Se já expirou o bloqueio -> zera contagem antes de avaliar nova tentativa.
 * - Após 5 erros seguidos -> bloqueia por bloqueioMin minutos.
 */
export function computePinLockoutState(
  input: PinLockoutInput
): PinLockoutResult {
  const nowMs = input.nowMs ?? Date.now();
  const maxTentativas = input.maxTentativas ?? PIN_MAX_TENTATIVAS;
  const bloqueioMin = Math.max(1, Math.trunc(input.bloqueioMin ?? PIN_BLOQUEIO_PADRAO_MIN));

  const lockMs = input.bloqueadoAteIso
    ? new Date(input.bloqueadoAteIso).getTime()
    : 0;

  if (lockMs && lockMs > nowMs) {
    return {
      permitido: false,
      bloqueado: true,
      bloqueouAgora: false,
      tentativasErradas: input.tentativasErradas,
      tentativasRestantes: 0,
      bloqueadoAteIso: input.bloqueadoAteIso,
      minutosRestantes: Math.max(1, Math.ceil((lockMs - nowMs) / 60_000)),
    };
  }

  // Se o bloqueio anterior já expirou, reseta tentativas antes de processar
  const baseTentativas = lockMs && lockMs <= nowMs ? 0 : Math.max(0, input.tentativasErradas);

  if (input.acertou) {
    return {
      permitido: true,
      bloqueado: false,
      bloqueouAgora: false,
      tentativasErradas: 0,
      tentativasRestantes: maxTentativas,
      bloqueadoAteIso: null,
      minutosRestantes: 0,
    };
  }

  const nextTentativas = baseTentativas + 1;
  if (nextTentativas >= maxTentativas) {
    const untilIso = new Date(nowMs + bloqueioMin * 60_000).toISOString();
    return {
      permitido: false,
      bloqueado: true,
      bloqueouAgora: true,
      tentativasErradas: nextTentativas,
      tentativasRestantes: 0,
      bloqueadoAteIso: untilIso,
      minutosRestantes: bloqueioMin,
    };
  }

  return {
    permitido: false,
    bloqueado: false,
    bloqueouAgora: false,
    tentativasErradas: nextTentativas,
    tentativasRestantes: maxTentativas - nextTentativas,
    bloqueadoAteIso: null,
    minutosRestantes: 0,
  };
}
