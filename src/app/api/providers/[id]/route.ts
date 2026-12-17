// ─── Provider management API — single provider (RLA) ───
// PUT    /api/providers/[id]  — update name / active flag / logo (ADMIN only).
// DELETE /api/providers/[id]  — delete (ADMIN only), subject to the existing
//                                report-history safeguard: a provider that is
//                                referenced by saved reports CANNOT be deleted
//                                (the API refuses with 409) — deactivate it
//                                instead so report history stays intact.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { writeFileSync, mkdirSync, unlinkSync, existsSync } from "fs";
import { join } from "path";
import { WORKSPACE_ROOT } from "@/lib/workspace-root";
import { resolveProviderLogoPath } from "@/lib/provider-logos";

const PROVIDER_LOGO_DIR = `${WORKSPACE_ROOT}/storage/logos/providers`;
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

async function storeLogo(file: File): Promise<string | null> {
  if (file.size > MAX_LOGO_BYTES || !ALLOWED_MIME.includes(file.type)) return null;
  const buffer = Buffer.from(await file.arrayBuffer());
  // Content sniffing — declared type and actual bytes must agree.
  let mime: string | null = null;
  if (buffer.length >= 12) {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) mime = "image/jpeg";
    else if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) mime = "image/png";
    else if (buffer.toString("ascii", 0, 4) === "GIF8") mime = "image/gif";
    else if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") mime = "image/webp";
  }
  if (!mime || mime !== file.type) return null;
  mkdirSync(PROVIDER_LOGO_DIR, { recursive: true });
  const ext = EXT_BY_MIME[mime] ?? "png";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -1);
  const filePath = join(PROVIDER_LOGO_DIR, `provider_${stamp}.${ext}`);
  writeFileSync(filePath, buffer);
  return filePath.startsWith(WORKSPACE_ROOT + "/") ? filePath.slice(WORKSPACE_ROOT.length + 1) : filePath;
}

type AdminSession = NonNullable<Awaited<ReturnType<typeof getSession>>>;

async function requireAdmin(req: NextRequest): Promise<{ session: AdminSession } | { error: NextResponse }> {
  const session = await getSession(req);
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (session.dashboardRole !== "ADMIN") {
    return { error: NextResponse.json({ error: "Forbidden — administrators only" }, { status: 403 }) };
  }
  return { session };
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin(req);
  if ("error" in guard) return guard.error;
  const { id } = await ctx.params;
  const existing = await db.provider.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Provider not found" }, { status: 404 });

  const contentType = req.headers.get("content-type") ?? "";
  const data: Record<string, unknown> = {};

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const name = String(formData.get("name") ?? "").trim();
    if (name) {
      if (name !== existing.name) {
        const dupe = await db.provider.findUnique({ where: { name } });
        if (dupe) return NextResponse.json({ error: `Provider '${name}' already exists` }, { status: 409 });
      }
      data.name = name;
    }
    const active = formData.get("active");
    if (active !== null) data.active = String(active) === "true" || String(active) === "1";
    const file = formData.get("logo") as File | null;
    if (file && file.size > 0) {
      const logoPath = await storeLogo(file);
      if (!logoPath) {
        return NextResponse.json(
          { error: "Unsupported logo file (use JPEG, PNG, WebP or GIF up to 5 MB)" },
          { status: 400 },
        );
      }
      data.logoPath = logoPath;
      // Replace behaviour: the previous logo file is deleted (never referenced
      // by anything else — provider logos live in a dedicated directory).
      const old = resolveProviderLogoPath(existing.logoPath);
      if (old && old.includes("/storage/logos/providers/")) {
        try { unlinkSync(old); } catch { /* already gone */ }
      }
    }
  } else {
    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    if (body.name !== undefined) {
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ error: "Provider name cannot be empty" }, { status: 400 });
      if (name !== existing.name) {
        const dupe = await db.provider.findUnique({ where: { name } });
        if (dupe) return NextResponse.json({ error: `Provider '${name}' already exists` }, { status: 409 });
      }
      data.name = name;
    }
    if (body.active !== undefined) data.active = Boolean(body.active);
    if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
    if (body.logoPath !== undefined) data.logoPath = String(body.logoPath ?? "").trim() || null;
  }

  const updated = await db.provider.update({ where: { id }, data: data as never });
  await recordAudit({
    userId: guard.session.id,
    userName: guard.session.name,
    action: "UPDATE",
    entity: "Provider",
    entityId: id,
    details: `Updated provider ${updated.name}`,
  });
  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin(req);
  if ("error" in guard) return guard.error;
  const { id } = await ctx.params;
  const existing = await db.provider.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Provider not found" }, { status: 404 });

  // Report-history safeguard: a provider referenced by saved reports cannot
  // be deleted — deactivate it instead so historical reports keep their
  // provider name/logo and the dropdown stays clean for new reports.
  const usedBy = await db.tankRlaAssessment.count({ where: { providerId: id } });
  if (usedBy > 0) {
    return NextResponse.json(
      {
        error: `${existing.name} is used by ${usedBy} saved report${usedBy === 1 ? "" : "s"} and cannot be deleted. Deactivate it instead to hide it from new reports while keeping report history intact.`,
        usedBy,
      },
      { status: 409 },
    );
  }

  const old = resolveProviderLogoPath(existing.logoPath);
  if (old && old.includes("/storage/logos/providers/")) {
    try { unlinkSync(old); } catch { /* already gone */ }
  }
  await db.provider.delete({ where: { id } });
  await recordAudit({
    userId: guard.session.id,
    userName: guard.session.name,
    action: "DELETE",
    entity: "Provider",
    entityId: id,
    details: `Deleted provider ${existing.name}`,
  });
  return NextResponse.json({ ok: true });
}
