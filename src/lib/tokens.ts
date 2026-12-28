import crypto from "node:crypto";

export function generateCancelToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(24).toString("base64url");
  return { raw, hash: hashCancelToken(raw) };
}

export function hashCancelToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}
