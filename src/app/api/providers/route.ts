// ─── Provider management API (RLA) ───
// Backs the admin Provider Management section and the Tank RLA "Provider"
// dropdown. Providers persisted here are the SINGLE source of the dropdown
// options — a provider added by an administrator becomes available in new
// RLA reports immediately, with no code change or redeployment.
//
// GET    /api/providers        — list (any signed-in user; the editor dropdown
//                                and admin section both read this)
// POST   /api/providers        — create (ADMIN only). Multipart with an
//                                optional logo file, or JSON { name }.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { WORKSPACE_ROOT } from "@/lib/workspace-root";

const PROVIDER_LOGO_DIR = `${WORKSPACE_ROOT}/storage/logos/providers`;
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Content-sniff a logo upload — declared type and actual bytes must agree. */
async function sniffLogo(file: File): Promise<string | null> {
  if (file.size > MAX_LOGO_BYTES) return null;
  if (!ALLOWED_MIME.includes(file.type)) return null;
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length >= 12) {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg" === file.type ? file.type : null;
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return file.type === "image/png" ? file.type : null;
    if (buffer.toString("ascii", 0, 4) === "GIF8") return file.type === "image/gif" ? file.type : null;
    if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return file.type === "image/webp" ? file.type : null;
  }
  return null;
}

/** Save a logo file and return its workspace-relative path. */
async function storeLogo(file: File): Promise<string | null> {
  const mime = await sniffLogo(file);
  if (!mime) return null;
  mkdirSync(PROVIDER_LOGO_DIR, { recursive: true });
  const ext = EXT_BY_MIME[mime] ?? "png";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -1);
  const filePath = join(PROVIDER_LOGO_DIR, `provider_${stamp}.${ext}`);
  writeFileSync(filePath, Buffer.from(await file.arrayBuffer()));
  // Store workspace-relative so records survive a workspace-root move.
  return filePath.startsWith(WORKSPACE_ROOT + "/") ? filePath.slice(WORKSPACE_ROOT.length + 1) : filePath;
}

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const items = await db.provider.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.dashboardRole !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden — administrators only" }, { status: 403 });
  }

  const contentType = req.headers.get("content-type") ?? "";
  let name = "";
  let logoPath: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    name = String(formData.get("name") ?? "").trim();
    const file = formData.get("logo") as File | null;
    if (file && file.size > 0) {
      logoPath = await storeLogo(file);
      if (!logoPath) {
        return NextResponse.json(
          { error: "Unsupported logo file (use JPEG, PNG, WebP or GIF up to 5 MB)" },
          { status: 400 },
        );
      }
    }
  } else {
    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    name = String(body.name ?? "").trim();
    logoPath = String(body.logoPath ?? "").trim() || null;
  }

  if (!name) return NextResponse.json({ error: "Provider name is required" }, { status: 400 });
  const existing = await db.provider.findUnique({ where: { name } });
  if (existing) {
    return NextResponse.json({ error: `Provider '${name}' already exists` }, { status: 409 });
  }

  const maxSort = await db.provider.aggregate({ _max: { sortOrder: true } });
  const created = await db.provider.create({
    data: { name, logoPath, active: true, sortOrder: (maxSort._max.sortOrder ?? 0) + 1 },
  });

  await recordAudit({
    userId: session.id,
    userName: session.name,
    action: "CREATE",
    entity: "Provider",
    entityId: created.id,
    details: `Added provider ${created.name}`,
  });
  return NextResponse.json(created, { status: 201 });
}
