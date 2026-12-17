// ─── Tank RLA — form-state model (REBUILT to the client's detailed spec) ───
//
// THIRTEENTH main report module: "Tank – Remaining Life Assessment (Tank RLA)".
// Completely separate from Vessel RLA, Pipeline RLA and the other Tank
// inspection reports — own storage (TankRlaAssessment), own form, own PDF.
//
// This model follows the Vessel RLA conventions:
//   • Cover = Vessel RLA first-page design (fixed TQ Cert + TÜV INDIA logos,
//     centered company name + report title, two caption lines, main asset
//     photograph, footer). No asset-details table on the cover — asset
//     details live in the Tank Technical Data body section, exactly as
//     Vessel RLA keeps them in Equipment Technical Data.
//   • Wizard with the SAME main-step structure as Vessel RLA (2 fixed pages
//     + one page per enabled drawing + 5 fixed pages = 7 + N steps): Cover →
//     Table of Contents → Tank Drawing – Shell (per drawing) → Technical &
//     Nozzle Data → UT Thickness Measurement → API 653 Certification →
//     Observations & Conclusions → Sign-Off.
//   • Body sections in standard RLA document order: Technical Data → Nozzle
//     Data → Shell Drawings → UT Thickness Measurement (Shell) → Observation
//     & Summary → Conclusions & Recommendations → API 653 Stability
//     Certification → Sign-off.
//
// Section shapes (per the client's explicit spec — NOT generic label/value):
//   • Conclusions & Recommendations — 4-column table: Sl. No. (auto),
//     Component / Area, Inspection Observation (multiline), Recommendation
//     (multiline). Unlimited rows, add / edit / delete.
//   • Observation and Summary — multiple editable entries (add / edit /
//     delete, multiline), kept as a SEPARATE section from Conclusions.
//   • Tank Technical Data — a fixed set of NAMED, typed fields with
//     per-field validation (numeric-only where required) and units shown
//     SEPARATELY (never stored inside the numeric value).
//   • Tank Nozzle Data — 5-column table: Nozzle No. (N1–N4 / Custom),
//     Description (dropdown / Custom), Size (NPS dropdown rendered with ″
//     or Custom numeric), Schedule (size-dependent, from the verified
//     ASME B36.10M reference dataset, or Custom), Thickness (measured UT,
//     mm — kept SEPARATE from the nominal schedule thickness).
//
// The formState column is a JSON string (no Prisma migration). The normalizer
// maps legacy saved fields (label/value techRows + conclusionRows, single
// observationText, old 4-field nozzles) into the new shape so existing
// reports reopen cleanly — no DB record or uploaded file is ever deleted.

import { REVIEWED_BY_NAME, REVIEWED_BY_DESIGNATION } from "./reviewed-by";
import {
  vutmHNpsOptions,
  vutmHSchedulesFor,
  vutmHWtFor,
  vutmHSize,
  vutmScheduleKey,
} from "./vessel-ut-reference";

export const TANK_RLA_REPORT_TYPE = "TANK_RLA" as const;
export type TankRlaReportType = typeof TANK_RLA_REPORT_TYPE;

export const TANK_RLA_REPORT_TITLE = "Tank – Remaining Life Assessment Report";

// ── Upload kinds ──
// "sig-cert" is the API 653 certification-signature image; "certificate" is
// the optional certification attachment (both handled by the upload route).
export const TANK_RLA_UPLOAD_KINDS = [
  "main",
  "sig-prepared",
  "sig-reviewed",
  "sig-approved",
  "sig-cert",
  "drawing",
  "photo",
  "certificate",
] as const;
export type TankRlaUploadKind = (typeof TANK_RLA_UPLOAD_KINDS)[number];

// Sentinel stored in a dropdown field when the user picks "Custom".
export const TANK_RLA_CUSTOM = "__custom__" as const;

// ── Row primitives ──

function rid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export interface TankRlaSignatory {
  name: string;
  designation: string;
  date: string;
  signaturePath: string | null;
}

/** Generic label/value row — retained for legacy "extra" technical-data rows
    that do not map to a named Tank Technical Data field. */
export interface TankRlaLabelValueRow {
  id: string;
  label: string;
  value: string;
}

export interface TankRlaDrawing {
  id: string;
  heading: string;
  caption: string;
  imagePath: string | null;
  enabled: boolean;
}

export interface TankRlaPhoto {
  id: string;
  path: string;
  caption: string;
  enabled: boolean;
}

// ── API 653 – Stability for Continued Service Certification ──
// Fixed side headings (Certificate Number / Certificate Revision / Owner) are
// constant — only their values are editable. The four information boxes keep
// their default headings unless the user explicitly edits them; rows are
// label/value pairs with add / edit / delete, and the original default
// structure can always be restored (the template lives in code, never in the
// saved data, so deleting entries can never destroy it).
export const TANK_RLA_CERT_TITLE = "API 653 – Stability for Continued Service Certification";

export interface TankRlaCertBoxRow {
  id: string;
  label: string;
  value: string;
}

export interface TankRlaCertBox {
  id: string;
  heading: string;
  rows: TankRlaCertBoxRow[];
}

export interface TankRlaCertification {
  certificateNumber: string;
  certificateRevision: string;
  owner: string;
  /** Additional certification content — free multiline text (all typable). */
  details: string;
  /** Optional uploaded attachment (image) shown with a Replace button. */
  attachmentPath: string | null;
  /** Editable status line (e.g. FIT FOR CONTINUED SERVICE). */
  status: string;
  /** The four information boxes (default headings, editable rows). */
  boxes: TankRlaCertBox[];
  /** Certification signature block (Name / Designation / Signature / Date). */
  signature: TankRlaSignatory;
}

/** The original four-box template — lives in code so "Restore Default" can
    always bring it back, no matter what was deleted or edited. */
function defaultCertBoxRows(label: string): TankRlaCertBoxRow[] {
  return [{ id: rid("cb"), label, value: "" }];
}

export function defaultTankRlaCertBoxes(): TankRlaCertBox[] {
  return [
    { id: "cert-box-1", heading: "Corrosion Rate", rows: defaultCertBoxRows("Rate (mm/year)") },
    { id: "cert-box-2", heading: "Remaining Life", rows: defaultCertBoxRows("Computed Life (years)") },
    { id: "cert-box-3", heading: "Minimum Shell Thickness", rows: defaultCertBoxRows("Measured Minimum (mm)") },
    { id: "cert-box-4", heading: "Next Inspection Due", rows: defaultCertBoxRows("Due Date") },
  ];
}

