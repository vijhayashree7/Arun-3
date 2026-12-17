"use client";

// ─── Tank RLA report form (workflow corrected to match Vessel RLA exactly) ───
//
// The main-step workflow is IDENTICAL to Vessel RLA (the shared pipeline
// editor in RLE mode): EXACTLY FOUR steps —
//   Step 1  Report Details            (the Vessel RLA Report Header screen:
//                                     TQ Cert / TÜV logo banner, Report
//                                     Header card — Report Number, Client,
//                                     Plant Location, Unit Name, Equipment
//                                     Description, Identification No., MOC,
//                                     Applicable Standard, Standard Edition,
//                                     From/To Date — then First-Page Title
//                                     Boxes and the Primary Inspection Photo)
//   Step 2  Inspection Findings       (Tank Technical Data, Tank Nozzle Data,
//                                     Tank Drawings – Shell, UT Thickness
//                                     Measurement – Shell)
//   Step 3  Remnant Life Calculation  (API 653 – Stability for Continued
//                                     Service Certification with the
//                                     Corrosion Rate / Remaining Life /
//                                     Minimum Shell Thickness / Next
//                                     Inspection Due result boxes)
//   Step 4  Findings & Photos         (Observation and Summary entries,
//                                     Conclusions & Recommendations table,
//                                     Inspection Photographs, Sign-Off
//                                     Details)
// The former eight main steps are grouped under these four — no Tank section
// or its saved data was removed. The Table of Contents remains a PDF-only
// feature generated from the section plan (as in the reference), so no editor
// step is spent on it. Save Draft / Proceed to Next / Previous / Review
// Report navigation mirrors the reference implementation.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Loader2, Minus, Plus, RefreshCcw, Save, Trash2,
  ImagePlus, PenTool, Download, Pencil, Camera, Type,
} from "lucide-react";
import { toast } from "sonner";
import { useAutosave, readAutosaveBackup } from "@/hooks/use-autosave";
import { AutosaveStatus } from "@/components/autosave-status";
import { ClickableSteps } from "@/components/step-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { AuthImage } from "@/components/auth-image";
import { RichTextArea } from "@/components/rich-text";
import { SuggestInput } from "@/components/ui/suggest-input";
import { apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store";
import { REVIEWED_BY_NAME, REVIEWED_BY_DESIGNATION } from "@/lib/reviewed-by";
import { vutmFractionDisplay } from "@/lib/vessel-ut-reference";
import {
  TANK_RLA_CUSTOM,
  TANK_RLA_NOZZLE_NUMBERS,
  TANK_RLA_NOZZLE_DESCRIPTIONS,
  TANK_RLA_MATERIAL_OPTIONS,
  TANK_RLA_ASSET_POSITION_OPTIONS,
  TANK_RLA_DESIGN_CODE_OPTIONS,
  TANK_RLA_TANK_TYPE_OPTIONS,
  TANK_RLA_ROOF_TYPE_OPTIONS,
  TANK_RLA_FOUNDATION_TYPE_OPTIONS,
  TANK_RLA_PRESSURE_UNITS,
  TANK_RLA_CERT_TITLE,
  addUtLocation,
  removeUtLocation,
  computeLocationMinT,
  computeLocationWallLoss,
  isLocationMinAuto,
  isLocationWallLossAuto,
  defaultTankRlaFormState,
  defaultTankRlaCertBoxes,
  TANK_RLA_WIZARD_STEPS,
  TANK_RLA_HEADER_MOC_OPTIONS,
  TANK_RLA_EDITIONS,
  TANK_RLA_APPLICABLE_STANDARDS,
  defaultConclusionRow,
  defaultObservationEntry,
  defaultLabelValueRow,
  defaultNozzleRow,
  defaultShellDrawing,
  defaultUtReadingRow,
  defaultUtShell,
  tankRlaNozzleSizeOptions,
  tankRlaNozzleSchedulesFor,
  tankRlaNozzleNominalThickness,
  tankRlaNozzleScheduleIsValid,
  type TankRlaFormState,
  type TankRlaSignatory,
  type TankRlaLabelValueRow,
  type TankRlaTechnicalData,
  type TankRlaConclusionRow,
  type TankRlaObservationEntry,
  type TankRlaNozzleRow,
  type TankRlaDrawing,
  type TankRlaCertBox,
  type TankRlaUtShell,
  type TankRlaUtReadingRow,
  type TankRlaPhoto,
} from "@/lib/tank-rla-form";

interface TankRlaReportRecord {
  id: string;
  reportNumber: string;
  reportType: string;
  status: string;
  revisionNumber: number;
  inspectionDate: string;
  inspectorName: string;
  clientId: string;
  plantId?: string | null;
  location?: string | null;
  formState: string | null;
  client?: { id: string; name: string };
  plant?: { id: string; name: string; location: string | null } | null;
  providerId?: string | null;
  provider?: { id: string; name: string; logoPath: string | null } | null;
  updatedAt?: string;
}

/** Provider option for the Report Details dropdown — sourced from the
    admin-managed Provider table (/api/providers), never hardcoded here. */
interface ProviderOption {
  id: string;
  name: string;
  logoPath?: string | null;
  active?: boolean;
}

interface ClientOption {
  id: string;
  name: string;
  logoPath?: string | null;
  metro?: boolean;
  plants: Array<{ id: string; name: string; location: string | null }>;
}

// ── Numeric-only input (digits + one decimal point). Neutral background. ──
// Fix: auto-calculated values are shown as GHOST text next to an EMPTY input
// (never injected as the input's value). The input's value is always exactly
// what the operator typed — empty stays empty (never auto-0), decimals such as
// 7.85 / 10.25 / 12.70 type normally, and recalculating can never overwrite
// or snap the text while the operator is typing. Clearing the input reverts
// the cell to the ghost auto value.
function NumField({ value, onChange, placeholder, suffix, disabled, className, muted, autoValue }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suffix?: string;
  disabled?: boolean;
  className?: string;
  muted?: boolean;
  /** Auto-calculated value to show as ghost text while the real input is empty. */
  autoValue?: string;
}) {
  const showGhost = Boolean(
    !disabled && muted && autoValue !== undefined && String(value ?? "").trim() === "" && String(autoValue).trim() !== "",
  );
  return (
    <div className={`relative flex w-full items-stretch ${className ?? ""}`}>
      <Input
        inputMode="decimal"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (text && /[^0-9.]/.test(text)) {
            e.preventDefault();
            onChange(text.replace(/[^0-9.]/g, ""));
          }
        }}
        placeholder={placeholder}
        className={`h-8 text-xs ${muted ? "text-zinc-400 italic" : "text-zinc-900"}`}
      />
      {showGhost ? (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 inline-flex items-center overflow-hidden text-xs italic text-zinc-400">
          {autoValue}
        </span>
      ) : null}
      {suffix ? (
        <span className="inline-flex min-w-[30px] items-center justify-center rounded-r-md border border-input border-l-0 bg-zinc-100 px-1.5 text-[10px] font-semibold text-zinc-600">{suffix}</span>
      ) : null}
    </div>
  );
}

function ManualText({ label, value, onChange, placeholder, rows }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-zinc-700">{label}</Label>
      {rows ? (
        <Textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="text-sm" />
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="text-sm" />
      )}
    </div>
  );
}

// ── Auto-growing textarea — row height follows content (never clips). ──
function AutoTextarea({ value, onChange, placeholder, className, minHeight = 44 }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string; minHeight?: number;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }, [minHeight]);
  useEffect(() => { resize(); }, [value, resize]);
  return (
    <Textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onInput={resize}
      placeholder={placeholder}
      className={className}
      rows={2}
    />
  );
}

// ── A labelled field cell used inside the Tank Technical Data grid. ──
function TechCell({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={`space-y-1 ${full ? "md:col-span-2" : ""}`}>
      <Label className="text-xs font-semibold text-zinc-700">{label}</Label>
      {children}
    </div>
  );
}

// ── Dropdown + optional Custom text input (revealed when Custom is chosen). ──
function SelectWithCustom({ value, customValue, options, onValueChange, onCustomChange, placeholder, className }: {
  value: string; customValue: string; options: readonly string[];
  onValueChange: (v: string) => void; onCustomChange: (v: string) => void;
  placeholder?: string; className?: string;
}) {
  const isCustom = value === TANK_RLA_CUSTOM;
  return (
    <div className="space-y-1">
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger className={`h-8 text-xs ${className ?? ""}`}>
          <SelectValue placeholder={placeholder ?? "Select"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o} value={o}>{o === TANK_RLA_CUSTOM ? "Custom" : o}</SelectItem>)}
        </SelectContent>
      </Select>
      {isCustom ? (
        <Input
          value={customValue}
          onChange={(e) => onCustomChange(e.target.value)}
          placeholder="Enter custom value"
          className="h-8 text-xs"
        />
      ) : null}
    </div>
  );
}

const SIGNATORY_KEYS = ["signPrepared", "signReviewed", "signApproved"] as const;

