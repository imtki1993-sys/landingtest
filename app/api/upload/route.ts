import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > 4.2 * 1024 * 1024)
      return NextResponse.json(
        { error: "Fichiers trop volumineux pour l’upload direct. Réduis chaque lot sous 4 Mo." },
        { status: 413 },
      );
    const form = await req.formData(),
      files = form.getAll("images") as File[];
    if (!files.length) return NextResponse.json({ urls: [] });
    if (files.length > 10) return NextResponse.json({ error: "Maximum 10 fichiers" }, { status: 400 });
    const { s, workspaceId } = await authContext(req);
    const valid = files.filter(
      (f) =>
        (f.type.startsWith("image/") && f.size <= 10 * 1024 * 1024) ||
        (f.type.startsWith("video/") && f.size <= 50 * 1024 * 1024),
    );
    const results = await Promise.all(
      valid.map(async (f) => {
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase(),
          path = `${workspaceId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const { error } = await s.storage.from("landing-images").upload(path, Buffer.from(await f.arrayBuffer()), {
          contentType: f.type,
          cacheControl: "31536000",
          upsert: false,
        });
        if (error) throw error;
        return s.storage.from("landing-images").getPublicUrl(path).data.publicUrl;
      }),
    );
    return NextResponse.json({ urls: results });
  } catch (e: any) {
    reportError(e, "api/upload");
    return NextResponse.json({ error: publicMessage(e) }, { status: 500 });
  }
}
