// Isolation des comptes : le serveur lit la base avec la clé secrète (sans RLS), donc chaque requête
// sur une table qui appartient à un compte doit filtrer ou écrire son workspace_id.
// Ce test lit le code de l'API, de lib/ et des paquets : une requête oubliée fait échouer la CI.
// Exception voulue (cron de la plateforme, page publique, id déjà vérifié…) : un commentaire
// « // tenant-ok: <raison> » sur l'une des 3 lignes au-dessus de la requête.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

/** Tables avec une colonne workspace_id, d'après supabase/schema.md. */
function tenantTables(): Set<string> {
  const md = readFileSync(join(ROOT, "supabase/schema.md"), "utf8");
  const out = new Set<string>();
  const parts = md.split(/^## /m).slice(1);
  for (const p of parts) {
    const name = p.split("\n")[0].trim();
    if (/^\w+$/.test(name) && /\|\s*workspace_id\s*\|/.test(p)) out.add(name);
  }
  return out;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(f) ? [p] : [];
  });
}

/** Requêtes sur une table d'un compte sans workspace_id ni exception commentée. */
export function unscopedQueries(source: string, tables: Set<string>): string[] {
  const found: string[] = [];
  const lines = source.split("\n");
  for (const m of source.matchAll(/\.from\(\s*["'](\w+)["']\s*\)/g)) {
    const table = m[1];
    const at = m.index ?? 0;
    if (!tables.has(table)) continue;
    // stockage (s.storage.from("bucket")) : ce n'est pas une table
    if (/storage\s*$/.test(source.slice(Math.max(0, at - 40), at).replace(/\s+/g, ""))) continue;
    const end = source.indexOf(";", at);
    const chunk = source.slice(at, end > 0 ? Math.min(end, at + 1500) : at + 1500);
    if (/workspace_id|workspaceId/.test(chunk)) continue;
    const line = source.slice(0, at).split("\n").length;
    const above = lines.slice(Math.max(0, line - 4), line).join("\n");
    if (/tenant-ok:/.test(above)) continue;
    found.push(`ligne ${line} : ${table}`);
  }
  return found;
}

describe("isolation des comptes (workspace_id)", () => {
  const tables = tenantTables();

  it("connaît les tables des comptes", () => {
    expect(tables.size).toBeGreaterThan(20);
    expect(tables.has("orders")).toBe(true);
    expect(tables.has("leads")).toBe(true);
  });

  it("détecte une requête sans filtre de compte", () => {
    const bad = `await s.from("orders").update({ x: 1 }).eq("id", id);`;
    const ok = `await s.from("orders").update({ x: 1 }).eq("id", id).eq("workspace_id", workspaceId);`;
    const allowed = `// tenant-ok: cron\nawait s.from("orders").select("id");`;
    expect(unscopedQueries(bad, tables)).toHaveLength(1);
    expect(unscopedQueries(ok, tables)).toHaveLength(0);
    expect(unscopedQueries(allowed, tables)).toHaveLength(0);
  });

  it("chaque requête de l'API, de lib/ et des paquets filtre par compte", () => {
    const problems = [
      ...files(join(ROOT, "app/api")),
      ...files(join(ROOT, "lib")),
      ...files(join(ROOT, "packages/core/src")),
      ...files(join(ROOT, "packages/shared/src")),
    ].flatMap((f) => unscopedQueries(readFileSync(f, "utf8"), tables).map((x) => `${f.slice(ROOT.length + 1)} ${x}`));
    expect(problems).toEqual([]);
  });
});
