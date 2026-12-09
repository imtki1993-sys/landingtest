import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
type Row = Record<string, string>;
const ROOT = path.join(process.cwd(), "vendor", "ui-ux-pro-max", "data");
function csv(name: string): Row[] {
  const s = fs.readFileSync(path.join(ROOT, name), "utf8");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (q && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else q = !q;
    } else if (ch === "," && !q) {
      row.push(cell);
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !q) {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const h = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), (r[i] || "").trim()])));
}
export async function GET() {
  try {
    return NextResponse.json({
      styles: csv("styles.csv")
        .map((r) => ({
          id: r["Style ID"] || r["Style Category"],
          name: r["Style Category"],
          keywords: r.Keywords || "",
          bestFor: r["Best For"] || "",
          variables: r["Design System Variables"] || "",
          primaryColors: r["Primary Colors"] || "",
          secondaryColors: r["Secondary Colors"] || "",
          effects: r["Effects & Animation"] || "",
        }))
        .filter((x) => x.name),
      patterns: csv("landing.csv")
        .map((r) => ({
          id: r["Pattern ID"] || r["Pattern Name"],
          name: r["Pattern Name"],
          sections: r["Section Order"] || "",
          keywords: r.Keywords || "",
        }))
        .filter((x) => x.name),
      colors: csv("colors.csv")
        .map((r) => ({
          name: r["Product Type"],
          primary: r.Primary,
          secondary: r.Secondary,
          accent: r.Accent,
          background: r.Background,
          foreground: r.Foreground,
          card: r.Card,
          border: r.Border,
          muted: r.Muted,
        }))
        .filter((x) => x.name),
      typography: csv("typography.csv")
        .map((r) => ({
          name: r["Font Pairing Name"],
          heading: r["Heading Font"],
          body: r["Body Font"],
          mood: r["Mood/Style Keywords"] || "",
        }))
        .filter((x) => x.name),
    });
  } catch (e: any) {
    reportError(e, "api/uiux-library");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