export function defaultTankRlaCertification(): TankRlaCertification {
  return {
    certificateNumber: "",
    certificateRevision: "",
    owner: "",
    details: "",
    attachmentPath: null,
    status: "",
    boxes: defaultTankRlaCertBoxes(),
    signature: emptySignatory(),
  };
}

// ── Conclusions & Recommendations — 4-column row ──
// Sl. No. is computed at render time (1, 2, 3 …) — never stored, so reordering
// or deleting a row never leaves a gap in the numbering.
export interface TankRlaConclusionRow {
  id: string;
  /** Component / Area — single line. */
  componentArea: string;
  /** Inspection Observation — multiline. */
  observation: string;
  /** Recommendation — multiline. */
  recommendation: string;
}

// ── Observation and Summary — multiple entries ──
export interface TankRlaObservationEntry {
  id: string;
  /** Multiline observation / summary text. */
  text: string;
}

// ── Tank Technical Data — named, typed fields ──
// Every numeric field stores the RAW numeric string only (digits + one
// decimal point). Units are chosen/displayed separately and are NOT part of
// the stored numeric value. Dropdown fields that allow Custom store either the
// chosen option or TANK_RLA_CUSTOM (with the free text in the matching
// *Custom field).
export interface TankRlaTechnicalData {
  assetNo: string;
  assetDescription: string;
  /** Capacity — numeric, KL shown separately. */
  capacity: string;
  fluidHandled: string;
  /** Material — dropdown option or TANK_RLA_CUSTOM. */
  material: string;
  materialCustom: string;
  /** Corrosion Allowance — numeric, mm. */
  corrosionAllowance: string;
  /** Joint Efficiency — numeric (e.g. 0.85, 1.00). */
  jointEfficiency: string;
  /** Design Pressure — numeric, unit chosen separately. */
  designPressure: string;
  designPressureUnit: string;
  /** Operating Pressure — numeric, unit chosen separately. */
  operatingPressure: string;
  operatingPressureUnit: string;
  /** Design Temperature — numeric, °C (fixed unit). */
  designTemperature: string;
  /** Operating Temperature — numeric, °C (fixed unit). */
  operatingTemperature: string;
  /** Shell Thickness — numeric, mm. */
  shellThickness: string;
  /** Roof Thickness — numeric, mm. */
  roofThickness: string;
  /** Bottom Plate Thickness — numeric, mm. */
  bottomPlateThickness: string;
  /** Internal Diameter — numeric, m (actual inside diameter). */
  internalDiameter: string;
  /** Nominal Tank Diameter — numeric, m (nominal design diameter; distinct
      from the measured Internal Diameter when the two differ). */
  nominalTankDiameter: string;
  /** Tank Height — numeric, m. */
  tankHeight: string;
  /** Asset Position — Vertical / Horizontal / Custom. */
  assetPosition: string;
  assetPositionCustom: string;
  /** Design Code — dropdown option or TANK_RLA_CUSTOM. */
  designCode: string;
  designCodeCustom: string;
  /** Specific Gravity — numeric. */
  specificGravity: string;

  // ── Additional essential tank design-data fields (no duplicates) ──
  /** Tank Type (geometry) — Vertical / Horizontal Cylindrical / Custom. */
  tankType: string;
  tankTypeCustom: string;
  /** Roof Type — Cone / Dome / Umbrella / Floating / Open Top / Custom. */
  roofType: string;
  roofTypeCustom: string;
  /** Foundation Type — Civil / RCC Ring Wall / RCC Pad / Pile / Custom. */
  foundationType: string;
  foundationTypeCustom: string;
  /** Design Liquid Level — numeric, m. */
  designLiquidLevel: string;
  /** Maximum Operating Liquid Level — numeric, m. */
  maxOperatingLiquidLevel: string;
  /** Total Tank Height — numeric, m (distinct from Tank Height when the
      client distinguishes design vs total; otherwise left blank). */
  totalTankHeight: string;
  /** Applicable Design Standard and Edition — free text (e.g. API 650, 13th Ed.). */
  applicableDesignStandard: string;
  /** Design Specific Gravity — numeric (the SG the tank was designed for). */
  designSpecificGravity: string;
}

// ── Tank Nozzle Data — 5-column row ──
export interface TankRlaNozzleRow {
  id: string;
  /** Nozzle No. — N1 / N2 / N3 / N4 / TANK_RLA_CUSTOM. */
  nozzleNo: string;
  /** Free identifier when nozzleNo === TANK_RLA_CUSTOM (N5, N6, N6A, N6B, N7, N14 …). */
  nozzleNoCustom: string;
  /** Description — dropdown option or TANK_RLA_CUSTOM. */
  description: string;
  descriptionCustom: string;
  /** Size — standard NPS label (from the verified dataset) or TANK_RLA_CUSTOM. */
  size: string;
  /** Numeric size string when size === TANK_RLA_CUSTOM (displays ″ automatically). */
  sizeCustom: string;
  /** Schedule — short label (STD / 40 / 80 …) valid for the selected size,
      or TANK_RLA_CUSTOM. Size-dependent via the verified ASME B36.10M data. */
  schedule: string;
  /** Free schedule/spec when schedule === TANK_RLA_CUSTOM. */
  scheduleCustom: string;
  /** Measured UT thickness — numeric, mm. KEPT SEPARATE from the nominal
      schedule thickness; never auto-populated when a schedule is chosen. */
  thickness: string;
}

// ── Option catalogues ──

export const TANK_RLA_NOZZLE_NUMBERS: readonly string[] = ["N1", "N2", "N3", "N4", TANK_RLA_CUSTOM];

