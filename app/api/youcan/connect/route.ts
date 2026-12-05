import { NextResponse } from "next/server";
import { authContext } from "../../../../lib/server-auth";
import { reportError } from "../../../../lib/monitoring";
import { authorizeUrl } from "../../../../lib/youcan/client";
import { signState } from "../../../../lib/youcan/security";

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