// ── Select with a free-text "Custom / Other" entry — the SAME control the
//    shared pipeline editor uses for the Vessel RLA Report Header
//    (Applicable Standard / Standard Edition). The TYPED value — never the
//    word "Custom" — is stored and printed verbatim; a saved value that is
//    not a preset option reopens in Custom mode with the stored text. ──
function DptSelectControl({ value, onChange, options, placeholder, customLabel = "Custom" }: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder: string;
  customLabel?: string;
}) {
  const opts = [...options, customLabel];
  const matchesPreset = options.some((o) => o === value);
  const isCustom = value !== "" && !matchesPreset;
  const [showCustom, setShowCustom] = useState(isCustom);
  const lastLocalValue = useRef<string | null>(null);
  useEffect(() => {
    if (lastLocalValue.current !== null && lastLocalValue.current === value) return;
    lastLocalValue.current = null;
    setShowCustom(value !== "" && !options.some((o) => o === value));
  }, [value, options]);
  const setLocalValue = (v: string) => {
    lastLocalValue.current = v;
    onChange(v);
  };
  const dropdownKey = showCustom ? customLabel : matchesPreset ? value : "";
  return (
    <div className="flex flex-col gap-1.5">
      <Select
        value={dropdownKey || undefined}
        onValueChange={(key) => {
          if (key === customLabel) {
            setShowCustom(true);
            if (matchesPreset) setLocalValue("");
          } else {
            setShowCustom(false);
            setLocalValue(key);
          }
        }}
      >
        <SelectTrigger className="h-8 text-sm">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {opts.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
      {showCustom ? (
        <Input
          value={value}
          onChange={(e) => setLocalValue(e.target.value)}
          placeholder="Enter custom value"
          className="h-8 text-sm"
        />
      ) : null}
    </div>
  );
}
const SIGNATORY_LABELS: Record<(typeof SIGNATORY_KEYS)[number], string> = {
  signPrepared: "Prepared By",
  signReviewed: "Reviewed By",
  signApproved: "Approved By",
};

export function TankRlaReportFormView() {
  const { openTankRlaReport, setView, goToMyDashboard, refresh, user, editingTankRlaReportId, setEditingTankRlaReportId } = useAppStore();

  const [report, setReport] = useState<TankRlaReportRecord | null>(null);
  const [form, setForm] = useState<TankRlaFormState>(defaultTankRlaFormState());
  const [reportNumber, setReportNumber] = useState("");
  const [clientId, setClientId] = useState("");
  const [plantId, setPlantId] = useState("");
  // Selected provider (RLA) — report-level column, mandatory before Step 2.
  const [providerId, setProviderId] = useState("");
  // Admin-managed provider options for the dropdown (live from the Provider
  // table — a provider added in the Admin Dashboard appears here without a
  // code change or redeployment).
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [providerLogosBust, setProviderLogosBust] = useState(0);
  // Full-screen image viewer for the compact photo/drawing thumbnails.
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [zoomAlt, setZoomAlt] = useState("");
  const [location, setLocation] = useState("");
  const [inspectionDate, setInspectionDate] = useState("");
  const [inspectorName, setInspectorName] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1);
  const [imgBust, setImgBust] = useState(0);
  const [uploading, setUploading] = useState<string | null>(null);
  const [editingBoxId, setEditingBoxId] = useState<string | null>(null);

  const reportRef = useRef<TankRlaReportRecord | null>(null);
  reportRef.current = report;
  const mainFileRef = useRef<HTMLInputElement>(null);

  // The fixed FOUR-step workflow of Vessel RLA — no per-drawing main steps,
  // no Table-of-Contents step (the TOC stays a PDF-only feature generated
  // from the section plan, exactly like the reference implementation).
  const enabledDrawings = useMemo(() => form.shellDrawings.filter((d) => d.enabled), [form.shellDrawings]);
  const steps = TANK_RLA_WIZARD_STEPS;
  const lastStep = steps.length; // 4
  const currentStep = Math.min(step, lastStep);
  const patch = useCallback((p: Partial<TankRlaFormState>) => setForm((f) => ({ ...f, ...p })), []);

  // Patch inside the API 653 certification block.
  const patchCert = useCallback((p: Partial<TankRlaFormState["certification"]>) =>
    setForm((f) => ({ ...f, certification: { ...f.certification, ...p } })), []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch<{ items: ClientOption[] }>("/api/clients");
        setClients(res.items ?? []);
      } catch { /* dropdown stays empty */ }
    })();
    // Providers — the same list the Admin Dashboard manages; refreshed on
    // every editor mount so a newly added provider is immediately selectable.
    void (async () => {
      try {
        const res = await apiFetch<{ items: ProviderOption[] }>("/api/providers");
        setProviders((res.items ?? []).filter((p) => p.active !== false));
      } catch { /* dropdown stays empty */ }
    })();
  }, []);

  // load existing report
  useEffect(() => {
    if (!editingTankRlaReportId) return;
    void (async () => {
      setLoading(true);
      setError("");
      try {
        const r = await apiFetch<TankRlaReportRecord>(`/api/tank-rla/${editingTankRlaReportId}`);
        setReport(r);
        setReportNumber(r.reportNumber);
        setClientId(r.clientId);
        setPlantId(r.plantId ?? "");
        setProviderId(r.providerId ?? "");
        setLocation(r.location ?? "");
        setInspectionDate((r.inspectionDate ?? "").slice(0, 10));
        setInspectorName(r.inspectorName ?? "");
        const loadedForm: TankRlaFormState = r.formState
          ? { ...defaultTankRlaFormState(), ...(JSON.parse(r.formState) as Partial<TankRlaFormState>) }
          : defaultTankRlaFormState();
        setForm(loadedForm);
        setReportStatus(r.status ?? null);
        const serverSnap = JSON.stringify(loadedForm);
        autosave.setBaseline(serverSnap);
        const backup = readAutosaveBackup(`aruntech:autosave:tank-rla:${r.id}`);
        if (backup && backup.ts > Date.parse(r.updatedAt ?? "") && backup.snapshot !== serverSnap) {
          try {
            const parsed = JSON.parse(backup.snapshot) as Partial<TankRlaFormState>;
            setForm({ ...defaultTankRlaFormState(), ...parsed });
            toast.success(`Recovered unsaved changes from ${new Date(backup.ts).toLocaleTimeString()} — saved automatically.`);
          } catch { /* corrupted backup — ignore */ }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load report");
      } finally {
        setLoading(false);
      }
    })();
  }, [editingTankRlaReportId]);

  const selectedClient = clients.find((c) => c.id === clientId);
  const plantsForClient = selectedClient?.plants ?? [];
  const selectedProvider = providers.find((p) => p.id === providerId);

  // ── Step-1 mandatory fields (Fix: Provider + Client + Plant Location +
  //    Report Number must all be present before proceeding to Step 2). ──
  function step1MandatoryMissing(): string[] {
    const missing: string[] = [];
    if (!reportNumber.trim()) missing.push("Report Number");
    if (!providerId) missing.push("Provider");
    if (!clientId) missing.push("Client");
    if (!plantId) missing.push("Plant Location");
    return missing;
  }

  /** Guard for leaving Step 1: shows one clear message naming every missing
   *  mandatory field and keeps the editor on Step 1 when anything is missing. */
  function ensureStep1Complete(): boolean {
    if (currentStep !== 1) return true;
    const missing = step1MandatoryMissing();
    if (missing.length) {
      toast.error(`Required fields missing: ${missing.join(", ")}`);
      setError(`Required fields missing: ${missing.join(", ")}`);
      return false;
    }
    setError("");
    return true;
  }

  function onClientChange(next: string) {
    setClientId(next);
    const c = clients.find((cl) => cl.id === next);
    const firstPlant = c?.plants[0];
    setPlantId(firstPlant?.id ?? "");
    setLocation(firstPlant?.location ?? "");
  }

  // ── save (create on first save, update afterwards) ──
  // `formOverride` lets a handler save a freshly-built state in the same tick
  // (the React state update has not landed in the closure yet).
  async function saveAll(thenAdvance = false, thenReview = false, opts?: { silent?: boolean }, formOverride?: TankRlaFormState): Promise<string | null> {
    const quiet = opts?.silent === true;
    if (!reportNumber.trim()) { if (!quiet) toast.error("Report number is required — please enter a report number"); return null; }
    if (!clientId) { if (!quiet) toast.error("Client is required"); return null; }
    setSaving(true);
    try {
      let id = editingTankRlaReportId;
      const payload = {
        reportNumber: reportNumber.trim(),
        clientId,
        plantId: plantId || null,
        providerId: providerId || null,
        location: location.trim(),
        inspectionDate,
        inspectorName: inspectorName.trim() || user?.name || "",
        formState: formOverride ?? form,
      };
      if (!id) {
        const created = await apiFetch<TankRlaReportRecord>("/api/tank-rla", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        id = created.id;
        setReportNumber(created.reportNumber);
        setEditingTankRlaReportId(id);
        setReport(created);
        setReportStatus(created.status);
        if (!quiet) toast.success("Tank RLA report created");
      } else {
        const updated = await apiFetch<TankRlaReportRecord>(`/api/tank-rla/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        setReport(updated);
        if (!quiet) toast.success("Saved");
      }
      refresh();
      if (thenReview && id) openTankRlaReport(id);
      else if (thenAdvance) setStep((s) => Math.min(s + 1, lastStep));
      return id;
    } catch (e) {
      if (!quiet) toast.error((e as Error).message ?? "Save failed");
      return null;
    } finally {
      setSaving(false);
    }
  }

  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const AUTOSAVE_EDITABLE = ["Draft", "Returned for Revision", "Changes Pending Review"];
  const autosaveSnapshot = useMemo(() => JSON.stringify(form), [form]);
  const autosave = useAutosave({
    enabled:
      (Boolean(report?.id) && (!reportStatus || AUTOSAVE_EDITABLE.includes(reportStatus))) ||
      (!report && Boolean(clientId) && Boolean(reportNumber.trim())),
    snapshot: autosaveSnapshot,
    save: () => saveAll(false, false, { silent: true }).then((savedId) => Boolean(savedId)),
    storageKey: report?.id ? `aruntech:autosave:tank-rla:${report.id}` : null,
    debounceMs: 1200,
  });

  // ── image upload (single endpoint, kind-based) ──
  async function uploadImage(kind: string, file: File): Promise<string | null> {
    const rep = reportRef.current;
    const id = rep?.id ?? editingTankRlaReportId;
    if (!id) {
      toast.info("Image kept for the next save — fill Client first, then Save Draft.");
      return null;
    }
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      const token = typeof window !== "undefined" ? window.localStorage.getItem("ira_session_token") : null;
      const res = await fetch(`/api/tank-rla/${id}/upload`, {
        method: "POST",
        body: fd,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? "Upload failed");
      }
      const data = await res.json();
      setImgBust((b) => b + 1);
      toast.success(`Uploaded "${file.name}"`);
      return data.path as string;
    } catch (e) {
      toast.error(`Upload failed for "${file.name}": ${(e as Error).message}`);
      return null;
    } finally {
      setUploading(null);
    }
  }

  async function uploadSignature(key: (typeof SIGNATORY_KEYS)[number], file: File) {
    const kind = key === "signPrepared" ? "sig-prepared" : key === "signReviewed" ? "sig-reviewed" : "sig-approved";
    const path = await uploadImage(kind, file);
    if (path) patch({ [key]: { ...form[key], signaturePath: path } } as Partial<TankRlaFormState>);
  }

  // Certification signature (API 653 section) — kind "sig-cert".
  async function uploadCertSignature(file: File) {
    const path = await uploadImage("sig-cert", file);
    if (path) patchCert({ signature: { ...form.certification.signature, signaturePath: path } });
  }

  async function removeCertSignature() {
    const id = reportRef.current?.id ?? editingTankRlaReportId;
    if (!id) return;
    try {
      await apiFetch(`/api/tank-rla/${id}/upload?kind=sig-cert`, { method: "DELETE" });
      patchCert({ signature: { ...form.certification.signature, signaturePath: null } });
      setImgBust((b) => b + 1);
      toast.success("Signature removed");
    } catch (e) {
      toast.error((e as Error).message ?? "Delete failed");
    }
  }

  // Certification attachment — kind "certificate" (Replace deletes the old file).
  async function uploadCertAttachment(file: File) {
    const path = await uploadImage("certificate", file);
    if (path) patchCert({ attachmentPath: path });
  }

  async function removeCertAttachment() {
    const id = reportRef.current?.id ?? editingTankRlaReportId;
    if (!id) return;
    try {
      await apiFetch(`/api/tank-rla/${id}/upload?kind=certificate`, { method: "DELETE" });
      patchCert({ attachmentPath: null });
      setImgBust((b) => b + 1);
      toast.success("Attachment removed");
    } catch (e) {
      toast.error((e as Error).message ?? "Delete failed");
    }
  }

  async function uploadMainPhoto(file: File) {
    const path = await uploadImage("main", file);
    if (path) patch({ mainImagePath: path });
  }

  async function removeMainPhoto() {
    const id = reportRef.current?.id ?? editingTankRlaReportId;
    if (!id) return;
    try {
      await apiFetch(`/api/tank-rla/${id}/upload?kind=main`, { method: "DELETE" });
      patch({ mainImagePath: null });
      setImgBust((b) => b + 1);
      toast.success("Removed");
    } catch (e) {
      toast.error((e as Error).message ?? "Delete failed");
    }
  }

  // ── Inspection Photographs (Step 4 — Findings & Photos). Every uploaded
  //    photograph carries ONLY its own individual caption — nothing is
  //    auto-assigned and no caption is shared between photographs. ──
  async function uploadInspectionPhotos(files: File[]) {
    const added: TankRlaPhoto[] = [];
    for (const f of files) {
      const path = await uploadImage("photo", f);
      if (path) {
        added.push({ id: `ph-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`, path, caption: "", enabled: true });
      }
    }
    if (added.length) patch({ photos: [...form.photos, ...added] });
  }

  function removeInspectionPhoto(id: string) {
    patch({ photos: form.photos.filter((p) => p.id !== id) });
  }

  async function uploadShellDrawing(drawingId: string, file: File) {
    const path = await uploadImage("drawing", file);
    if (path) {
      patch({
        shellDrawings: form.shellDrawings.map((d) => (d.id === drawingId ? { ...d, imagePath: path } : d)),
      });
    }
  }

  async function clearShellDrawingImage(drawingId: string) {
    patch({ shellDrawings: form.shellDrawings.map((d) => (d.id === drawingId ? { ...d, imagePath: null } : d)) });
    setImgBust((b) => b + 1);
    toast.success("Drawing image removed");
  }

  // ── Multi-drawing upload (Fix: Tank Drawing – Shell previously allowed
  //    only one drawing at a time). ONE multiple-file control uploads any
  //    number of drawings in a single operation; each becomes its own drawing
  //    entry with an auto-numbered heading (editable) and its own PDF page.
  //    Metadata persists through the normal formState PUT — reopening the
  //    report restores every drawing, caption and path. ──
  const [drawingMultiBusy, setDrawingMultiBusy] = useState(false);
  async function uploadMultipleShellDrawings(fileList: FileList | File[]): Promise<void> {
    if (!report) {
      toast.error("Complete the mandatory Step-1 fields and save the report once before uploading drawings");
      return;
    }
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (!files.length) return;
    setDrawingMultiBusy(true);
    try {
      const added: TankRlaDrawing[] = [];
      let n = form.shellDrawings.length;
      for (const f of files) {
        const path = await uploadImage("drawing", f);
        if (!path) continue;
        n += 1;
        added.push({ ...defaultShellDrawing(n), imagePath: path });
      }
      if (!added.length) return;
      const next = [...form.shellDrawings, ...added];
      patch({ shellDrawings: next });
      await saveAll(false, false, { silent: true }, { ...form, shellDrawings: next });
      toast.success(`${added.length} drawing${added.length === 1 ? "" : "s"} uploaded — add a caption for each below`);
    } finally {
      setDrawingMultiBusy(false);
    }
  }

  // ── Tank Technical Data — set one named field. ──
  const setTech = useCallback(
    <K extends keyof TankRlaTechnicalData>(key: K, value: TankRlaTechnicalData[K]) =>
      setForm((f) => ({ ...f, tech: { ...f.tech, [key]: value } })),
    [],
  );

  // Extra (legacy) label/value rows.
  const techExtraHelpers = {
    add: () => patch({ techExtra: [...form.techExtra, defaultLabelValueRow()] }),
    remove: (id: string) => patch({ techExtra: form.techExtra.filter((r) => r.id !== id) }),
    set: (id: string, field: "label" | "value", v: string) =>
      patch({ techExtra: form.techExtra.map((r) => (r.id === id ? { ...r, [field]: v } : r)) }),
  };

  // ── Conclusions & Recommendations — 4-column rows. ──
  const conclusionHelpers = {
    add: () => patch({ conclusions: [...form.conclusions, defaultConclusionRow()] }),
    remove: (id: string) => patch({ conclusions: form.conclusions.filter((r) => r.id !== id) }),
    set: (id: string, field: keyof TankRlaConclusionRow, v: string) =>
      patch({ conclusions: form.conclusions.map((r) => (r.id === id ? { ...r, [field]: v } : r)) as TankRlaConclusionRow[] }),
  };

  // ── Observation and Summary — multiple entries. ──
  const observationHelpers = {
    add: () => patch({ observations: [...form.observations, defaultObservationEntry()] }),
    remove: (id: string) => patch({ observations: form.observations.filter((o) => o.id !== id) }),
    set: (id: string, text: string) =>
      patch({ observations: form.observations.map((o) => (o.id === id ? { ...o, text } : o)) }),
  };

  const nozzleHelpers = {
    add: () => patch({ nozzleRows: [...form.nozzleRows, defaultNozzleRow()] }),
    remove: (id: string) => patch({ nozzleRows: form.nozzleRows.filter((r) => r.id !== id) }),
    set: (id: string, field: keyof TankRlaNozzleRow, v: string) =>
      patch({ nozzleRows: form.nozzleRows.map((r) => (r.id === id ? { ...r, [field]: v } : r)) }),
  };

  const drawingHelpers = {
    // Add a drawing slot (persisting the freshly-built state in the same
    // tick). Drawings render inside Step 2 — Inspection Findings; the new
    // card appears right below the existing ones (no separate main step).
    add: () => {
      const nextDrawings = [...form.shellDrawings, defaultShellDrawing(form.shellDrawings.length + 1)];
      patch({ shellDrawings: nextDrawings });
      void saveAll(false, false, { silent: true }, { ...form, shellDrawings: nextDrawings });
    },
    remove: (id: string) => {
      const nextDrawings = form.shellDrawings.filter((d) => d.id !== id);
      patch({ shellDrawings: nextDrawings });
      void saveAll(false, false, { silent: true }, { ...form, shellDrawings: nextDrawings });
    },
    set: (id: string, p: Partial<TankRlaDrawing>) =>
      patch({ shellDrawings: form.shellDrawings.map((d) => (d.id === id ? { ...d, ...p } : d)) }),
  };

  // ── API 653 certification — four information boxes (add / edit / delete /
  //     restore default; the default template lives in code, never in data). ──
  const certBoxHelpers = {
    setHeading: (boxId: string, heading: string) =>
      patchCert({ boxes: form.certification.boxes.map((b) => (b.id === boxId ? { ...b, heading } : b)) }),
    addRow: (boxId: string) =>
      patchCert({
        boxes: form.certification.boxes.map((b) => (b.id === boxId
          ? { ...b, rows: [...b.rows, { id: `cb-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`, label: "", value: "" }] }
          : b)),
      }),
    removeRow: (boxId: string, rowId: string) =>
      patchCert({ boxes: form.certification.boxes.map((b) => (b.id === boxId ? { ...b, rows: b.rows.filter((r) => r.id !== rowId) } : b)) }),
    setRow: (boxId: string, rowId: string, field: "label" | "value", v: string) =>
      patchCert({
        boxes: form.certification.boxes.map((b) => (b.id === boxId
          ? { ...b, rows: b.rows.map((r) => (r.id === rowId ? { ...r, [field]: v } : r)) }
          : b)),
      }),
    restoreDefault: () => {
      patchCert({ boxes: defaultTankRlaCertBoxes() });
      setEditingBoxId(null);
      toast.success("Information boxes restored to the default structure");
    },
  };

  const utHelpers = {
    addShell: () => patch({ utShells: [...form.utShells, defaultUtShell(form.utShells.length + 1)] }),
    removeShell: (id: string) => patch({ utShells: form.utShells.filter((s) => s.id !== id) }),
    setShell: (id: string, p: Partial<TankRlaUtShell>) =>
      patch({ utShells: form.utShells.map((s) => (s.id === id ? { ...s, ...p } : s)) }),
    // ── Dynamic scanning locations (Fix 7.2) ── eight columns by default;
    //    Add Location appends Loc-(N+1) — each added column also blanks its
    //    reading cell and summary entries, so NO unrelated value ever shifts.
    //    Per-column delete removes exactly that column everywhere. Both
    //    actions persist with the next autosave tick.
    addLocation: (shellId: string) =>
      patch({ utShells: form.utShells.map((s) => (s.id === shellId ? addUtLocation(s) : s)) }),
    removeLocation: (shellId: string, idx: number) =>
      patch({ utShells: form.utShells.map((s) => (s.id === shellId ? removeUtLocation(s, idx) : s)) }),
    addRow: (shellId: string) =>
      patch({ utShells: form.utShells.map((s) => (s.id === shellId ? { ...s, rows: [...s.rows, defaultUtReadingRow((s.locations ?? []).length)] } : s)) }),
    removeRow: (shellId: string, rowId: string) =>
      patch({ utShells: form.utShells.map((s) => (s.id === shellId ? { ...s, rows: s.rows.filter((r) => r.id !== rowId) } : s)) }),
    setRow: (shellId: string, rowId: string, p: Partial<TankRlaUtReadingRow>) =>
      patch({ utShells: form.utShells.map((s) => (s.id === shellId ? { ...s, rows: s.rows.map((r) => (r.id === rowId ? { ...r, ...p } : r)) } : s)) }),
    setReading: (shellId: string, rowId: string, idx: number, v: string) =>
      patch({
        utShells: form.utShells.map((s) => (s.id === shellId ? {
          ...s,
          rows: s.rows.map((r) => (r.id === rowId ? { ...r, readings: r.readings.map((val, i) => (i === idx ? v : val)) } : r)),
        } : s)),
      }),
    // Per-location summary setters. A non-empty value is treated as manual
    // (never overwritten by auto-calc); clearing the cell reverts to auto.
    setLocationMinT: (shellId: string, idx: number, v: string) =>
      patch({
        utShells: form.utShells.map((s) => (s.id === shellId ? {
          ...s,
          locationMinT: s.locationMinT.map((cur, i) => (i === idx ? v : cur)),
          locationMinTManual: s.locationMinTManual.map((cur, i) => (i === idx ? v.trim() !== "" : cur)),
        } : s)),
      }),
    setLocationWallLoss: (shellId: string, idx: number, v: string) =>
      patch({
        utShells: form.utShells.map((s) => (s.id === shellId ? {
          ...s,
          locationWallLoss: s.locationWallLoss.map((cur, i) => (i === idx ? v : cur)),
          locationWallLossManual: s.locationWallLossManual.map((cur, i) => (i === idx ? v.trim() !== "" : cur)),
        } : s)),
      }),
  };

  // ── reusable sign-off card (Prepared / Reviewed / Approved) ──
  function renderSignOffCard(title: string) {
    const sigKind = (k: (typeof SIGNATORY_KEYS)[number]) =>
      k === "signPrepared" ? "sig-prepared" : k === "signReviewed" ? "sig-reviewed" : "sig-approved";
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {SIGNATORY_KEYS.map((sk) => {
              const sig: TankRlaSignatory = form[sk];
              return (
                <div key={sk} className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold">{SIGNATORY_LABELS[sk]}</Label>
                    <label className="cursor-pointer">
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadSignature(sk, f); e.target.value = ""; }} />
                      <Button size="sm" variant="outline" asChild disabled={uploading === sigKind(sk)}>
                        <span>{uploading === sigKind(sk) ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}{sig.signaturePath ? "Replace" : "Upload"} Signature</span>
                      </Button>
                    </label>
                  </div>
                  {sig.signaturePath && report ? (
                    <div className="h-10 w-32 rounded border bg-zinc-50">
                      <AuthImage src={`/api/tank-rla/${report.id}/upload?kind=${sigKind(sk)}&v=${imgBust}`} alt="Signature" className="h-full w-full object-contain" />
                    </div>
                  ) : null}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Name</Label>
                    <Input value={sig.name} onChange={(e) => patch({ [sk]: { ...sig, name: e.target.value } } as Partial<TankRlaFormState>)} className="text-sm" />
                    <Label className="text-xs">Designation</Label>
                    <Input value={sig.designation} onChange={(e) => patch({ [sk]: { ...sig, designation: e.target.value } } as Partial<TankRlaFormState>)} className="text-sm" />
                    <Label className="text-xs">Date</Label>
                    <Input type="date" value={sig.date} onChange={(e) => patch({ [sk]: { ...sig, date: e.target.value } } as Partial<TankRlaFormState>)} className="text-sm" />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    );
  }

  // ═══ STEP 1 — REPORT DETAILS (exact copy of the Vessel RLA first screen:
  // fixed TQ Cert / TÜV logo banner + the Report Header card with the same
  // fields, grid, input dimensions and From/To Date validation, then the
  // First-Page Title Boxes and the Primary Inspection Photo) ═══
  function renderReportDetails() {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Report Header</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-2">
              <Label>Report Number *</Label>
              <Input
                value={reportNumber}
                onChange={(e) => setReportNumber(e.target.value.toUpperCase())}
                placeholder="e.g. TRLA/001 — type your own report number"
              />
            </div>
            <div className="space-y-2">
              <Label>Provider *</Label>
              <Select value={providerId} onValueChange={setProviderId}>
                <SelectTrigger><SelectValue placeholder="Select provider" /></SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] leading-tight text-zinc-500">
                Managed in the Admin Dashboard → Provider Management (RLA) — new providers appear here automatically.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Client *</Label>
              <Select value={clientId} onValueChange={onClientChange}>
                <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Plant Location *</Label>
              <Select
                value={plantId}
                onValueChange={setPlantId}
                disabled={!clientId}
              >
                <SelectTrigger><SelectValue placeholder="Select plant" /></SelectTrigger>
                <SelectContent>
                  {plantsForClient.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} {p.location ? `· ${p.location}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Unit Name</Label>
              <SuggestInput
                field="unitName"
                value={form.unitName}
                onChange={(v) => patch({ unitName: v })}
                placeholder="e.g. Top Pipe Rack, West Side"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Equipment / Tank Description</Label>
              <SuggestInput
                field="equipmentDescription"
                value={form.equipmentDescription}
                onChange={(v) => patch({ equipmentDescription: v })}
                placeholder="e.g. Storage Tank T-101, shell course welds"
              />
            </div>
            <div className="space-y-2">
              <Label>Equipment Identification No.</Label>
              <SuggestInput
                field="identificationNo"
                value={form.identificationNumber}
                onChange={(v) => patch({ identificationNumber: v })}
                placeholder="Equipment / tank tag number"
              />
            </div>
            <div className="space-y-2">
              <Label>Material of Construction (MOC)</Label>
              <Select
                value={form.materialOfConstruction}
                onValueChange={(v) => patch({ materialOfConstruction: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select MOC" /></SelectTrigger>
                <SelectContent>
                  {TANK_RLA_HEADER_MOC_OPTIONS.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Applicable Standard</Label>
              {/* Same control as the Vessel RLA Report Header: the governing
                  procedure code + the matching ASME Section V article, plus
                  "Custom / Other" whose typed value is stored and printed
                  verbatim. The Standard Edition dropdown beside it stays
                  fully independent. */}
              <DptSelectControl
                value={form.applicableStandard}
                onChange={(v) => patch({ applicableStandard: v })}
                options={TANK_RLA_APPLICABLE_STANDARDS}
                placeholder="Select standard"
                customLabel="Custom / Other"
              />
            </div>
            <div className="space-y-2">
              <Label>Standard Edition</Label>
              <DptSelectControl
                value={form.standardEdition}
                onChange={(v) => patch({ standardEdition: v })}
                options={TANK_RLA_EDITIONS}
                placeholder="Select edition"
              />
            </div>
            <div className="space-y-2">
              <Label>From Date</Label>
              <Input
                type="date"
                value={form.fromDate}
                onChange={(e) => patch({ fromDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>To Date</Label>
              <Input
                type="date"
                value={form.toDate}
                onChange={(e) => {
                  patch({ toDate: e.target.value });
                  if (form.fromDate && e.target.value < form.fromDate) {
                    toast.error("To Date cannot be earlier than From Date");
                  }
                }}
              />
            </div>
          </CardContent>
        </Card>

        {/* ─── First-Page Title Boxes & Reference Diagram — same card as the
            Vessel RLA first screen. Both title boxes keep the exact width of
            the image container on the PDF cover and grow with the text; the
            layout toggle controls the image container shape in the PDF. ─── */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Type className="h-4 w-4" />
              First-Page Title Boxes &amp; Reference Diagram
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Box 1 — Equipment Name</Label>
              <RichTextArea value={form.frontCaption1} rows={2}
                placeholder="Equipment Name — bold, italic, colour, gold highlighting and alignment all supported"
                onChange={(v) => patch({ frontCaption1: v })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Box 2 — Equipment Description / Title</Label>
              <RichTextArea value={form.frontCaption2} rows={2}
                placeholder="Equipment description / title — formatted independently of Box 1"
                onChange={(v) => patch({ frontCaption2: v })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reference diagram image layout</Label>
              <div className="flex items-center gap-2">
                {(["LANDSCAPE", "PORTRAIT"] as const).map((opt) => (
                  <button key={opt} type="button"
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium ${(form.frontImageLayout || "LANDSCAPE") === opt ? "border-amber-600 bg-amber-50 text-amber-800" : "border-zinc-300 bg-white text-zinc-600"}`}
                    onClick={() => patch({ frontImageLayout: opt })}>
                    {opt === "LANDSCAPE" ? "Landscape (wide)" : "Portrait (tall)"}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Both title boxes keep the exact width of the diagram container, stay centred with
                centre-aligned text and grow in height with the entered text. The diagram is fitted
                inside the container for the selected orientation — never stretched or cropped.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ─── Primary Inspection Photo — the reference screen's photo card;
            the uploaded image prints on the first page of the PDF. ─── */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Camera className="h-4 w-4" />
              Primary Inspection Photo
            </CardTitle>
            <div className="flex items-center gap-2">
              <input ref={mainFileRef} type="file" accept="image/*" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMainPhoto(f); e.target.value = ""; }} />
              <Button size="sm" variant="outline" disabled={uploading === "main"} onClick={() => mainFileRef.current?.click()}>
                {uploading === "main" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  : form.mainImagePath ? <RefreshCcw className="mr-2 h-4 w-4" /> : <ImagePlus className="mr-2 h-4 w-4" />}
                {form.mainImagePath ? "Replace Image" : "Upload Image"}
              </Button>
              {form.mainImagePath && (
                <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" disabled={uploading === "main"} onClick={() => void removeMainPhoto()}>
                  <Trash2 className="mr-2 h-4 w-4" /> Remove
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {/* Compact editor preview (Fix: the primary photo previously
                occupied the whole editor at up to 520px). A reasonably sized
                thumbnail identifies the upload; click it for the full-screen
                viewer — the ORIGINAL file is preserved and the final PDF
                still renders the image at the appropriate report size. */}
            {form.mainImagePath && report ? (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  className="group relative flex items-center justify-center overflow-hidden rounded-md border border-zinc-300 bg-zinc-50"
                  style={{ width: "min(320px, 100%)", height: 200 }}
                  onClick={() => { setZoomSrc(`/api/tank-rla/${report.id}/upload?kind=main&v=${imgBust}`); setZoomAlt("Tank primary inspection photograph"); }}
                  title="Click to view full size"
                >
                  <AuthImage src={`/api/tank-rla/${report.id}/upload?kind=main&v=${imgBust}`} alt="Tank primary inspection photo" className="max-h-full max-w-full object-contain" />
                  <span className="absolute inset-0 hidden items-center justify-center bg-black/45 text-xs font-medium text-white group-hover:flex">Click to view full size</span>
                </button>
                <p className="text-[10px] text-muted-foreground">Compact preview — the final PDF renders the photograph at full report size (original file preserved, never stretched or cropped).</p>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-muted-foreground">
                No image uploaded yet. Click <strong>Upload Image</strong> to choose one from your
                desktop — it is shown here immediately and placed on the first page of the PDF.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ═══ STEP 2 — INSPECTION FINDINGS (all Tank inspection sections grouped,
  // exactly like the reference's Step 2 which stacks UT / Weld Scan / MPT /
  // DPT / Hardness in one scrollable page). Drawings keep their per-card
  // "Add Drawing" control — one card per drawing, no separate main step. ═══
  function renderInspectionFindings() {
    return (
      <div className="space-y-4">
        {renderTechAndNozzle()}
        {/* ── Tank Drawing – Shell — ONE multiple-file upload control (the
            former repetitive per-card Add Drawing button was removed). Any
            number of drawings can be selected in one operation; each drawing
            is then managed individually below (heading, caption, replace,
            remove) and prints on its own PDF page. ── */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <PenTool className="h-4 w-4" />
                Tank Drawing – Shell
              </CardTitle>
              <CardDescription>
                Upload one or MANY drawings together — each gets its own heading/caption and prints on its own PDF page. Original quality and aspect ratio are preserved.
              </CardDescription>
            </div>
            <label className="shrink-0 cursor-pointer">
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => { const files = e.target.files; if (files?.length) void uploadMultipleShellDrawings(files); e.target.value = ""; }}
              />
              <Button size="sm" variant="outline" asChild disabled={drawingMultiBusy || !report}>
                <span>
                  {drawingMultiBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
                  Upload Drawings (multiple)
                </span>
              </Button>
            </label>
          </CardHeader>
        </Card>
        {enabledDrawings.map((d, idx) => (
          <div key={d.id}>{renderDrawingCard(idx)}</div>
        ))}
        {renderUtStep()}
      </div>
    );
  }

  // ═══ DRAWING CARD (rendered inside Step 2 — Inspection Findings; the
  // Vessel RLA presentation: central click-to-upload area with drag & drop,
  // "Upload Drawing" button in the top-right of the card, Replace / Remove
  // buttons, caption below, properly sized preview that never stretches) ═══
  function renderDrawingCard(idx: number) {
    const drawing = enabledDrawings[idx];
    if (!drawing) return null;
    const openPicker = () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = (e) => {
        const t = e.target as HTMLInputElement;
        const f = t.files?.[0];
        if (f) void uploadShellDrawing(drawing.id, f);
      };
      input.click();
    };
    return (
      <Card>
        <CardHeader className="!flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Tank Drawing – Shell {idx + 1}</CardTitle>
          <Button size="sm" variant="outline" disabled={uploading === "drawing"} onClick={openPicker}>
            {uploading === "drawing" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
            Upload Drawing
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Drawing heading (shown above the drawing)</Label>
            <Input
              value={drawing.heading}
              placeholder={`Tank Drawing – Shell ${idx + 1} — auto-numbered, editable`}
              onChange={(e) => drawingHelpers.set(drawing.id, { heading: e.target.value })}
              className="text-sm font-medium"
            />
          </div>
          {drawing.imagePath && report ? (
            <div className="space-y-2">
              {/* Compact thumbnail (Fix: the full drawing previously filled
                  the editor at up to 480px). Enough to identify the file;
                  click for the full-size viewer. The ORIGINAL upload is kept
                  untouched and the PDF renders it at full report size. */}
              <div className="flex justify-center">
                <button
                  type="button"
                  className="group relative flex items-center justify-center overflow-hidden rounded-md border border-zinc-300 bg-zinc-50"
                  style={{ width: "min(320px, 100%)", height: 200 }}
                  onClick={() => { setZoomSrc(`/api/tank-rla/${report.id}/upload?kind=drawing&path=${encodeURIComponent(drawing.imagePath ?? "")}&v=${imgBust}`); setZoomAlt(drawing.heading || `Tank Drawing – Shell ${idx + 1}`); }}
                  title="Click to view full size"
                >
                  <AuthImage
                    src={`/api/tank-rla/${report.id}/upload?kind=drawing&path=${encodeURIComponent(drawing.imagePath)}&v=${imgBust}`}
                    alt={drawing.heading}
                    className="max-h-full max-w-full object-contain"
                  />
                  <span className="absolute inset-0 hidden items-center justify-center bg-black/45 text-xs font-medium text-white group-hover:flex">Click to view full size</span>
                </button>
              </div>
              {uploading === "drawing" && (
                <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…
                </p>
              )}
              <div className="flex justify-center gap-2">
                <label className="cursor-pointer">
                  <input type="file" accept="image/*" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadShellDrawing(drawing.id, f); e.target.value = ""; }} />
                  <Button size="sm" variant="outline" asChild disabled={uploading === "drawing"}>
                    <span><RefreshCcw className="mr-2 h-4 w-4" /> Replace</span>
                  </Button>
                </label>
                <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700"
                  disabled={uploading === "drawing"} onClick={() => void clearShellDrawingImage(drawing.id)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Remove
                </Button>
              </div>
            </div>
          ) : (
            <div
              className="border-2 border-dashed border-zinc-300 rounded-md p-6 text-center cursor-pointer hover:border-amber-400 transition-colors"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void uploadShellDrawing(drawing.id, f);
              }}
              onClick={openPicker}
            >
              <PenTool className="mx-auto h-7 w-7 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">
                Drag and drop the drawing here, or click to select it — or use the multi-upload control above
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                One drawing per PDF page · original aspect ratio preserved · up to 10 MB
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">Caption (shown directly below the drawing)</Label>
            <Input
              value={drawing.caption}
              placeholder="e.g. Shell course arrangement with marked measurement locations"
              onChange={(e) => drawingHelpers.set(drawing.id, { caption: e.target.value })}
              className="text-sm"
            />
          </div>
        </CardContent>
      </Card>
    );
  }

  // ═══ TANK TECHNICAL DATA & NOZZLE DATA (clean neutral styling) ═══
  function renderTechAndNozzle() {
    const t = form.tech;
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tank Technical Data</CardTitle>
            <CardDescription>Named tank design-data fields. Numeric fields accept digits + one decimal only; units (KL, mm, m, °C, bar…) are shown separately and never stored inside the value.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Identification */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Identification</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TechCell label="Asset No."><Input value={t.assetNo} onChange={(e) => setTech("assetNo", e.target.value)} placeholder="e.g. TK-101" className="h-8 text-xs" /></TechCell>
                <TechCell label="Asset Description"><Input value={t.assetDescription} onChange={(e) => setTech("assetDescription", e.target.value)} placeholder="e.g. Sulphuric Acid Storage Tank" className="h-8 text-xs" /></TechCell>
                <TechCell label="Fluid Handled"><Input value={t.fluidHandled} onChange={(e) => setTech("fluidHandled", e.target.value)} placeholder="e.g. Sulphuric Acid 98%" className="h-8 text-xs" /></TechCell>
                <TechCell label="Material">
                  <SelectWithCustom value={t.material} customValue={t.materialCustom} options={TANK_RLA_MATERIAL_OPTIONS}
                    onValueChange={(v) => setTech("material", v)} onCustomChange={(v) => setTech("materialCustom", v)} placeholder="Select material" />
                </TechCell>
              </div>
            </div>

            {/* Capacity & Dimensions */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Capacity &amp; Dimensions</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TechCell label="Capacity"><NumField value={t.capacity} onChange={(v) => setTech("capacity", v)} placeholder="e.g. 5000" suffix="KL" /></TechCell>
                <TechCell label="Internal Diameter"><NumField value={t.internalDiameter} onChange={(v) => setTech("internalDiameter", v)} placeholder="e.g. 18.0" suffix="m" /></TechCell>
                <TechCell label="Nominal Tank Diameter"><NumField value={t.nominalTankDiameter} onChange={(v) => setTech("nominalTankDiameter", v)} placeholder="e.g. 18.0" suffix="m" /></TechCell>
                <TechCell label="Tank Height"><NumField value={t.tankHeight} onChange={(v) => setTech("tankHeight", v)} placeholder="e.g. 14.5" suffix="m" /></TechCell>
                <TechCell label="Total Tank Height"><NumField value={t.totalTankHeight} onChange={(v) => setTech("totalTankHeight", v)} placeholder="e.g. 15.2" suffix="m" /></TechCell>
              </div>
            </div>

            {/* Thicknesses */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Thickness</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <TechCell label="Shell Thickness"><NumField value={t.shellThickness} onChange={(v) => setTech("shellThickness", v)} placeholder="e.g. 8.0" suffix="mm" /></TechCell>
                <TechCell label="Roof Thickness"><NumField value={t.roofThickness} onChange={(v) => setTech("roofThickness", v)} placeholder="e.g. 5.0" suffix="mm" /></TechCell>
                <TechCell label="Bottom Plate Thickness"><NumField value={t.bottomPlateThickness} onChange={(v) => setTech("bottomPlateThickness", v)} placeholder="e.g. 6.0" suffix="mm" /></TechCell>
              </div>
            </div>

            {/* Pressures & Temperatures */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Pressures &amp; Temperatures</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TechCell label="Design Pressure">
                  <div className="flex items-stretch gap-1.5">
                    <NumField value={t.designPressure} onChange={(v) => setTech("designPressure", v)} placeholder="e.g. 0.5" className="flex-1" />
                    <Select value={t.designPressureUnit} onValueChange={(v) => setTech("designPressureUnit", v)}>
                      <SelectTrigger className="h-8 w-[88px] text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{TANK_RLA_PRESSURE_UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </TechCell>
                <TechCell label="Operating Pressure">
                  <div className="flex items-stretch gap-1.5">
                    <NumField value={t.operatingPressure} onChange={(v) => setTech("operatingPressure", v)} placeholder="e.g. 0.3" className="flex-1" />
                    <Select value={t.operatingPressureUnit} onValueChange={(v) => setTech("operatingPressureUnit", v)}>
                      <SelectTrigger className="h-8 w-[88px] text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{TANK_RLA_PRESSURE_UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </TechCell>
                <TechCell label="Design Temperature"><NumField value={t.designTemperature} onChange={(v) => setTech("designTemperature", v)} placeholder="e.g. 65" suffix="°C" /></TechCell>
                <TechCell label="Operating Temperature"><NumField value={t.operatingTemperature} onChange={(v) => setTech("operatingTemperature", v)} placeholder="e.g. 45" suffix="°C" /></TechCell>
              </div>
            </div>

            {/* Design parameters */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Design Parameters</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TechCell label="Corrosion Allowance"><NumField value={t.corrosionAllowance} onChange={(v) => setTech("corrosionAllowance", v)} placeholder="e.g. 1.6" suffix="mm" /></TechCell>
                <TechCell label="Joint Efficiency"><NumField value={t.jointEfficiency} onChange={(v) => setTech("jointEfficiency", v)} placeholder="e.g. 0.85" /></TechCell>
                <TechCell label="Specific Gravity"><NumField value={t.specificGravity} onChange={(v) => setTech("specificGravity", v)} placeholder="e.g. 1.84" /></TechCell>
                <TechCell label="Design Specific Gravity"><NumField value={t.designSpecificGravity} onChange={(v) => setTech("designSpecificGravity", v)} placeholder="e.g. 1.20" /></TechCell>
                <TechCell label="Design Liquid Level"><NumField value={t.designLiquidLevel} onChange={(v) => setTech("designLiquidLevel", v)} placeholder="e.g. 14.0" suffix="m" /></TechCell>
                <TechCell label="Maximum Operating Liquid Level"><NumField value={t.maxOperatingLiquidLevel} onChange={(v) => setTech("maxOperatingLiquidLevel", v)} placeholder="e.g. 13.5" suffix="m" /></TechCell>
              </div>
            </div>

            {/* Construction */}
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Construction</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <TechCell label="Asset Position">
                  <SelectWithCustom value={t.assetPosition} customValue={t.assetPositionCustom} options={TANK_RLA_ASSET_POSITION_OPTIONS}
                    onValueChange={(v) => setTech("assetPosition", v)} onCustomChange={(v) => setTech("assetPositionCustom", v)} placeholder="Vertical / Horizontal" />
                </TechCell>
                <TechCell label="Tank Type">
                  <SelectWithCustom value={t.tankType} customValue={t.tankTypeCustom} options={TANK_RLA_TANK_TYPE_OPTIONS}
                    onValueChange={(v) => setTech("tankType", v)} onCustomChange={(v) => setTech("tankTypeCustom", v)} placeholder="Vertical / Horizontal Cylindrical" />
                </TechCell>
                <TechCell label="Roof Type">
                  <SelectWithCustom value={t.roofType} customValue={t.roofTypeCustom} options={TANK_RLA_ROOF_TYPE_OPTIONS}
                    onValueChange={(v) => setTech("roofType", v)} onCustomChange={(v) => setTech("roofTypeCustom", v)} placeholder="Cone / Dome / Floating…" />
                </TechCell>
                <TechCell label="Foundation Type">
                  <SelectWithCustom value={t.foundationType} customValue={t.foundationTypeCustom} options={TANK_RLA_FOUNDATION_TYPE_OPTIONS}
                    onValueChange={(v) => setTech("foundationType", v)} onCustomChange={(v) => setTech("foundationTypeCustom", v)} placeholder="Civil / RCC / Pile" />
                </TechCell>
                <TechCell label="Design Code">
                  <SelectWithCustom value={t.designCode} customValue={t.designCodeCustom} options={TANK_RLA_DESIGN_CODE_OPTIONS}
                    onValueChange={(v) => setTech("designCode", v)} onCustomChange={(v) => setTech("designCodeCustom", v)} placeholder="API 650 / API 653…" />
                </TechCell>
                <TechCell label="Applicable Design Standard &amp; Edition"><Input value={t.applicableDesignStandard} onChange={(e) => setTech("applicableDesignStandard", e.target.value)} placeholder="e.g. API 650, 13th Edition" className="h-8 text-xs" /></TechCell>
              </div>
            </div>

            {/* Extra (legacy / unmapped) rows */}
            {form.techExtra.length > 0 ? (
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500">Additional Data Rows</p>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[520px] border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-100 text-left">
                        <th className="border border-zinc-300 px-3 py-2 w-[42%] text-[11px] font-bold uppercase tracking-wide text-zinc-600">Label</th>
                        <th className="border border-zinc-300 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Value</th>
                        <th className="border border-zinc-300 px-2 py-2 w-12"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.techExtra.map((r, idx) => (
                        <tr key={r.id} className={idx % 2 === 1 ? "bg-zinc-50" : "bg-white"}>
                          <td className="border border-zinc-300 px-2 py-1.5"><Input value={r.label} onChange={(e) => techExtraHelpers.set(r.id, "label", e.target.value)} placeholder="Label" className="h-7 text-xs font-medium" /></td>
                          <td className="border border-zinc-300 px-2 py-1.5"><Input value={r.value} onChange={(e) => techExtraHelpers.set(r.id, "value", e.target.value)} placeholder="Value" className="h-7 text-xs" /></td>
                          <td className="border border-zinc-300 px-2 py-1.5 text-center"><Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => techExtraHelpers.remove(r.id)} title="Remove row"><Minus className="h-3.5 w-3.5" /></Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
            <Button size="sm" variant="outline" onClick={techExtraHelpers.add}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Additional Data Row</Button>
          </CardContent>
        </Card>

        {/* Tank Nozzle Data — 5-column table */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Tank Nozzle Data</CardTitle>
              <CardDescription>One row per nozzle. Size drives the valid Schedule options (verified ASME B36.10M dataset). Thickness is the measured UT value — kept separate from the nominal schedule thickness.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={nozzleHelpers.add}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Nozzle</Button>
          </CardHeader>
          <CardContent>
            {form.nozzleRows.length === 0 ? (
              <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-muted-foreground">No nozzles yet — click <strong>Add Nozzle</strong>.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[860px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-100 text-left">
                      <th className="border border-zinc-300 px-3 py-2 w-32 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Nozzle No.</th>
                      <th className="border border-zinc-300 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Nozzle Description</th>
                      <th className="border border-zinc-300 px-3 py-2 w-32 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Nozzle Size (″)</th>
                      <th className="border border-zinc-300 px-3 py-2 w-32 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Nozzle Schedule</th>
                      <th className="border border-zinc-300 px-3 py-2 w-32 text-[11px] font-bold uppercase tracking-wide text-zinc-600">Nozzle Thickness (mm)</th>
                      <th className="border border-zinc-300 px-2 py-2 w-12"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.nozzleRows.map((r, idx) => {
                      const sizeOpts = tankRlaNozzleSizeOptions();
                      const isCustomSize = r.size === TANK_RLA_CUSTOM;
                      const stdNps = !isCustomSize && r.size ? r.size : "";
                      const schedOpts = stdNps ? tankRlaNozzleSchedulesFor(stdNps) : sizeOpts.flatMap((n) => tankRlaNozzleSchedulesFor(n));
                      const uniqueSchedOpts = Array.from(new Set(schedOpts));
                      const isCustomSched = r.schedule === TANK_RLA_CUSTOM;
                      const schedInvalid = stdNps && r.schedule && !isCustomSched
                        ? !tankRlaNozzleScheduleIsValid(stdNps, r.schedule)
                        : false;
                      const nominal = stdNps && r.schedule && !isCustomSched && !schedInvalid
                        ? tankRlaNozzleNominalThickness(stdNps, r.schedule)
                        : null;
                      const sizeDisplay = isCustomSize
                        ? (r.sizeCustom ? `${r.sizeCustom}″` : "")
                        : (stdNps ? vutmFractionDisplay(stdNps) : "");
                      return (
                        <tr key={r.id} className={idx % 2 === 1 ? "bg-zinc-50" : "bg-white"}>
                          {/* Nozzle No. */}
                          <td className="border border-zinc-300 px-2 py-1.5 align-top">
                            <Select value={r.nozzleNo} onValueChange={(v) => nozzleHelpers.set(r.id, "nozzleNo", v)}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="N1" /></SelectTrigger>
                              <SelectContent>{TANK_RLA_NOZZLE_NUMBERS.map((n) => <SelectItem key={n} value={n}>{n === TANK_RLA_CUSTOM ? "Custom" : n}</SelectItem>)}</SelectContent>
                            </Select>
                            {r.nozzleNo === TANK_RLA_CUSTOM ? (
                              <Input value={r.nozzleNoCustom} onChange={(e) => nozzleHelpers.set(r.id, "nozzleNoCustom", e.target.value)} placeholder="e.g. N6A" className="mt-1 h-7 text-xs" />
                            ) : null}
                          </td>
                          {/* Description */}
                          <td className="border border-zinc-300 px-2 py-1.5 align-top">
                            <Select value={r.description} onValueChange={(v) => nozzleHelpers.set(r.id, "description", v)}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Description" /></SelectTrigger>
                              <SelectContent>{TANK_RLA_NOZZLE_DESCRIPTIONS.map((d) => <SelectItem key={d} value={d}>{d === TANK_RLA_CUSTOM ? "Custom" : d}</SelectItem>)}</SelectContent>
                            </Select>
                            {r.description === TANK_RLA_CUSTOM ? (
                              <Input value={r.descriptionCustom} onChange={(e) => nozzleHelpers.set(r.id, "descriptionCustom", e.target.value)} placeholder="Custom description" className="mt-1 h-7 text-xs" />
                            ) : null}
                          </td>
                          {/* Size */}
                          <td className="border border-zinc-300 px-2 py-1.5 align-top">
                            <Select value={r.size} onValueChange={(v) => nozzleHelpers.set(r.id, "size", v)}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Size" /></SelectTrigger>
                              <SelectContent>
                                {sizeOpts.map((s) => <SelectItem key={s} value={s}>{vutmFractionDisplay(s)}</SelectItem>)}
                                <SelectItem value={TANK_RLA_CUSTOM}>Custom</SelectItem>
                              </SelectContent>
                            </Select>
                            {isCustomSize ? (
                              <div className="mt-1">
                                <NumField value={r.sizeCustom} onChange={(v) => nozzleHelpers.set(r.id, "sizeCustom", v)} placeholder="e.g. 6" suffix="″" />
                              </div>
                            ) : sizeDisplay ? (
                              <p className="mt-1 text-[10px] text-zinc-500">{sizeDisplay}</p>
                            ) : null}
                          </td>
                          {/* Schedule */}
                          <td className="border border-zinc-300 px-2 py-1.5 align-top">
                            <Select value={r.schedule} onValueChange={(v) => nozzleHelpers.set(r.id, "schedule", v)} disabled={!r.size}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Schedule" /></SelectTrigger>
                              <SelectContent>
                                {(stdNps ? tankRlaNozzleSchedulesFor(stdNps) : uniqueSchedOpts).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                <SelectItem value={TANK_RLA_CUSTOM}>Custom</SelectItem>
                              </SelectContent>
                            </Select>
                            {isCustomSched ? (
                              <Input value={r.scheduleCustom} onChange={(e) => nozzleHelpers.set(r.id, "scheduleCustom", e.target.value)} placeholder="Custom schedule / spec" className="mt-1 h-7 text-xs" />
                            ) : null}
                            {schedInvalid ? (
                              <p className="mt-1 text-[10px] font-medium text-red-600">“{r.schedule}” is not available for {sizeDisplay || "this size"} — pick another or use Custom.</p>
                            ) : null}
                            {nominal ? (
                              <p className="mt-1 text-[10px] text-zinc-500">Nominal (chart): {nominal} mm</p>
                            ) : null}
                          </td>
                          {/* Thickness */}
                          <td className="border border-zinc-300 px-2 py-1.5 align-top">
                            <NumField value={r.thickness} onChange={(v) => nozzleHelpers.set(r.id, "thickness", v)} placeholder="measured" suffix="mm" />
                          </td>
                          <td className="border border-zinc-300 px-2 py-1.5 text-center align-top">
                            <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => nozzleHelpers.remove(r.id)} title="Remove nozzle"><Minus className="h-3.5 w-3.5" /></Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ═══ UT THICKNESS MEASUREMENT – SHELL (own main step) ═══
  function renderUtStep() {
    return (
      <Card>
        <CardHeader className="!flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">UT Thickness Measurement – Shell</CardTitle>
            <CardDescription>Unlimited shell sections (Shell-1, Shell-2, …). Each carries Asset No., MOC, nominal thickness and a measurement table with dynamic scanning locations (Loc-1 … Loc-8 by default — add or delete location columns freely) plus automatic Minimum Thickness and % Wall Loss per location.</CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={utHelpers.addShell}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Shell</Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {form.utShells.length === 0 ? (
            <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-muted-foreground">No shell sections yet — click <strong>Add Shell</strong>.</p>
          ) : form.utShells.map((s, si) => (
            <div key={s.id} className="rounded-md border p-3 space-y-3">
              <div className="flex items-center gap-2">
                <Input value={s.label} onChange={(e) => utHelpers.setShell(s.id, { label: e.target.value })} placeholder={`Shell-${si + 1}`} className="h-8 w-36 text-sm font-bold" />
                <span className="text-[10px] text-muted-foreground">Asset No., MOC, Shell &amp; Nominal Thickness are edited inside the table header below — the same layout as the final PDF.</span>
                <Button size="sm" variant="ghost" className="ml-auto text-red-600 hover:bg-red-50" onClick={() => utHelpers.removeShell(s.id)} title="Remove shell"><Trash2 className="h-3.5 w-3.5" /> Remove Shell</Button>
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full border-collapse text-[11px]">
                  <tbody>
                    {/* 1. Asset No. */}
                    <tr>
                      <th className="border border-zinc-300 bg-zinc-100 px-2 py-1 text-left text-[10px] font-bold uppercase tracking-wide text-zinc-600 w-[110px]">Asset No.</th>
                      <td colSpan={9} className="border border-zinc-300 px-1 py-1">
                        <Input value={s.assetNo} onChange={(e) => utHelpers.setShell(s.id, { assetNo: e.target.value })} placeholder="Asset No." className="h-7 text-[11px]" />
                      </td>
                    </tr>
                    {/* 2. MOC (Material of Construction) */}
                    <tr>
                      <th className="border border-zinc-300 bg-zinc-100 px-2 py-1 text-left text-[10px] font-bold uppercase tracking-wide text-zinc-600">MOC</th>
                      <td colSpan={9} className="border border-zinc-300 px-1 py-1">
                        <Input value={s.moc} onChange={(e) => utHelpers.setShell(s.id, { moc: e.target.value })} placeholder="Material of Construction" className="h-7 text-[11px]" />
                      </td>
                    </tr>
                    {/* 3. Shell identification */}
                    <tr>
                      <th className="border border-zinc-300 bg-zinc-100 px-2 py-1 text-left text-[10px] font-bold uppercase tracking-wide text-zinc-600">Shell</th>
                      <td colSpan={9} className="border border-zinc-300 px-1 py-1">
                        <Input value={s.label} onChange={(e) => utHelpers.setShell(s.id, { label: e.target.value })} placeholder={`Shell-${si + 1}`} className="h-7 text-[11px]" />
                      </td>
                    </tr>
                    {/* 4. UT Thickness by Vertical Direction band */}
                    <tr>
                      <td colSpan={(s.locations?.length ?? 0) + 2} className="border border-zinc-300 bg-[#dfe7f1] px-2 py-1.5 text-center text-[11px] font-bold text-zinc-700">UT Thickness by Vertical Direction</td>
                    </tr>
                    {/* 5-6. Grouped header: Scanning Location/Height (rowspan) + UT Thickness Readings (colspan = active locations) */}
                    <tr>
                      <th rowSpan={2} className="border border-zinc-300 bg-zinc-100 px-2 py-1.5 text-center align-middle text-[10px] font-bold uppercase tracking-wide text-zinc-600">Scanning Location / Height</th>
                      <th colSpan={s.locations?.length ?? 0} className="border border-zinc-300 bg-zinc-100 px-1 py-1.5 text-center text-[10px] font-bold uppercase tracking-wide text-zinc-600">UT Thickness Readings (mm)</th>
                      <th rowSpan={2} className="border border-zinc-300 bg-zinc-100 w-10"></th>
                    </tr>
                    <tr>
                      {(s.locations ?? []).map((locLabel, li) => (
                        <th key={li} className="border border-zinc-300 bg-zinc-100 px-0.5 py-1 text-center text-[10px] font-bold uppercase tracking-wide text-zinc-600">
                          <div>{locLabel}</div>
                          {(s.locations ?? []).length > 1 ? (
                            <button
                              type="button"
                              className="mx-auto mt-0.5 flex h-4 w-4 items-center justify-center rounded-sm text-red-500 hover:bg-red-50 hover:text-red-700"
                              title={`Delete ${locLabel} — readings in the remaining locations keep their positions`}
                              onClick={() => utHelpers.removeLocation(s.id, li)}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                          ) : null}
                        </th>
                      ))}
                    </tr>
                    {/* 7. Nominal Thickness (single shell value, used by the wall-loss calculation) */}
                    <tr>
                      <th className="border border-zinc-300 bg-[#f5f7fa] px-2 py-1 text-left text-[10px] font-bold text-zinc-700">Nominal Thickness (mm)</th>
                      <td colSpan={(s.locations?.length ?? 0) + 2} className="border border-zinc-300 bg-[#f5f7fa] px-1 py-1">
                        <NumField value={s.nominalThickness} onChange={(v) => utHelpers.setShell(s.id, { nominalThickness: v })} placeholder="e.g. 8.0" suffix="mm" className="w-44" />
                      </td>
                    </tr>
                    {/* 8. Minimum Thickness (per location — auto-calculated as the
                        smallest valid reading in the column; blank readings are
                        ignored, never treated as zero). The auto value shows as
                        GHOST text next to an empty input — the operator's typing
                        is never overwritten (type to override, clear to revert). */}
                    <tr>
                      <th className="border border-zinc-300 bg-[#f5f7fa] px-2 py-1 text-left text-[10px] font-bold text-zinc-700">Minimum Thickness (mm)</th>
                      {(s.locations ?? []).map((_, li) => (
                        <td key={li} className="border border-zinc-300 bg-[#f5f7fa] px-0.5 py-1">
                          <NumField
                            value={s.locationMinT?.[li] ?? ""}
                            onChange={(v) => utHelpers.setLocationMinT(s.id, li, v)}
                            autoValue={computeLocationMinT(s, li)}
                            muted={isLocationMinAuto(s, li)}
                            placeholder="—"
                          />
                        </td>
                      ))}
                      <td className="border border-zinc-300 bg-[#f5f7fa] w-10"></td>
                    </tr>
                    {/* 9. % of Wall Loss (per location —
                        (Nominal − Minimum) ÷ Nominal × 100; blank when nominal
                        is missing/zero or the column has no readings) */}
                    <tr>
                      <th className="border border-zinc-300 bg-[#f5f7fa] px-2 py-1 text-left text-[10px] font-bold text-zinc-700">% of Wall Loss</th>
                      {(s.locations ?? []).map((_, li) => (
                        <td key={li} className="border border-zinc-300 bg-[#f5f7fa] px-0.5 py-1">
                          <NumField
                            value={s.locationWallLoss?.[li] ?? ""}
                            onChange={(v) => utHelpers.setLocationWallLoss(s.id, li, v)}
                            autoValue={computeLocationWallLoss(s, li)}
                            muted={isLocationWallLossAuto(s, li)}
                            placeholder="—"
                          />
                        </td>
                      ))}
                      <td className="border border-zinc-300 bg-[#f5f7fa] w-10"></td>
                    </tr>
                    {/* Data rows — scanning height + one reading per active location + remove */}
                    {s.rows.map((r, ri) => (
                      <tr key={r.id} className={ri % 2 === 1 ? "bg-zinc-50" : "bg-white"}>
                        <td className="border border-zinc-300 px-0.5 py-1">
                          <NumField value={r.rowLabel} onChange={(v) => utHelpers.setRow(s.id, r.id, { rowLabel: v })} placeholder={`Height ${ri + 1}`} />
                        </td>
                        {(s.locations ?? []).map((_, ci) => (
                          <td key={ci} className="border border-zinc-300 px-0.5 py-1">
                            <NumField value={r.readings[ci] ?? ""} onChange={(v) => utHelpers.setReading(s.id, r.id, ci, v)} placeholder="—" />
                          </td>
                        ))}
                        <td className="border border-zinc-300 px-1 py-1 text-center align-middle w-10">
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => utHelpers.removeRow(s.id, r.id)} title="Remove row"><Minus className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" onClick={() => utHelpers.addLocation(s.id)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Location</Button>
                <Button size="sm" variant="outline" onClick={() => utHelpers.addRow(s.id)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Row</Button>
                <span className="text-[10px] text-muted-foreground">Add Location appends Loc-{(s.locations ?? []).length + 1} (repeat for Loc-9, Loc-10, …); the ✕ in a location header deletes that column. Grey values are auto-calculated (Min = smallest reading in the column; Wall Loss = (Nominal − Min) ÷ Nominal × 100) and never overwrite typing — override by typing, clear to revert. Blank readings are ignored, never treated as zero.</span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  // ═══ API 653 – STABILITY FOR CONTINUED SERVICE CERTIFICATION ═══
  function renderCertification() {
    const c = form.certification;
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{TANK_RLA_CERT_TITLE}</CardTitle>
            <CardDescription>The three side headings below are fixed — only their values are editable. All certification content is typable and saved automatically; the completed section is included in the final PDF and report preview.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Certification Details — fixed side headings, editable values */}
            <div className="overflow-hidden rounded-md border">
              <table className="w-full border-collapse text-sm">
                <tbody>
                  <tr>
                    <th className="w-[240px] border border-zinc-300 bg-zinc-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-zinc-600">Certificate Number</th>
                    <td className="border border-zinc-300 px-2 py-1.5">
                      <Input value={c.certificateNumber} onChange={(e) => patchCert({ certificateNumber: e.target.value })} placeholder="e.g. TQ/ARUN/2026-0147" className="h-8 text-sm" />
                    </td>
                  </tr>
                  <tr>
                    <th className="w-[240px] border border-zinc-300 bg-zinc-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-zinc-600">Certificate Revision</th>
                    <td className="border border-zinc-300 px-2 py-1.5">
                      <Input value={c.certificateRevision} onChange={(e) => patchCert({ certificateRevision: e.target.value })} placeholder="e.g. Rev. 0" className="h-8 text-sm" />
                    </td>
                  </tr>
                  <tr>
                    <th className="w-[240px] border border-zinc-300 bg-zinc-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-zinc-600">Owner</th>
                    <td className="border border-zinc-300 px-2 py-1.5">
                      <Input value={c.owner} onChange={(e) => patchCert({ owner: e.target.value })} placeholder="Owner / client company name" className="h-8 text-sm" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Additional certification content — all typable */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-zinc-700">Additional Certification Content</Label>
              <AutoTextarea value={c.details} onChange={(v) => patchCert({ details: v })}
                placeholder="Any further certification statement, references or notes (multiline)…"
                className="text-sm" minHeight={72} />
            </div>

            {/* Attachment — upload / Replace / Remove */}
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">Attached Document / Image (optional)</Label>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer">
                    <input type="file" accept="image/*" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadCertAttachment(f); e.target.value = ""; }} />
                    <Button size="sm" variant="outline" asChild disabled={uploading === "certificate"}>
                      <span>{uploading === "certificate" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : c.attachmentPath ? <RefreshCcw className="mr-1.5 h-3.5 w-3.5" /> : <ImagePlus className="mr-1.5 h-3.5 w-3.5" />}
                        {c.attachmentPath ? "Replace" : "Upload"}</span>
                    </Button>
                  </label>
                  {c.attachmentPath ? (
                    <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" disabled={uploading === "certificate"} onClick={() => void removeCertAttachment()}>
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                    </Button>
                  ) : null}
                </div>
              </div>
              {c.attachmentPath && report ? (
                <div className="flex items-center justify-center rounded-md border border-zinc-300 bg-zinc-50 p-2" style={{ minHeight: 160 }}>
                  <AuthImage src={`/api/tank-rla/${report.id}/upload?kind=certificate&v=${imgBust}`} alt="Certification attachment" className="max-h-[300px] max-w-full object-contain" />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Optional supporting document or image — replacing an existing upload deletes the previous file automatically.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Status — editable, typable */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Status</CardTitle>
            <CardDescription>Editable status statement — e.g. FIT FOR CONTINUED SERVICE, FIT FOR CONTINUED SERVICE WITH RECOMMENDATIONS, or NOT FIT FOR CONTINUED SERVICE. Printed in the report exactly as typed.</CardDescription>
          </CardHeader>
          <CardContent>
            <Input value={c.status} onChange={(e) => patchCert({ status: e.target.value })}
              placeholder="e.g. FIT FOR CONTINUED SERVICE" className="text-sm font-semibold" />
          </CardContent>
        </Card>

        {/* Four information boxes — add / edit / delete / restore default */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Information Boxes</CardTitle>
              <CardDescription>Four structured boxes with default headings (fixed unless you explicitly edit them). Add, edit and delete rows freely — Restore Default Structure always brings back the original template.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={certBoxHelpers.restoreDefault}>
              <RefreshCcw className="mr-1.5 h-3.5 w-3.5" /> Restore Default Structure
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {c.boxes.map((box: TankRlaCertBox) => (
                <div key={box.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    {editingBoxId === box.id ? (
                      <Input
                        value={box.heading}
                        autoFocus
                        onChange={(e) => certBoxHelpers.setHeading(box.id, e.target.value)}
                        onBlur={() => setEditingBoxId(null)}
                        onKeyDown={(e) => { if (e.key === "Enter") setEditingBoxId(null); }}
                        className="h-7 text-sm font-bold"
                      />
                    ) : (
                      <>
                        <p className="text-sm font-bold text-zinc-800">{box.heading}</p>
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-zinc-500" title="Edit heading"
                          onClick={() => setEditingBoxId(box.id)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                  {box.rows.length === 0 ? (
                    <p className="text-[11px] italic text-muted-foreground">No rows — use “Add Row”.</p>
                  ) : box.rows.map((row) => (
                    <div key={row.id} className="flex items-center gap-1.5">
                      <Input value={row.label} onChange={(e) => certBoxHelpers.setRow(box.id, row.id, "label", e.target.value)}
                        placeholder="Row label" className="h-7 w-[42%] text-xs font-medium" />
                      <Input value={row.value} onChange={(e) => certBoxHelpers.setRow(box.id, row.id, "value", e.target.value)}
                        placeholder="Value" className="h-7 flex-1 text-xs" />
                      <Button size="sm" variant="ghost" className="h-6 w-6 shrink-0 p-0 text-red-600 hover:bg-red-50"
                        onClick={() => certBoxHelpers.removeRow(box.id, row.id)} title="Delete row">
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" onClick={() => certBoxHelpers.addRow(box.id)}>
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Row
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Certification signature — below the certification and status content */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Certification Signature</CardTitle>
            <CardDescription>Name, designation, signature image and date — printed below the certification and status content in the final PDF.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-md border p-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">Signature Image</Label>
                  <div className="flex items-center gap-1.5">
                    <label className="cursor-pointer">
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadCertSignature(f); e.target.value = ""; }} />
                      <Button size="sm" variant="outline" asChild disabled={uploading === "sig-cert"}>
                        <span>{uploading === "sig-cert" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}{c.signature.signaturePath ? "Replace" : "Upload"} Signature</span>
                      </Button>
                    </label>
                    {c.signature.signaturePath ? (
                      <Button size="sm" variant="ghost" className="h-7 text-red-600 hover:bg-red-50" onClick={() => void removeCertSignature()} title="Remove signature">Remove</Button>
                    ) : null}
                  </div>
                </div>
                {c.signature.signaturePath && report ? (
                  <div className="h-12 w-40 rounded border bg-zinc-50">
                    <AuthImage src={`/api/tank-rla/${report.id}/upload?kind=sig-cert&v=${imgBust}`} alt="Certification signature" className="h-full w-full object-contain" />
                  </div>
                ) : null}
                <p className="text-[11px] text-muted-foreground">If no image is uploaded the PDF prints a signing line instead.</p>
              </div>
              <div className="space-y-2 rounded-md border p-3">
                <div className="space-y-1">
                  <Label className="text-xs">Name</Label>
                  <Input value={c.signature.name} onChange={(e) => patchCert({ signature: { ...c.signature, name: e.target.value } })} className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Designation</Label>
                  <Input value={c.signature.designation} onChange={(e) => patchCert({ signature: { ...c.signature, designation: e.target.value } })} className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Date</Label>
                  <Input type="date" value={c.signature.date} onChange={(e) => patchCert({ signature: { ...c.signature, date: e.target.value } })} className="text-sm" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ═══ OBSERVATIONS & CONCLUSIONS ═══
  function renderObservationConclusions() {
    return (
      <div className="space-y-4">
        {/* Observation and Summary — multiple entries */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Observation and Summary</CardTitle>
              <CardDescription>Multiple observation / summary entries. Add, edit and delete each entry; multiline text auto-grows. Kept separate from Conclusions &amp; Recommendations.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={observationHelpers.add}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Observation</Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {form.observations.length === 0 ? (
              <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-muted-foreground">No observations yet — click <strong>Add Observation</strong>.</p>
            ) : form.observations.map((o, idx) => (
              <div key={o.id} className="rounded-md border p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-zinc-700">Observation {idx + 1}</Label>
                  <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => observationHelpers.remove(o.id)} title="Remove observation"><Minus className="h-3.5 w-3.5" /></Button>
                </div>
                <AutoTextarea value={o.text} onChange={(v) => observationHelpers.set(o.id, v)} placeholder="Observation / summary of the tank inspection…" className="text-sm" minHeight={64} />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Conclusions & Recommendations — 4-column table */}
        <Card>
          <CardHeader className="!flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Conclusions &amp; Recommendations</CardTitle>
              <CardDescription>One row per conclusion. Sl. No. is automatic; Observation and Recommendation support multiline text and grow with content. Table headers repeat across PDF pages.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={conclusionHelpers.add}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add Row</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {form.conclusions.length === 0 ? (
              <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-muted-foreground">No conclusions yet — click <strong>Add Row</strong>.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[720px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-100 text-left">
                      <th className="border border-zinc-300 px-2 py-2 w-12 text-center text-[11px] font-bold uppercase tracking-wide text-zinc-600">Sl. No.</th>
                      <th className="border border-zinc-300 px-2 py-2 w-[24%] text-[11px] font-bold uppercase tracking-wide text-zinc-600">Component / Area</th>
                      <th className="border border-zinc-300 px-2 py-2 w-[36%] text-[11px] font-bold uppercase tracking-wide text-zinc-600">Inspection Observation</th>
                      <th className="border border-zinc-300 px-2 py-2 w-[36%] text-[11px] font-bold uppercase tracking-wide text-zinc-600">Recommendation</th>
                      <th className="border border-zinc-300 px-1 py-2 w-12"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.conclusions.map((r, idx) => (
                      <tr key={r.id} className={idx % 2 === 1 ? "bg-zinc-50" : "bg-white"}>
                        <td className="border border-zinc-300 px-2 py-1.5 text-center align-top text-xs font-semibold text-zinc-700">{idx + 1}</td>
                        <td className="border border-zinc-300 px-2 py-1.5 align-top">
                          <Input value={r.componentArea} onChange={(e) => conclusionHelpers.set(r.id, "componentArea", e.target.value)} placeholder="e.g. Shell – Shell-2" className="h-8 text-xs font-medium" />
                        </td>
                        <td className="border border-zinc-300 px-2 py-1.5 align-top">
                          <AutoTextarea value={r.observation} onChange={(v) => conclusionHelpers.set(r.id, "observation", v)} placeholder="Inspection observation…" className="text-xs" minHeight={44} />
                        </td>
                        <td className="border border-zinc-300 px-2 py-1.5 align-top">
                          <AutoTextarea value={r.recommendation} onChange={(v) => conclusionHelpers.set(r.id, "recommendation", v)} placeholder="Recommendation…" className="text-xs" minHeight={44} />
                        </td>
                        <td className="border border-zinc-300 px-1 py-1.5 text-center align-top">
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => conclusionHelpers.remove(r.id)} title="Remove row"><Minus className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ═══ STEP 3 — REMNANT LIFE CALCULATION (Tank-specific: the API 653
  // certification with the Corrosion Rate / Remaining Life / Minimum Shell
  // Thickness / Next Inspection Due result boxes — the tank RLA results) ═══
  function renderRemnantLifeCalculation() {
    return renderCertification();
  }

  // ═══ STEP 4 — FINDINGS & PHOTOS (Observation and Summary entries +
  // Conclusions & Recommendations table + Inspection Photographs + Sign-Off
  // Details, mirroring the reference's final step) ═══
  function renderFindingsAndPhotos() {
    return (
      <div className="space-y-4">
        {renderObservationConclusions()}
        {renderPhotos()}
        {renderSignOffCard("Sign-Off Details")}
      </div>
    );
  }

  // ── Inspection Photographs — every photograph carries its own individual
  //    caption (entered below its thumbnail); nothing is auto-assigned and
  //    no caption is copied between photographs. Each photograph prints with
  //    its own caption in the final PDF. ──
  function renderPhotos() {
    const active = form.photos.filter((p) => p.enabled && p.path);
    return (
      <Card>
        <CardHeader className="!flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2"><Camera className="h-4 w-4" />Inspection Photographs</CardTitle>
            <CardDescription>Upload inspection photographs and enter each caption individually below its thumbnail — captions print beneath each photograph in the PDF.</CardDescription>
          </div>
          <label className="cursor-pointer">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden"
              onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) void uploadInspectionPhotos(fs); e.target.value = ""; }} />
            <Button size="sm" variant="outline" asChild disabled={uploading === "photo"}>
              <span>{uploading === "photo" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="mr-1.5 h-3.5 w-3.5" />}Add Photographs</span>
            </Button>
          </label>
        </CardHeader>
        <CardContent>
          {active.length === 0 ? (
            <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-muted-foreground">No photographs yet — click <strong>Add Photographs</strong>.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {active.map((p, i) => (
                <div key={p.id} className="rounded-md border p-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-zinc-700">Figure {i + 1}</Label>
                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-600 hover:bg-red-50" onClick={() => removeInspectionPhoto(p.id)} title="Remove photograph"><Minus className="h-3.5 w-3.5" /></Button>
                  </div>
                  {report ? (
                    <div className="flex items-center justify-center rounded border bg-zinc-50 p-1.5" style={{ minHeight: 150 }}>
                      <AuthImage src={`/api/tank-rla/${report.id}/upload?kind=photo&path=${encodeURIComponent(p.path)}&v=${imgBust}`} alt={`Inspection photograph ${i + 1}`} className="max-h-[260px] max-w-full object-contain" />
                    </div>
                  ) : null}
                  <Input
                    value={p.caption}
                    onChange={(e) => patch({ photos: form.photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)) })}
                    placeholder="Caption for this photograph"
                    className="text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => (report ? openTankRlaReport(report.id) : goToMyDashboard())}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back
        </Button>
        <h1 className="text-lg font-bold">Tank RLA — Remaining Life Assessment</h1>
        <div className="flex items-center gap-2">
          <AutosaveStatus status={autosave.status} lastSavedAt={autosave.lastSavedAt} onRetry={autosave.retry} />
          <Button variant="outline" size="sm" onClick={() => setView("pipeline-reports")}>Report History</Button>
        </div>
      </div>
      {error ? <div className="text-sm text-red-600">{error}</div> : null}

      {/* ─── Provider / Client banner — the selected Provider prints on the
          LEFT and the selected Client on the RIGHT of the report header (the
          former fixed TQ Cert / TÜV INDIA arrangement was removed: the user
          only selects provider and client — logos and names appear in their
          positions automatically from the configured records). The same two
          140×70 boxes on EVERY step, exactly like the Vessel RLA editor. ─── */}
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-center border border-zinc-300 overflow-hidden bg-white" style={{ width: "140px", height: "70px" }}>
            {providerId && selectedProvider?.logoPath ? (
              <AuthImage
                src={`/api/providers/${providerId}/logo?v=${providerLogosBust}`}
                alt={selectedProvider.name}
                className="max-w-[92%] max-h-[88%] w-auto h-auto object-contain"
              />
            ) : (
              <span className="px-2 text-center text-[10px] leading-tight text-zinc-400">{selectedProvider?.name ?? "Provider\nLogo"}</span>
            )}
          </div>
          <span className="max-w-[220px] truncate text-sm font-semibold text-zinc-800">{selectedProvider?.name ?? "Provider not selected"}</span>
        </div>
        <span className="text-[10px] uppercase tracking-wide text-zinc-400">Provider (left) · Client (right)</span>
        <div className="flex items-center gap-2">
          <span className="max-w-[220px] truncate text-sm font-semibold text-zinc-800">{selectedClient?.name ?? "Client not selected"}</span>
          <div className="flex items-center justify-center border border-zinc-300 overflow-hidden bg-white" style={{ width: "140px", height: "70px" }}>
            {clientId && selectedClient?.logoPath ? (
              <AuthImage
                src={`/api/clients/${clientId}/logo/raw?v=${imgBust}`}
                alt={selectedClient.name}
                className="max-w-[92%] max-h-[88%] w-auto h-auto object-contain"
              />
            ) : (
              <span className="px-2 text-center text-[10px] leading-tight text-zinc-400">{selectedClient?.name ?? "Client\nLogo"}</span>
            )}
          </div>
        </div>
      </div>

      {/* ─── Step indicator — the SAME four-step progress bar as Vessel RLA. ─── */}
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-3 flex-wrap">
        <ClickableSteps
          steps={steps}
          step={currentStep}
          onSelect={(n) => {
            if (n === currentStep) return;
            if (n > 1 && !ensureStep1Complete()) return;
            void saveAll(false, false, { silent: true }).then((ok) => { if (ok !== null) setStep(n); });
          }}
        />
        <span className="ml-auto text-xs text-muted-foreground">
          Step {currentStep} of {lastStep} — {steps[currentStep - 1]?.label}
        </span>
      </div>

      {report ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border bg-white px-3 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-zinc-800">{report.reportNumber}</span>
          <span>· {report.status}</span>
          <span>· Rev {report.revisionNumber}</span>
          {report.client ? <span>· {report.client.name}</span> : null}
        </div>
      ) : null}

      {/* ═══ STEP 1 — Report Details (Vessel RLA first screen, exact copy) ═══ */}
      {currentStep === 1 && renderReportDetails()}
      {/* ═══ STEP 2 — Inspection Findings (Technical & Nozzle Data, Drawings, UT) ═══ */}
      {currentStep === 2 && renderInspectionFindings()}
      {/* ═══ STEP 3 — Remnant Life Calculation (API 653 certification + result boxes) ═══ */}
      {currentStep === 3 && renderRemnantLifeCalculation()}
      {/* ═══ STEP 4 — Findings & Photos (Observations, Conclusions, Photographs, Sign-Off) ═══ */}
      {currentStep === 4 && renderFindingsAndPhotos()}

      {/* ─── Full-screen image viewer — click any compact photo/drawing
          thumbnail to inspect the ORIGINAL upload (never stretched). ─── */}
      {zoomSrc ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setZoomSrc(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoomSrc} alt={zoomAlt} className="max-w-[92%] max-h-[88%] w-auto h-auto object-contain" />
        </div>
      ) : null}

      {/* ─── Step navigation — the SAME Save Draft / Proceed to Next /
          Previous / Review Report behaviour as the Vessel RLA editor. ─── */}
      <div className="sticky bottom-0 z-40 border-t bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          {currentStep > 1 && (
            <Button variant="ghost" onClick={() => { void saveAll(false, false, { silent: true }); setStep(Math.max(1, currentStep - 1)); }} disabled={saving}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Previous
            </Button>
          )}
          <Button variant="ghost" onClick={() => void saveAll()} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save Draft
          </Button>
          {currentStep < lastStep ? (
            <Button onClick={() => { if (!ensureStep1Complete()) return; void saveAll(true); }} disabled={saving}>
              Proceed to Next <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => { if (!ensureStep1Complete()) return; void saveAll(false, true); }} disabled={saving}>
              Review Report <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          )}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </div>
    </div>
  );
}