export const TANK_RLA_NOZZLE_DESCRIPTIONS: readonly string[] = [
  "Inlet",
  "Outlet",
  "Drain",
  "Vent",
  "Overflow",
  "Manhole",
  "Recirculation",
  "Spare",
  "Level Transmitter",
  "Pump Connection",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_MATERIAL_OPTIONS: readonly string[] = [
  "Carbon Steel (IS 2062)",
  "Carbon Steel (SA 516 Gr 70)",
  "Carbon Steel (SA 285 Gr C)",
  "Stainless Steel (SS 304)",
  "Stainless Steel (SS 304L)",
  "Stainless Steel (SS 316)",
  "Stainless Steel (SS 316L)",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_ASSET_POSITION_OPTIONS: readonly string[] = [
  "Vertical",
  "Horizontal",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_DESIGN_CODE_OPTIONS: readonly string[] = [
  "API 650",
  "API 653",
  "API 620",
  "IS 803",
  "BS 2654",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_TANK_TYPE_OPTIONS: readonly string[] = [
  "Vertical Cylindrical",
  "Horizontal Cylindrical",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_ROOF_TYPE_OPTIONS: readonly string[] = [
  "Fixed Cone Roof",
  "Fixed Dome Roof",
  "Umbrella Roof",
  "External Floating Roof",
  "Internal Floating Roof",
  "Open Top",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_FOUNDATION_TYPE_OPTIONS: readonly string[] = [
  "Civil (Earth)",
  "RCC Ring Wall",
  "RCC Pad",
  "Pile",
  TANK_RLA_CUSTOM,
];

export const TANK_RLA_PRESSURE_UNITS: readonly string[] = ["bar", "kg/cm²", "MPa"];

// ── Nozzle size / schedule helpers (delegated to the verified dataset) ──
// Tanks use carbon-steel piping → the horizontal (ASME B36.10M) chart. Only
// chart-valued NPS+schedule combinations are offered, so no thickness is ever
// invented and no invalid combination is selectable.

/** Standard NPS labels offered in the Size dropdown (from the verified chart). */
export function tankRlaNozzleSizeOptions(): string[] {
  return vutmHNpsOptions();
}

/** Schedules AVAILABLE for a standard NPS (only chart-valued combos). */
export function tankRlaNozzleSchedulesFor(nps: string): string[] {
  return vutmHSchedulesFor(nps);
}

/** Nominal schedule wall thickness (mm) for a standard NPS + schedule, or null.
    Used as a READ-ONLY hint — never written into the measured thickness. */
export function tankRlaNozzleNominalThickness(nps: string, schedule: string): string | null {
  return vutmHWtFor(nps, schedule);
}

/** True when the stored schedule is valid for the stored standard NPS. */
export function tankRlaNozzleScheduleIsValid(nps: string, schedule: string): boolean {
  if (!nps || nps === TANK_RLA_CUSTOM || !schedule || schedule === TANK_RLA_CUSTOM) return true;
  const size = vutmHSize(nps);
  if (!size) return false;
  return size.schedules[vutmScheduleKey(schedule)] !== undefined;
}

// ── UT Thickness Measurement – Shell ──
// One shell section (Shell-1, Shell-2, …) carries an independent measurement
// table: DYNAMIC scanning-location columns (Loc-1 … Loc-N — eight by default,
// extendable with Add Location / trimmable per column) plus a Minimum
// Thickness and % Wall Loss summary per location. Rows are addable/removable.
export const TANK_RLA_UT_LOCATIONS = 8;

export interface TankRlaUtReadingRow {
  id: string;
  rowLabel: string;
  /** One reading per active scanning location (sized to the shell's locations). */
  readings: string[];
  /** Minimum thickness summary (editable — never auto-invented). */
  minT: string;
  /** % wall loss summary (editable — never auto-invented). */
  wallLossPct: string;
}

export interface TankRlaUtShell {
  id: string;
  /** "Shell-1", "Shell-2", … */
  label: string;
  assetNo: string;
  /** Material of Construction. */
  moc: string;
  nominalThickness: string;
  /** Active scanning-location column labels, e.g. ["Loc-1", …, "Loc-8"] or
   *  ["Loc-1", …, "Loc-12"] after Add Location. Every row's readings array
   *  and every per-location summary array is sized to THIS length. */
  locations: string[];
  rows: TankRlaUtReadingRow[];
  /** Per-location Minimum Thickness summary (mm), editable.
   *  Empty ⇒ auto-calculated from the column's readings at render time. */
  locationMinT: string[];
  /** Per-location % Wall Loss summary, editable.
   *  Empty ⇒ auto-calculated from nominal + the column's minimum reading. */
  locationWallLoss: string[];
  /** Per-location flags: true when the operator typed the value manually
   *  (never overwritten by auto-calc without explicit reset). */
  locationMinTManual: boolean[];
  locationWallLossManual: boolean[];
}

/** Default scanning-location labels for a new shell: Loc-1 … Loc-8. */
export function defaultUtLocations(): string[] {
  return Array.from({ length: TANK_RLA_UT_LOCATIONS }, (_, i) => `Loc-${i + 1}`);
}

/** Build a length-`count` array filled with a default (dynamic locations). */
export function utLocationArrayOf<T>(count: number, fill: T): T[] {
  return Array.from({ length: Math.max(0, count) }, () => fill);
}

/** Highest Loc-N index already used by a shell's location labels. */
function maxLocationNo(locations: string[]): number {
  let max = 0;
  for (const l of locations) {
    const m = /^Loc-(\d+)$/i.exec(String(l ?? "").trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/** Next free location label for a shell — always Loc-(highest+1), even after
 *  deletions (Loc-9 never collides with a removed Loc-9 slot). */
export function nextLocationLabel(shell: Pick<TankRlaUtShell, "locations">): string {
  return `Loc-${maxLocationNo(shell.locations ?? []) + 1}`;
}

/** Add one scanning-location column to a shell: header, every row's readings
 *  (blank — never pre-filled) and the per-location summary arrays grow in
 *  step, so existing readings keep their columns. */
export function addUtLocation(shell: TankRlaUtShell): TankRlaUtShell {
  const locations = [...(shell.locations ?? []), nextLocationLabel(shell)];
  const n = locations.length;
  return {
    ...shell,
    locations,
    rows: shell.rows.map((r) => ({ ...r, readings: [...(r.readings ?? []).slice(0, n - 1), ""] })),
    locationMinT: [...(shell.locationMinT ?? []).slice(0, n - 1), ""],
    locationWallLoss: [...(shell.locationWallLoss ?? []).slice(0, n - 1), ""],
    locationMinTManual: [...(shell.locationMinTManual ?? []).slice(0, n - 1), false],
    locationWallLossManual: [...(shell.locationWallLossManual ?? []).slice(0, n - 1), false],
  };
}

/** Delete one scanning-location column: header, every row's reading at that
 *  index and the per-location summaries are removed together — readings in
 *  the remaining columns keep their positions (no shifting of unrelated
 *  values: splice drops exactly the chosen column). */
export function removeUtLocation(shell: TankRlaUtShell, locIdx: number): TankRlaUtShell {
  const locations = (shell.locations ?? []).filter((_, i) => i !== locIdx);
  if (!locations.length) return shell; // never leave a shell without columns
  return {
    ...shell,
    locations,
    rows: shell.rows.map((r) => ({
      ...r,
      readings: (r.readings ?? []).filter((_, i) => i !== locIdx),
    })),
    locationMinT: (shell.locationMinT ?? []).filter((_, i) => i !== locIdx),
    locationWallLoss: (shell.locationWallLoss ?? []).filter((_, i) => i !== locIdx),
    locationMinTManual: (shell.locationMinTManual ?? []).filter((_, i) => i !== locIdx),
    locationWallLossManual: (shell.locationWallLossManual ?? []).filter((_, i) => i !== locIdx),
  };
}

/** Auto-computed Minimum Thickness for one location column: the smallest
 *  numeric reading in that column. BLANK readings are skipped — never treated
 *  as zero (Number("") === 0 must not leak into the minimum) — and
 *  non-numeric text is ignored too. Returns "" when the column has no
 *  readings at all (never a misleading 0). */
export function computeLocationMinT(shell: TankRlaUtShell, locIdx: number): string {
  let min = Number.NaN;
  for (const row of shell.rows) {
    const raw = String(row.readings[locIdx] ?? "").trim();
    if (raw === "") continue; // blank = no reading, NOT zero
    const v = Number(raw);
    if (Number.isFinite(v)) min = Number.isNaN(min) ? v : Math.min(min, v);
  }
  return Number.isNaN(min) ? "" : roundTo(min, 2);
}

/** Auto-computed % Wall Loss for one location column:
 *  (nominal − minReading) / nominal × 100. Returns "" when nominal is not a
 *  positive number OR the column has no readings (its minimum is blank —
 *  a missing minimum must never be treated as 0 and produce a misleading
 *  100% loss). */
export function computeLocationWallLoss(shell: TankRlaUtShell, locIdx: number): string {
  const nominal = Number(String(shell.nominalThickness ?? "").trim());
  if (!(nominal > 0)) return "";
  const minStr = computeLocationMinT(shell, locIdx);
  if (minStr === "") return ""; // no readings in this column — leave blank
  const min = Number(minStr);
  if (!Number.isFinite(min)) return "";
  const loss = ((nominal - min) / nominal) * 100;
  return roundTo(Math.max(0, loss), 2);
}

/** Resolve the value to display for a location's Min t: the manually-entered
 *  value when present, otherwise the auto-computed one. */
export function resolveLocationMinT(shell: TankRlaUtShell, locIdx: number): string {
  const manual = String(shell.locationMinT?.[locIdx] ?? "").trim();
  return manual !== "" ? manual : computeLocationMinT(shell, locIdx);
}

/** Resolve the value to display for a location's % Wall Loss. */
export function resolveLocationWallLoss(shell: TankRlaUtShell, locIdx: number): string {
  const manual = String(shell.locationWallLoss?.[locIdx] ?? "").trim();
  return manual !== "" ? manual : computeLocationWallLoss(shell, locIdx);
}

/** Whether a location's Min t is auto-calculated (not manually entered). */
export function isLocationMinAuto(shell: TankRlaUtShell, locIdx: number): boolean {
  return String(shell.locationMinT?.[locIdx] ?? "").trim() === "";
}
export function isLocationWallLossAuto(shell: TankRlaUtShell, locIdx: number): boolean {
  return String(shell.locationWallLoss?.[locIdx] ?? "").trim() === "";
}

/** Round a number to `dp` decimals and return a trimmed string (no trailing
 *  zeros, no exponential). */
export function roundTo(n: number, dp: number): string {
  const f = Math.pow(10, dp);
  const r = Math.round(n * f) / f;
  return String(r);
}

// ── Form state ──

export interface TankRlaFormState {
  // ── Cover (Vessel RLA first-page design) ──
  reportDate: string;
  /** Caption line 1 — Equipment Name (printed above the main image). */
  frontCaption1: string;
  /** Caption line 2 — equipment description / title. */
  frontCaption2: string;
  mainImagePath: string | null;

  // ── Report Details (Step 1 — the same fields as the Vessel RLA Report
  //    Header in the shared pipeline editor: Unit Name, Equipment
  //    Description, Identification No., MOC, Applicable Standard, Standard
  //    Edition, From/To Date). Report Number / Client / Plant live in the
  //    tankRlaAssessment columns (reportNumber / clientId / plantId), not
  //    here. ──
  unitName: string;
  equipmentDescription: string;
  identificationNumber: string;
  materialOfConstruction: string;
  applicableStandard: string;
  standardEdition: string;
  fromDate: string;
  toDate: string;
  /** Reference-diagram container shape on the PDF cover (the same toggle
      the Vessel RLA first screen offers). LANDSCAPE = full-width band,
      PORTRAIT = narrower, taller centred container; the image itself is
      always fitted inside — never stretched or cropped. */
  frontImageLayout: "LANDSCAPE" | "PORTRAIT";

  // ── Sign-off — Prepared / Reviewed / Approved (sig upload + date) ──
  signPrepared: TankRlaSignatory;
  signReviewed: TankRlaSignatory;
  signApproved: TankRlaSignatory;

  // ── Tank Technical Data (named, typed fields) ──
  tech: TankRlaTechnicalData;
  /** Legacy / extra label-value rows that did not map to a named field. */
  techExtra: TankRlaLabelValueRow[];

  // ── Tank Nozzle Data ──
  nozzleRows: TankRlaNozzleRow[];

  // ── Tank Drawing – Shell (unlimited; one drawing per PDF page) ──
  shellDrawings: TankRlaDrawing[];

  // ── UT Thickness Measurement – Shell (unlimited shell sections) ──
  utShells: TankRlaUtShell[];

  // ── Observation and Summary (multiple entries) ──
  observations: TankRlaObservationEntry[];

  // ── Conclusions & Recommendations (4-column rows) ──
  conclusions: TankRlaConclusionRow[];

  // ── API 653 – Stability for Continued Service Certification ──
  certification: TankRlaCertification;

  // ── Photographs (carried through from legacy data; not a primary section) ──
  photos: TankRlaPhoto[];
}

// ── Default helpers (new reports start EMPTY — no sample values) ──

function emptySignatory(): TankRlaSignatory {
  return { name: "", designation: "", date: "", signaturePath: null };
}

export function defaultLabelValueRow(): TankRlaLabelValueRow {
  return { id: rid("lv"), label: "", value: "" };
}

export function defaultConclusionRow(): TankRlaConclusionRow {
  return { id: rid("cn"), componentArea: "", observation: "", recommendation: "" };
}

export function defaultObservationEntry(): TankRlaObservationEntry {
  return { id: rid("ob"), text: "" };
}

export function defaultTankRlaTechnicalData(): TankRlaTechnicalData {
  return {
    assetNo: "",
    assetDescription: "",
    capacity: "",
    fluidHandled: "",
    material: "",
    materialCustom: "",
    corrosionAllowance: "",
    jointEfficiency: "",
    designPressure: "",
    designPressureUnit: "bar",
    operatingPressure: "",
    operatingPressureUnit: "bar",
    designTemperature: "",
    operatingTemperature: "",
    shellThickness: "",
    roofThickness: "",
    bottomPlateThickness: "",
    internalDiameter: "",
    nominalTankDiameter: "",
    tankHeight: "",
    assetPosition: "",
    assetPositionCustom: "",
    designCode: "",
    designCodeCustom: "",
    specificGravity: "",
    tankType: "",
    tankTypeCustom: "",
    roofType: "",
    roofTypeCustom: "",
    foundationType: "",
    foundationTypeCustom: "",
    designLiquidLevel: "",
    maxOperatingLiquidLevel: "",
    totalTankHeight: "",
    applicableDesignStandard: "",
    designSpecificGravity: "",
  };
}

export function defaultNozzleRow(): TankRlaNozzleRow {
  return {
    id: rid("nz"),
    nozzleNo: "",
    nozzleNoCustom: "",
    description: "",
    descriptionCustom: "",
    size: "",
    sizeCustom: "",
    schedule: "",
    scheduleCustom: "",
    thickness: "",
  };
}

export function defaultShellDrawing(n: number): TankRlaDrawing {
  return {
    id: rid("sd"),
    heading: `Tank Drawing – Shell ${n}`,
    caption: "",
    imagePath: null,
    enabled: true,
  };
}

export function defaultUtReadingRow(locationCount: number = TANK_RLA_UT_LOCATIONS): TankRlaUtReadingRow {
  return {
    id: rid("ur"),
    rowLabel: "",
    readings: utLocationArrayOf(locationCount, ""),
    minT: "",
    wallLossPct: "",
  };
}

export function defaultUtShell(n: number): TankRlaUtShell {
  const locations = defaultUtLocations();
  return {
    id: rid("us"),
    label: `Shell-${n}`,
    assetNo: "",
    moc: "",
    nominalThickness: "",
    locations,
    rows: [defaultUtReadingRow(locations.length)],
    locationMinT: utLocationArrayOf(locations.length, ""),
    locationWallLoss: utLocationArrayOf(locations.length, ""),
    locationMinTManual: utLocationArrayOf(locations.length, false),
    locationWallLossManual: utLocationArrayOf(locations.length, false),
  };
}

export function defaultTankRlaFormState(): TankRlaFormState {
  return {
    reportDate: new Date().toISOString().slice(0, 10),
    frontCaption1: "",
    frontCaption2: "",
    mainImagePath: null,
    // Report Details (Step 1) — all blank on a new report.
    unitName: "",
    equipmentDescription: "",
    identificationNumber: "",
    materialOfConstruction: "",
    applicableStandard: "",
    standardEdition: "",
    fromDate: "",
    toDate: "",
    frontImageLayout: "LANDSCAPE",
    signPrepared: emptySignatory(),
    signReviewed: {
      name: REVIEWED_BY_NAME,
      designation: REVIEWED_BY_DESIGNATION,
      date: "",
      signaturePath: null,
    },
    signApproved: emptySignatory(),
    tech: defaultTankRlaTechnicalData(),
    techExtra: [],
    nozzleRows: [],
    // A new report starts with one drawing slot (same as Vessel RLA) so the
    // wizard shows the identical main-step structure from the first save.
    shellDrawings: [defaultShellDrawing(1)],
    utShells: [],
    observations: [],
    conclusions: [],
    certification: defaultTankRlaCertification(),
    photos: [],
  };
}

// ── Wizard steps — EXACTLY the four-step workflow of Vessel RLA (the shared
// pipeline editor in RLE mode): Report Details → Inspection Findings →
// Remnant Life Calculation → Findings & Photos. The former eight main steps
// (Cover Page / Table of Contents / per-drawing steps / Technical & Nozzle /
// UT / API 653 Certification / Observations & Conclusions / Sign-Off) are
// GROUPED under these four steps — no Tank section or its data was removed.
// The Table of Contents stays a PDF-only feature (generated from the section
// plan), exactly like the reference implementation.
export const TANK_RLA_WIZARD_STEPS: Array<{ num: number; label: string }> = [
  { num: 1, label: "Report Details" },
  { num: 2, label: "Inspection Findings" },
  { num: 3, label: "Remnant Life Calculation" },
  { num: 4, label: "Findings & Photos" },
];

// ── Report Details option sets — the SAME dropdown values the shared
// pipeline editor uses for its Vessel RLA Report Header (MOC list copied
// verbatim from pipeline-report-form-view.tsx MOC_OPTIONS; EDITIONS and the
// Applicable Standard pair come from the same file — the tank pair is the
// TANK-UT row of its APPLICABLE_STANDARDS map). "Custom / Other" appends a
// free-text input whose typed value is stored and printed verbatim. ──
export const TANK_RLA_HEADER_MOC_OPTIONS = [
  "Carbon Steel",
  "Carbon Steel (LTCS)",
  "Stainless Steel SS304",
  "Stainless Steel SS304L",
  "Stainless Steel SS316",
  "Stainless Steel SS316L",
  "Duplex SS",
  "Alloy Steel",
  "Galvanised Steel",
  "Other",
];

export const TANK_RLA_EDITIONS = ["2018", "2021", "2024"];

export const TANK_RLA_APPLICABLE_STANDARDS = [
  "API 650, 8.3.1 and 8.3.2 & Annex U",
  "ASME Sec-V, Art. 4",
];

// ── Section plan — drives the auto TOC + body render order (Vessel RLA flow) ──

export interface TankRlaSectionPlanEntry {
  num: string;
  title: string;
  level: 0 | 1 | 2;
  key: string;
}

/** True when the Tank Technical Data has at least one filled named field. */
export function tankRlaTechHasData(t: TankRlaTechnicalData): boolean {
  return Object.values(t).some((v) => String(v ?? "").trim() !== "");
}

/** True when any part of the API 653 certification has been filled in —
    the PDF section (and its TOC entry) appears only when it has content. */
export function tankRlaCertHasContent(c: TankRlaCertification): boolean {
  if (String(c.certificateNumber ?? "").trim()) return true;
  if (String(c.certificateRevision ?? "").trim()) return true;
  if (String(c.owner ?? "").trim()) return true;
  if (String(c.details ?? "").trim()) return true;
  if (String(c.status ?? "").trim()) return true;
  if (c.attachmentPath) return true;
  if (String(c.signature?.name ?? "").trim() || String(c.signature?.designation ?? "").trim()) return true;
  return (c.boxes ?? []).some((b) => b.rows.some((r) => String(r.value ?? "").trim() !== ""));
}

export function buildTankRlaSectionPlan(state: TankRlaFormState): TankRlaSectionPlanEntry[] {
  const plan: TankRlaSectionPlanEntry[] = [];
  let n = 1;
  const push = (key: string, title: string, level: 0 | 1 | 2 = 0): void => {
    plan.push({ num: String(n++), title, level, key });
  };
  if (tankRlaTechHasData(state.tech) || state.techExtra.some((r) => r.label.trim() || r.value.trim()))
    push("tech", "Tank Technical Data");
  if (state.nozzleRows.length) push("nozzle", "Tank Nozzle Data");
  if (state.shellDrawings.some((d) => d.enabled && d.imagePath)) push("drawing", "Tank Drawing – Shell");
  if (state.utShells.length) push("ut", "UT Thickness Measurement – Shell");
  if (state.observations.some((o) => o.text.trim())) push("obs", "Observation and Summary");
  if (state.conclusions.length) push("conc", "Conclusions and Recommendations");
  if (state.photos.some((p) => p.enabled && p.path)) push("photos", "Inspection Photographs");
  if (tankRlaCertHasContent(state.certification)) {
    const parent = String(n++);
    plan.push({ num: parent, title: TANK_RLA_CERT_TITLE, level: 0, key: "cert" });
    plan.push({ num: `${parent}.1`, title: "Certification Details", level: 1, key: "certDetails" });
    plan.push({ num: `${parent}.2`, title: "Status & Information Boxes", level: 1, key: "certStatus" });
  }
  return plan;
}

// ── Normalizer — maps legacy saved data into the new shape ──

/** Accept only stored Tank-RLA image paths (absolute or workspace-relative). */
function safeImagePath(v: unknown): string | null {
  const s = String(v ?? "");
  if (s.length < 512 && (s.includes("/storage/tank-rla/") || s.startsWith("storage/tank-rla/"))) return s;
  return null;
}

function normSign(v: unknown): TankRlaSignatory {
  const o = (v ?? {}) as Record<string, unknown>;
  return {
    name: String(o.name ?? "").slice(0, 120),
    designation: String(o.designation ?? "").slice(0, 120),
    date: String(o.date ?? "").slice(0, 40),
    signaturePath: safeImagePath(o.signaturePath),
  };
}

function normLabelValueRows(v: unknown): TankRlaLabelValueRow[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 60).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? "") || rid("lv"),
      label: String(o.label ?? "").slice(0, 160),
      value: String(o.value ?? "").slice(0, 400),
    };
  });
}

function normConclusionRows(v: unknown): TankRlaConclusionRow[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 80).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    // Legacy conclusionRows were { label, value } — map label→componentArea,
    // value→recommendation so no entered text is lost.
    return {
      id: String(o.id ?? "") || rid("cn"),
      componentArea: String(o.componentArea ?? o.label ?? o.heading ?? "").slice(0, 200),
      observation: String(o.observation ?? "").slice(0, 4000),
      recommendation: String(o.recommendation ?? o.value ?? "").slice(0, 4000),
    };
  });
}

function normObservations(v: unknown): TankRlaObservationEntry[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 80).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? "") || rid("ob"),
      text: String(o.text ?? "").slice(0, 8000),
    };
  });
}

