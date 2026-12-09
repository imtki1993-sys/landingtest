import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
import { reportError } from "@landpro/core/monitoring";
import { authorizeUrl } from "@landpro/core/youcan/client";
import { signState } from "@landpro/core/youcan/security";

export async function GET(req: Request) {
  let workspaceId: string;
  try {
    ({ workspaceId } = await authContext(req));
  } catch {
    return NextResponse.redirect(new URL("/login", req.url), 302);
  }
  try {
    return NextResponse.redirect(authorizeUrl(signState(workspaceId)), 302);
  } catch (e: any) {
    reportError(e, "api/youcan/connect");
    return NextResponse.redirect(new URL("/settings?youcan=error", req.url), 302);
  }
}
