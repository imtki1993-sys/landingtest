// Erreurs non interceptées (pages, rendu serveur, routes) → @landpro/core/monitoring
export async function register() {
  // Les alertes d'erreur partent après la réponse, comme avant (after() de Next.js).
  const [{ after }, { setDeferredSender }] = await Promise.all([
    import("next/server"),
    import("@landpro/core/monitoring"),
  ]);
  setDeferredSender(after);
}
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routeType?: string; routePath?: string },
) {
  const { reportError } = await import("@landpro/core/monitoring");
  reportError(error, `${request.method} ${context.routePath || request.path}`, {
    routeType: context.routeType,
    uncaught: true,
  });
}