// Map a legacy label/value technical-data row onto a named field of the new
// TankRlaTechnicalData. Returns the field key assigned, or null when the label
// does not match any named field (the row is then kept in techExtra).
function mapLegacyTechLabel(label: string): keyof TankRlaTechnicalData | null {
  const l = label.trim().toLowerCase();
  if (!l) return null;
  const has = (needle: string): boolean => l.includes(needle);
  if (has("asset description") || l === "description") return "assetDescription";
  if (has("asset no") || l === "asset" || has("tag")) return "assetNo";
  if (has("capacity")) return "capacity";
  if (has("fluid")) return "fluidHandled";
  if (has("material") || has("moc")) return "material";
  if (has("corrosion allowance") || l === "ca") return "corrosionAllowance";
  if (has("joint efficiency") || l === "efficiency") return "jointEfficiency";
  if (has("design pressure")) return "designPressure";
  if (has("operating pressure") || has("working pressure")) return "operatingPressure";
  if (has("design temp")) return "designTemperature";
  if (has("operating temp") || has("working temp")) return "operatingTemperature";
  if (has("shell thickness") || l === "shell t") return "shellThickness";
  if (has("roof thickness") || l === "roof t") return "roofThickness";
  if (has("bottom")) return "bottomPlateThickness";
  if (has("nominal tank diameter") || has("nominal diameter")) return "nominalTankDiameter";
  if (has("internal diameter") || has("inside diameter") || l === "diameter") return "internalDiameter";
  if (has("tank height") || (has("height") && !has("liquid"))) return "tankHeight";
  if (has("total tank height") || has("total height")) return "totalTankHeight";
  if (has("asset position") || l === "position") return "assetPosition";
  if (has("design code") || l === "code") return "designCode";
  if (has("design specific gravity")) return "designSpecificGravity";
  if (has("specific gravity") || has("gravity")) return "specificGravity";
  if (has("tank type")) return "tankType";
  if (has("roof type")) return "roofType";
  if (has("foundation")) return "foundationType";
  if (has("design liquid level")) return "designLiquidLevel";
  if (has("maximum operating liquid") || has("max operating liquid") || has("max liquid level"))
    return "maxOperatingLiquidLevel";
  if (has("applicable design standard") || has("design standard") || has("standard")) return "applicableDesignStandard";
  return null;
}

