import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError, setDeferredSender } from "@landpro/core/monitoring";

// L'alerte d'erreur passe par le différeur fourni par l'application (after() de Next.js),
// et part tout de suite si aucun n'est enregistré (tests, scripts).
describe("monitoring : envoi différé de l'alerte", () => {
  afterEach(() => {
    delete (globalThis as any).__landproDeferErrorReport;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("confie l'envoi au différeur enregistré", () => {
    vi.stubEnv("ERROR_WEBHOOK_URL", "https://hooks.example.test/x");
    const fetchMock = vi.fn(() => Promise.resolve(new Response("ok")));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deferred: (() => Promise<void>)[] = [];
    setDeferredSender((task) => deferred.push(task));
    reportError(new Error("panne A"), "test/defer");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(deferred).toHaveLength(1);
    void deferred[0]();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("envoie tout de suite sans différeur", () => {
    vi.stubEnv("ERROR_WEBHOOK_URL", "https://hooks.example.test/x");
    const fetchMock = vi.fn(() => Promise.resolve(new Response("ok")));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    reportError(new Error("panne B"), "test/immediate");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
