// ─── Provider logo serving ───
// GET /api/providers/[id]/logo — streams the provider's configured logo for
// the editor banner, the admin Provider Management section and the report
// preview (storage/ is not served statically). Session-gated like every
// other asset endpoint.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { readFileSync } from "fs";
import { resolveProviderLogoPath, providerLogoMime } from "@/lib/provider-logos";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const provider = await db.provider.findUnique({ where: { id }, select: { logoPath: true } });
  if (!provider) return NextResponse.json({ error: "Provider not found" }, { status: 404 });

  const path = resolveProviderLogoPath(provider.logoPath);
  if (!path) return NextResponse.json({ error: "Logo not configured" }, { status: 404 });

  const buf = readFileSync(path);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": providerLogoMime(path),
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=300",
    },
  });
}