function normTechnicalData(input: unknown, legacyTechRows: TankRlaLabelValueRow[]): {
  tech: TankRlaTechnicalData;
  extra: TankRlaLabelValueRow[];
} {
  const base = defaultTankRlaTechnicalData();
  const o = (input ?? {}) as Record<string, unknown>;

  // Copy every named field that the saved JSON already carries (new-shape reports).
  for (const key of Object.keys(base) as Array<keyof TankRlaTechnicalData>) {
    const raw = o[key];
    if (raw !== undefined && raw !== null) {
      const s = String(raw).slice(0, 200);
      // Keep option-list fields within their catalogue when possible; otherwise
      // preserve the stored value verbatim (a future catalogue change must not
      // silently wipe saved data).
      (base as Record<keyof TankRlaTechnicalData, string>)[key] = s;
    }
  }

  // Pressure-unit fields default sensibly when blank.
  if (!base.designPressureUnit) base.designPressureUnit = "bar";
  if (!base.operatingPressureUnit) base.operatingPressureUnit = "bar";

  // Migrate legacy label/value rows: assign matching labels to named fields
  // (only when the named field is still blank — never overwrite), and keep
  // unmatched rows in techExtra so nothing is lost.
  const extra: TankRlaLabelValueRow[] = [];
  for (const row of legacyTechRows) {
    if (!row.label.trim() && !row.value.trim()) continue;
    const key = mapLegacyTechLabel(row.label);
    if (key && !(base as Record<keyof TankRlaTechnicalData, string>)[key]) {
      // For dropdown fields that received a free-text value, store as Custom.
      const isCustomField = key.endsWith("Custom");
      if (isCustomField) {
        (base as Record<keyof TankRlaTechnicalData, string>)[key] = row.value.slice(0, 200);
      } else if (
        key === "material" || key === "assetPosition" || key === "designCode" ||
        key === "tankType" || key === "roofType" || key === "foundationType"
      ) {
        // Dropdown field with a non-catalogue value → Custom + carry the text.
        (base as Record<keyof TankRlaTechnicalData, string>)[key] = TANK_RLA_CUSTOM;
        (base as Record<keyof TankRlaTechnicalData, string>)[`${key}Custom` as keyof TankRlaTechnicalData] = row.value.slice(0, 200);
      } else {
        (base as Record<keyof TankRlaTechnicalData, string>)[key] = row.value.slice(0, 200);
      }
    } else {
      extra.push({ id: row.id || rid("lv"), label: row.label.slice(0, 160), value: row.value.slice(0, 400) });
    }
  }
  return { tech: base, extra };
}

