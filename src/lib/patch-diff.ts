/**
 * Helper puro para PATCH parcial (B10): envia somente os campos que realmente mudaram,
 * evitando que uma aba aberta sobrescreva alterações feitas em outra aba.
 */
export function buildPartialPatch<T extends Record<string, unknown>>(
  baseline: T,
  current: T
): { patch: Partial<T>; changedKeys: (keyof T)[]; hasChanges: boolean } {
  const patch: Partial<T> = {};
  const changedKeys: (keyof T)[] = [];

  for (const key of Object.keys(current) as (keyof T)[]) {
    const prevVal = baseline[key];
    const nextVal = current[key];

    const equal =
      prevVal === nextVal ||
      (prevVal === undefined && nextVal === undefined) ||
      (typeof prevVal === "object" &&
        prevVal !== null &&
        typeof nextVal === "object" &&
        nextVal !== null &&
        JSON.stringify(prevVal) === JSON.stringify(nextVal));

    if (!equal) {
      patch[key] = nextVal;
      changedKeys.push(key);
    }
  }

  return {
    patch,
    changedKeys,
    hasChanges: changedKeys.length > 0,
  };
}
