-- 0005_provider_management.sql
-- RLA Provider management (Tank RLA "Provider" dropdown + admin CRUD):
-- 1. Provider table — administrator-managed provider records (name, logo,
--    active flag). Seeded with the three initial providers, whose logos point
--    at the application's EXISTING logo files (workspace-relative paths, so
--    the records stay valid when the workspace root moves):
--      Arun Tech  → storage/logos/service-company.png
--      TQ Cert    → storage/logos/rla-company-tq-cert.png
--      TUV India  → storage/logos/rla-client-tuv-india.png
-- 2. TankRlaAssessment.providerId — the provider selected for a report
--    (report-level column so the PDF generator joins it server-side).
--    onDelete: SetNull — deleting a provider never touches saved reports.
-- Safe to re-run: every statement checks for prior existence first.

-- 1. Provider table ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS "Provider" (
    "id"         TEXT    NOT NULL PRIMARY KEY,
    "name"       TEXT    NOT NULL,
    "logoPath"   TEXT,
    "active"     BOOLEAN NOT NULL DEFAULT 1,
    "sortOrder"  INTEGER NOT NULL DEFAULT 0,
    "createdAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "Provider_name_key" ON "Provider"("name");

-- Seed the three initial providers (INSERT only when the name is absent).
INSERT INTO "Provider" ("id", "name", "logoPath", "active", "sortOrder")
SELECT 'provider-arun-tech-seed', 'Arun Tech', 'storage/logos/service-company.png', 1, 0
WHERE NOT EXISTS (SELECT 1 FROM "Provider" WHERE "name" = 'Arun Tech');
INSERT INTO "Provider" ("id", "name", "logoPath", "active", "sortOrder")
SELECT 'provider-tq-cert-seed', 'TQ Cert', 'storage/logos/rla-company-tq-cert.png', 1, 1
WHERE NOT EXISTS (SELECT 1 FROM "Provider" WHERE "name" = 'TQ Cert');
INSERT INTO "Provider" ("id", "name", "logoPath", "active", "sortOrder")
SELECT 'provider-tuv-india-seed', 'TUV India', 'storage/logos/rla-client-tuv-india.png', 1, 2
WHERE NOT EXISTS (SELECT 1 FROM "Provider" WHERE "name" = 'TUV India');

-- 2. TankRlaAssessment.providerId --------------------------------------------
-- (guarded — SQLite has no ADD COLUMN IF NOT EXISTS; re-runs are detected
--  via pragma checks by the apply script, so the plain ALTER is safe there)
ALTER TABLE "TankRlaAssessment" ADD COLUMN "providerId" TEXT;
CREATE INDEX IF NOT EXISTS "TankRlaAssessment_providerId_idx" ON "TankRlaAssessment"("providerId");
