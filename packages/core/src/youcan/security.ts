import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const STATE_TTL_MS = 10 * 60 * 1000;

function stateSecret() {
  const secret = process.env.YOUCAN_CLIENT_SECRET;
  if (!secret) throw new Error("youcan_not_configured");
  return secret;
}

function hmacHex(secret: string, data: string) {
  return createHmac("sha256", secret).update(data).digest("hex");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signState(workspaceId: string, now = Date.now()) {
  const payload = `${workspaceId}.${now + STATE_TTL_MS}.${randomBytes(12).toString("hex")}`;
  return Buffer.from(`${payload}.${hmacHex(stateSecret(), payload)}`).toString("base64url");
}

export function readState(state: string, now = Date.now()): { workspaceId: string } | null {
  try {
    if (!state) return null;
    const parts = Buffer.from(state, "base64url").toString("utf8").split(".");
    if (parts.length !== 4) return null;
    const [workspaceId, expiresAt, nonce, signature] = parts;
    if (!workspaceId || !nonce || !/^\d+$/.test(expiresAt)) return null;
    const expected = hmacHex(stateSecret(), `${workspaceId}.${expiresAt}.${nonce}`);
    if (!safeEqual(signature, expected)) return null;
    if (Number(expiresAt) < now) return null;
    return { workspaceId };
  } catch {
    return null;
  }
}

export function isValidYouCanSignature(signature: string | null, rawBody: string, secret: string) {
  if (!signature || !secret) return false;
  return safeEqual(signature, hmacHex(secret, rawBody));
}
