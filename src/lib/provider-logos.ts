// ─── Provider logos — shared resolution helpers ───
// Provider records store a workspace-relative path (or an absolute one, for
// data copied between environments). Everything that renders or serves a
// provider logo resolves through here so both behaviours stay consistent:
//   • relative "storage/logos/providers/x.png" → WORKSPACE_ROOT/x
//   • absolute "/tmp/.../storage/logos/providers/x.png" → used as-is
import { existsSync } from "fs";
import { join, isAbsolute } from "path";
import { WORKSPACE_ROOT } from "@/lib/workspace-root";

/** Resolve a stored provider logoPath to an existing absolute path, or null. */
export function resolveProviderLogoPath(logoPath: string | null | undefined): string | null {
  const raw = String(logoPath ?? "").trim();
  if (!raw) return null;
  const candidate = isAbsolute(raw) ? raw : join(WORKSPACE_ROOT, raw);
  return existsSync(candidate) ? candidate : null;
}

/** MIME type for a stored logo path (by extension). */
export function providerLogoMime(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "application/octet-stream";
}
