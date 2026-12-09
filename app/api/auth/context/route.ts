import { publicMessage } from "@landpro/core/public-error";
import { reportError } from "@landpro/core/monitoring";
import { NextResponse } from "next/server";
import { authContext } from "@landpro/core/server-auth";
export async function GET(req: Request) {
  try {
    const a = await authContext(req);
    return NextResponse.json({ is_platform_admin: a.isPlatformAdmin, role: a.role, workspace_id: a.workspaceId });
  } catch (e: any) {
    reportError(e, "api/auth/context");
    return NextResponse.json({ error: publicMessage(e) }, { status: 401 });
  }
}