// Normalize a legacy nozzle SIZE so it matches the standard NPS dropdown.
// Legacy reports stored sizes with a trailing inch mark ("6\"", "1 1/4\"") —
// strip it so the value matches the chart's bare NPS label ("6", "1 1/4").
function normNozzleSize(s: string): string {
  const raw = String(s ?? "").trim();
  if (!raw) return "";
  if (raw === TANK_RLA_CUSTOM) return raw;
  return raw.replace(/["\u2033\u02dd\uff02\s]+$/u, "");
}

// Normalize a legacy nozzle SCHEDULE to the short label the dropdown uses.
// Legacy reports stored "Sch 40" / "SCH 40" / "Sch STD" — collapse to "40" /
// "STD" so the value matches the size-dependent schedule options. "XXS" and
// already-short labels pass through unchanged.
function normNozzleSchedule(s: string): string {
  const raw = String(s ?? "").trim();
  if (!raw || raw === TANK_RLA_CUSTOM) return raw;
  const m = raw.match(/^sch\.?\s*(.+)$/i);
  if (m) return m[1].trim().toUpperCase();
  return raw.toUpperCase();
}

function normNozzleRows(v: unknown): TankRlaNozzleRow[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 80).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    // Legacy nozzles carried { nozzleNo, description, size, schedule } (no
    // thickness, no custom fields). Size/schedule are normalized to the new
    // short-label form so they reopen with valid dropdown selections; the
    // thickness column stays blank until the user enters a measured value.
    return {
      id: String(o.id ?? "") || rid("nz"),
      nozzleNo: String(o.nozzleNo ?? o.number ?? "").slice(0, 40),
      nozzleNoCustom: String(o.nozzleNoCustom ?? "").slice(0, 40),
      description: String(o.description ?? "").slice(0, 160),
      descriptionCustom: String(o.descriptionCustom ?? "").slice(0, 160),
      size: normNozzleSize(String(o.size ?? "")),
      sizeCustom: String(o.sizeCustom ?? "").slice(0, 40),
      schedule: normNozzleSchedule(String(o.schedule ?? "")),
      scheduleCustom: String(o.scheduleCustom ?? "").slice(0, 80),
      thickness: String(o.thickness ?? "").slice(0, 40),
    };
  });
}

