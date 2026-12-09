import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidYouCanSignature, readState, signState } from "@landpro/core/youcan/security";

const WS = "3f1c2a9e-8b4d-4c1e-9a77-2d5e6f7a8b9c";
const MIN = 60 * 1000;

describe("état OAuth YouCan", () => {
  beforeEach(() => vi.stubEnv("YOUCAN_CLIENT_SECRET", "secret-a"));
  afterEach(() => vi.unstubAllEnvs());

  it("aller-retour : renvoie l'identifiant de l'espace", () => {
    const now = Date.now();
    expect(readState(signState(WS, now), now)).toEqual({ workspaceId: WS });
  });

  it("refuse un état altéré", () => {
    const now = Date.now();
    const state = signState(WS, now);
    const tampered = (state[0] === "A" ? "B" : "A") + state.slice(1);
    expect(readState(tampered, now)).toBeNull();
  });

  it("refuse un état expiré", () => {
    const now = Date.now();
    expect(readState(signState(WS, now), now + 11 * MIN)).toBeNull();
  });

  it("refuse un état signé avec un autre secret", () => {
    const now = Date.now();
    const state = signState(WS, now);
    vi.stubEnv("YOUCAN_CLIENT_SECRET", "secret-b");
    expect(readState(state, now)).toBeNull();
  });

  it("renvoie null sans lever pour une entrée malformée", () => {
    for (const bad of ["", "abc", "a.b", "!!!", "....", Buffer.from("a.b.c").toString("base64url")]) {
      expect(readState(bad)).toBeNull();
    }
    const payload = Buffer.from(`${WS}.notanumber.nonce.deadbeef`).toString("base64url");
    expect(readState(payload)).toBeNull();
  });

  it("lève youcan_not_configured sans secret", () => {
    vi.stubEnv("YOUCAN_CLIENT_SECRET", "");
    expect(() => signState(WS)).toThrow("youcan_not_configured");
  });
});

describe("signature des webhooks YouCan", () => {
  const secret = "client-secret";
  const body = '{"id":"1","total":10}';
  const sign = (b: string) => createHmac("sha256", secret).update(b).digest("hex");

  it("valide la signature du corps exact", () => {
    expect(isValidYouCanSignature(sign(body), body, secret)).toBe(true);
  });

  it("refuse un JSON re-sérialisé avec d'autres espaces", () => {
    expect(isValidYouCanSignature(sign(body), '{"id": "1", "total": 10}', secret)).toBe(false);
  });

  it("refuse null, vide, longueur différente et secret vide", () => {
    expect(isValidYouCanSignature(null, body, secret)).toBe(false);
    expect(isValidYouCanSignature("", body, secret)).toBe(false);
    expect(isValidYouCanSignature("abcd", body, secret)).toBe(false);
    expect(isValidYouCanSignature(sign(body), body, "")).toBe(false);
  });
});
