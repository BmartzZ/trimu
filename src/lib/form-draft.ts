"use client";

export const DRAFT_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas
const DRAFT_PREFIX = "trimu:draft:";

interface StoredDraft<T> {
  data: T;
  savedAt: number;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveDraft<T>(key: string, data: T): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const payload: StoredDraft<T> = { data, savedAt: Date.now() };
    storage.setItem(`${DRAFT_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Quota cheia ou storage bloqueado — não quebra o formulário.
  }
}

export function loadDraft<T>(key: string, ttlMs: number = DRAFT_TTL_MS): T | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${DRAFT_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>>;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.savedAt !== "number" ||
      !("data" in parsed)
    ) {
      storage.removeItem(`${DRAFT_PREFIX}${key}`);
      return null;
    }
    if (Date.now() - parsed.savedAt > ttlMs) {
      storage.removeItem(`${DRAFT_PREFIX}${key}`);
      return null;
    }
    return parsed.data as T;
  } catch {
    try {
      storage.removeItem(`${DRAFT_PREFIX}${key}`);
    } catch {
      // ignora
    }
    return null;
  }
}

export function clearDraft(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(`${DRAFT_PREFIX}${key}`);
  } catch {
    // ignora
  }
}

export function isDraftMeaningful(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some(isDraftMeaningful);
  }
  return true;
}