function normDrawings(v: unknown): TankRlaDrawing[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? "") || rid("sd"),
      heading: String(o.heading ?? "").slice(0, 160) || `Tank Drawing – Shell ${i + 1}`,
      caption: String(o.caption ?? "").slice(0, 400),
      imagePath: safeImagePath(o.imagePath),
      enabled: o.enabled !== false,
    };
  });
}

function normUtReadingRow(v: unknown, locationCount: number): TankRlaUtReadingRow {
  const o = (v ?? {}) as Record<string, unknown>;
  let readings: string[];
  if (Array.isArray(o.readings)) {
    readings = o.readings.slice(0, locationCount).map((x) => String(x ?? "").slice(0, 40));
  } else {
    readings = Array.from({ length: locationCount }, (_, i) =>
      String((o as Record<string, unknown>)[`loc${i + 1}`] ?? "").slice(0, 40),
    );
  }
  while (readings.length < locationCount) readings.push("");
  return {
    id: String(o.id ?? "") || rid("ur"),
    rowLabel: String(o.rowLabel ?? o.label ?? "").slice(0, 80),
    readings,
    minT: String(o.minT ?? "").slice(0, 40),
    wallLossPct: String(o.wallLossPct ?? "").slice(0, 40),
  };
}

function normUtShells(v: unknown): TankRlaUtShell[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    // ── Dynamic locations ──
    // Saved shells carry their own `locations` labels. Legacy reports (fixed
    // Loc-1…Loc-8) are migrated: the location count comes from the widest
    // stored row/summary array so no saved reading is ever dropped, and the
    // labels re-derive as Loc-1 … Loc-N in stored order.
    const rawLocations = Array.isArray(o.locations)
      ? o.locations.slice(0, 60).map((x) => String(x ?? "").trim()).filter(Boolean)
      : [];
    const widest = Math.max(
      rawLocations.length,
      ...((Array.isArray(o.rows) ? o.rows : []) as Array<Record<string, unknown>>).map(
        (row) => (Array.isArray(row?.readings) ? row.readings.length : 0),
      ),
      Array.isArray(o.locationMinT) ? o.locationMinT.length : 0,
      Array.isArray(o.locationWallLoss) ? o.locationWallLoss.length : 0,
      TANK_RLA_UT_LOCATIONS,
    );
    const locations = (rawLocations.length
      ? rawLocations
      : Array.from({ length: widest }, (_, li) => `Loc-${li + 1}`));
    const n = locations.length;
    const rows = Array.isArray(o.rows)
      ? o.rows.slice(0, 60).map((row) => normUtReadingRow(row, n))
      : [defaultUtReadingRow(n)];
    const locMin = Array.isArray(o.locationMinT) ? o.locationMinT.slice(0, n) : [];
    const locLoss = Array.isArray(o.locationWallLoss) ? o.locationWallLoss.slice(0, n) : [];
    const minManual = Array.isArray(o.locationMinTManual) ? o.locationMinTManual.slice(0, n) : [];
    const lossManual = Array.isArray(o.locationWallLossManual) ? o.locationWallLossManual.slice(0, n) : [];
    const padStr = (arr: unknown[]) => utLocationArrayOf(n, "").map((_, idx) => String(arr[idx] ?? ""));
    const padBool = (arr: unknown[]) => utLocationArrayOf(n, false).map((_, idx) => arr[idx] === true);
    return {
      id: String(o.id ?? "") || rid("us"),
      label: String(o.label ?? "").slice(0, 80) || `Shell-${i + 1}`,
      assetNo: String(o.assetNo ?? "").slice(0, 80),
      moc: String(o.moc ?? "").slice(0, 80),
      nominalThickness: String(o.nominalThickness ?? "").slice(0, 40),
      locations,
      rows: rows.length ? rows : [defaultUtReadingRow(n)],
      locationMinT: padStr(locMin),
      locationWallLoss: padStr(locLoss),
      locationMinTManual: padBool(minManual),
      locationWallLossManual: padBool(lossManual),
    };
  });
}

