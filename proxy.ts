import { NextRequest, NextResponse } from "next/server";
const PUBLIC_GET = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/api/domain-resolve",
  "/api/landing/",
  "/landing/",
  "/store/",
  "/site/",
  "/_next/",
  "/favicon.ico",
];
function isPublic(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (PUBLIC_GET.some((x) => p === x || p.startsWith(x))) return true;
  if (p === "/api/orders" && req.method === "POST") return true;
  if (p === "/api/store-order" && req.method === "POST") return true;
  if (p.startsWith("/api/youcan/webhook/") && req.method === "POST") return true;
  // Boutique Derb Omar : catalogue (« Voir plus ») et commandes des acheteurs
  if (p === "/api/derb-store" && req.method === "GET") return true;
  if (p === "/api/derb-store/order" && req.method === "POST") return true;
  // Tâches planifiées : protégées par CRON_SECRET dans la route elle-même
  if (
    p === "/api/cron/warm" ||
    p === "/api/cron/sourcing-sync" ||
    p === "/api/cron/ozon-sync" ||
    p === "/api/cron/youcan-sync" ||
    p === "/api/cron/analytics-rollup" ||
    p === "/api/cron/subscriptions-expire"
  )
    return true;
  // Formulaires publics : commandes des landings externes (+ pré-requête CORS) et contact des boutiques
  if (p === "/api/external-orders" && (req.method === "POST" || req.method === "OPTIONS")) return true;
  if (p === "/api/store-contact" && req.method === "POST") return true;
  if (p === "/api/track" && req.method === "POST") return true;
  if (
    p === "/api/auth/login" ||
    p === "/api/auth/signup" ||
    p === "/api/auth/logout" ||
    p === "/api/auth/forgot-password"
  )
    return true;
  return false;
}
// Jetons déjà validés auprès de Supabase, mémorisés 60 s par instance : évite un
// aller-retour réseau à chaque requête du tableau de bord. Les routes API revérifient
// de toute façon le compte (authContext) ; seuls les jetons valides sont mémorisés.
const VALID_TTL_MS = 60_000;
const validTokens = new Map<string, number>();

async function valid(token: string | undefined) {
  if (!token) return false;
  const now = Date.now();
  const until = validTokens.get(token);
  if (until && until > now) return true;
  const u = process.env.NEXT_PUBLIC_SUPABASE_URL,
    k = process.env.SUPABASE_SECRET_KEY;
  if (!u || !k) return false;
  try {
    const r = await fetch(u + "/auth/v1/user", {
      headers: { apikey: k, Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (r.ok) {
      if (validTokens.size > 500) validTokens.clear();
      validTokens.set(token, now + VALID_TTL_MS);
    } else validTokens.delete(token);
    return r.ok;
  } catch {
    return false;
  }
}
async function refresh(req: NextRequest) {
  const rt = req.cookies.get("lm_refresh")?.value,
    u = process.env.NEXT_PUBLIC_SUPABASE_URL,
    k = process.env.SUPABASE_SECRET_KEY;
  if (!rt || !u || !k) return null;
  try {
    const r = await fetch(u + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: k, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: rt }),
      cache: "no-store",
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase(),
    path = req.nextUrl.pathname;
  // Fichiers statiques uniquement : un chemin /api/ contenant un point (ex. /api/products/123.json)
  // ne doit jamais sauter la vérification de connexion.
  if (path.startsWith("/_next/") || (!path.startsWith("/api/") && /\.[a-z0-9]{1,8}$/i.test(path)))
    return NextResponse.next();
  const own = [process.env.VERCEL_PROJECT_PRODUCTION_URL, "landpro.online", "www.landpro.online", "localhost"]
    .filter(Boolean)
    .map((x) => String(x).replace(/^https?:\/\//, ""));
  const isLandingSubdomain = host.endsWith(".landpro.online") && host !== "www.landpro.online";
  if (isLandingSubdomain && !path.startsWith("/api/")) {
    const subdomain = host.slice(0, -".landpro.online".length);
    if (subdomain && subdomain !== "www") {
      const url = req.nextUrl.clone();
      url.pathname = "/landing/" + subdomain;
      return NextResponse.rewrite(url);
    }
  }
  const adminHost = own.includes(host) || host.endsWith(".vercel.app");
  if (!adminHost) {
    try {
      const resolveUrl = new URL("/api/domain-resolve", req.url);
      resolveUrl.hostname = "landpro.online";
      resolveUrl.protocol = "https:";
      resolveUrl.searchParams.set("hostname", host);
      const r = await fetch(resolveUrl, { headers: { "x-domain-resolve": "1" }, cache: "no-store" }),
        x = await r.json();
      if (x.slug) {
        const url = req.nextUrl.clone();
        url.pathname = "/landing/" + x.slug;
        return NextResponse.rewrite(url);
      }
    } catch {}
  }
  // Site de présentation : « /ar » est la version arabe, publique pour tout le monde.
  if (path === "/ar" || path === "/ar/") {
    const url = req.nextUrl.clone();
    url.pathname = "/site/ar";
    return NextResponse.rewrite(url);
  }
  if (path === "/site") return NextResponse.next();
  if (isPublic(req)) return NextResponse.next();
  if (await valid(req.cookies.get("lm_access")?.value)) return NextResponse.next();
  const session = await refresh(req);
  if (session?.access_token) {
    const res = NextResponse.next();
    res.cookies.set("lm_access", session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: session.expires_in || 3600,
    });
    if (session.refresh_token)
      res.cookies.set("lm_refresh", session.refresh_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    return res;
  }
  if (path.startsWith("/api/")) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  // Visiteur non connecté sur la racine : le site de présentation (le tableau de bord reste sur « / » une fois connecté).
  if (path === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/site";
    return NextResponse.rewrite(url);
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", path);
  return NextResponse.redirect(url);
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