function normPhotos(v: unknown): TankRlaPhoto[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const p = safeImagePath(o.path);
    if (!p) return null;
    return {
      id: String(o.id ?? "") || rid("ph"),
      path: p,
      caption: String(o.caption ?? "").slice(0, 400),
      enabled: o.enabled !== false,
    };
  }).filter((x): x is TankRlaPhoto => x !== null);
}

/** Normalize the API 653 certification block. Reports saved before this
    feature have no certification JSON — they get the default four boxes with
    empty values (nothing is invented), and every typed value the user saved
    is preserved. The default box HEADINGS re-apply only when the saved data
    has no heading for a box (never overwriting an explicitly edited one). */
function normCertification(v: unknown): TankRlaCertification {
  const base = defaultTankRlaCertification();
  const o = (v ?? {}) as Record<string, unknown>;
  base.certificateNumber = String(o.certificateNumber ?? "").slice(0, 200);
  base.certificateRevision = String(o.certificateRevision ?? "").slice(0, 200);
  base.owner = String(o.owner ?? "").slice(0, 200);
  base.details = String(o.details ?? "").slice(0, 8000);
  base.attachmentPath = safeImagePath(o.attachmentPath);
  base.status = String(o.status ?? "").slice(0, 400);
  base.signature = normSign(o.signature);
  if (Array.isArray(o.boxes) && o.boxes.length) {
    const defaults = defaultTankRlaCertBoxes();
    base.boxes = o.boxes.slice(0, 8).map((b, i) => {
      const bo = (b ?? {}) as Record<string, unknown>;
      const rows = Array.isArray(bo.rows)
        ? bo.rows.slice(0, 24).map((r) => {
            const ro = (r ?? {}) as Record<string, unknown>;
            return {
              id: String(ro.id ?? "") || rid("cb"),
              label: String(ro.label ?? "").slice(0, 200),
              value: String(ro.value ?? "").slice(0, 600),
            };
          })
        : [];
      return {
        id: String(bo.id ?? "") || `cert-box-${i + 1}`,
        heading: String(bo.heading ?? "").slice(0, 200) || defaults[i]?.heading || `Information Box ${i + 1}`,
        rows,
      };
    });
  }
  return base;
}

export function normalizeTankRlaFormState(input: unknown): TankRlaFormState {
  const s = (input ?? {}) as Record<string, unknown>;

  // Legacy cover asset fields → Tank Technical Data named fields (best-effort,
  // only when the target field is still blank).
  const legacyTechRows: TankRlaLabelValueRow[] = [];
  const legacyAsset: Array<[string, unknown]> = [
    ["Asset Name / Tag", s.assetName],
    ["Asset No.", s.assetIdNo],
    ["Plant / Division", s.plantDivision],
    ["Serial No.", s.serialNo],
    ["Location", s.tankLocation],
    ["Capacity", s.tankCapacity],
    ["Tank Type", s.tankType],
  ];
  for (const [label, val] of legacyAsset) {
    const v = String(val ?? "").trim();
    if (v) legacyTechRows.push({ id: rid("lv"), label, value: v.slice(0, 400) });
  }
  // Existing label/value techRows (legacy) are appended after the cover migration.
  const combinedTechRows = [...legacyTechRows, ...normLabelValueRows(s.techRows)];

  const { tech, extra } = normTechnicalData(s.tech, combinedTechRows);

  // Legacy single observationText / conclusionsText / certificationText →
  // Observation entries (one entry per non-blank source).
  const observations: TankRlaObservationEntry[] = [];
  if (Array.isArray(s.observations)) {
    normObservations(s.observations).forEach((o) => observations.push(o));
  } else {
    for (const src of [s.observationText, s.conclusionsText, s.certificationText]) {
      const t = String(src ?? "").trim();
      if (t) observations.push({ id: rid("ob"), text: t.slice(0, 8000) });
    }
  }

  // Legacy conclusionsText, if present and no conclusion rows, seeds one row.
  const conclusions = normConclusionRows(s.conclusions);
  if (!conclusions.length) {
    const t = String(s.conclusionText ?? s.conclusionsText ?? "").trim();
    if (t) conclusions.push({ id: rid("cn"), componentArea: "Conclusion", observation: "", recommendation: t.slice(0, 4000) });
  }

  return {
    reportDate: String(s.reportDate ?? new Date().toISOString().slice(0, 10)).slice(0, 40),
    frontCaption1: String(s.frontCaption1 ?? "").slice(0, 400),
    frontCaption2: String(s.frontCaption2 ?? "").slice(0, 400),
    mainImagePath: safeImagePath(s.mainImagePath),
    // Report Details (Step 1) — Vessel RLA header fields.
    unitName: String(s.unitName ?? "").slice(0, 200),
    equipmentDescription: String(s.equipmentDescription ?? "").slice(0, 400),
    identificationNumber: String(s.identificationNumber ?? "").slice(0, 200),
    materialOfConstruction: String(s.materialOfConstruction ?? "").slice(0, 200),
    applicableStandard: String(s.applicableStandard ?? "").slice(0, 300),
    standardEdition: String(s.standardEdition ?? "").slice(0, 80),
    fromDate: String(s.fromDate ?? "").slice(0, 40),
    toDate: String(s.toDate ?? "").slice(0, 40),
    frontImageLayout: s.frontImageLayout === "PORTRAIT" ? "PORTRAIT" : "LANDSCAPE",
    signPrepared: normSign(s.signPrepared),
    signReviewed: normSign(s.signReviewed),
    signApproved: normSign(s.signApproved),
    tech,
    techExtra: extra,
    nozzleRows: normNozzleRows(s.nozzles ?? s.nozzleRows),
    shellDrawings: normDrawings(s.shellDrawings ?? s.drawings),
    utShells: normUtShells(s.utShells),
    observations,
    conclusions,
    certification: normCertification(s.certification),
    photos: normPhotos(s.photos),
  };
}

// Re-export the report title helper used by the PDF metadata + Word export.
export function tankRlaReportTitle(): string {
  return TANK_RLA_REPORT_TITLE;
}
