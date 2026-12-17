"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FileText,
  Clock,
  CheckCircle2,
  RotateCcw,
  Users,
  AlertTriangle,
  Loader2,
  ChevronRight,
  User as UserIcon,
  Building2,
  Plus,
  Pencil,
  Trash2,
  ImageUp,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAppStore } from "@/lib/store";
import { apiFetch } from "@/lib/api-client";
import { formatDateIndian, formatDateTimeIndian } from "@/lib/date-format";
import { toast } from "sonner";

// Unified row from /api/admin-summary — one shape for every report family
// (UT Pipeline / Vessel / Tank incl. Weld Scan + DPT + MPT, Metro, VBT,
// ECT, RFET), with the module discriminator and the submission timestamp.
interface SummaryItem {
  module: "PIPELINE" | "METRO" | "VBT" | "ECT" | "RFET" | "HARDNESS" | "UTGOV";
  id: string;
  reportNumber: string;
  reportType: string;
  status: string;
  revisionNumber: number;
  inspectionDate: string;
  submittedAt: string | null;
  updatedAt: string;
  createdAt: string;
  client: { id: string; name: string };
  plant: { id: string; name: string; location: string | null } | null;
  location: string | null;
  pipelineDescription: string | null;
  reviewComments: string | null;
  returnedAt: string | null;
  returnedBy: { id: string; name: string } | null;
  approvedAt: string | null;
  approver: { id: string; name: string } | null;
  inspector: { id: string; name: string };
  isDemo?: boolean;
}

interface AdminSummary {
  counts: {
    totalReports: number;
    pendingApprovals: number;
    changesPending: number;
    approvedReports: number;
    returnedReports: number;
    draftReports: number;
    totalEmployees: number;
    totalAdmins: number;
  };
  pendingApprovalsList: SummaryItem[];
  recentApproved: SummaryItem[];
  recentActivity: Array<{
    id: string;
    userName: string | null;
    action: string;
    entity: string;
    details: string | null;
    createdAt: string;
  }>;
}

const REPORT_TYPE_BADGE: Record<string, { label: string; color: string }> = {
  PIPELINE_THICKNESS: { label: "Thickness", color: "border-emerald-500 text-emerald-700" },
  PIPELINE_VISUAL:    { label: "Visual",    color: "border-blue-500 text-blue-700" },
  PIPELINE_CONDITION: { label: "Condition", color: "border-amber-500 text-amber-700" },
  PIPELINE_DPT:       { label: "DPT/DPPT", color: "border-purple-500 text-purple-700" },
  PIPELINE_MPT:       { label: "MPT",      color: "border-orange-500 text-orange-700" },
  PIPELINE_WELD_SCAN: { label: "Weld Scan", color: "border-cyan-500 text-cyan-700" },
  VESSEL_DPT:         { label: "Vessel DPT", color: "border-purple-500 text-purple-700" },
  VESSEL_MPT:         { label: "Vessel MPT", color: "border-orange-500 text-orange-700" },
  VESSEL_WELD_SCAN:   { label: "Vessel Weld Scan", color: "border-cyan-500 text-cyan-700" },
  VESSEL_UTM:         { label: "Vessel UT Thickness", color: "border-emerald-500 text-emerald-700" },
  TANK_DPT:           { label: "Tank DPT", color: "border-fuchsia-500 text-fuchsia-700" },
  TANK_MPT:           { label: "Tank MPT", color: "border-amber-500 text-amber-700" },
  TANK_WELD_SCAN:     { label: "Tank Weld Scan", color: "border-sky-500 text-sky-700" },
  TANK_UTM:           { label: "Tank UT Thickness", color: "border-teal-500 text-teal-700" },
  METRO_MPT:          { label: "Metro MPT", color: "border-orange-500 text-orange-700" },
  METRO_DPT:          { label: "Metro DPT", color: "border-purple-500 text-purple-700" },
  METRO_UT:           { label: "Metro UT", color: "border-emerald-500 text-emerald-700" },
  METRO_WPQT:         { label: "Metro WPQT", color: "border-cyan-500 text-cyan-700" },
  VBT:                { label: "VBT", color: "border-lime-600 text-lime-700" },
  ECT:                { label: "ECT", color: "border-indigo-500 text-indigo-700" },
  RFET:               { label: "RFET", color: "border-violet-500 text-violet-700" },
  HARDNESS:           { label: "Hardness Testing", color: "border-slate-500 text-slate-700" },
  VESSEL_UT:          { label: "UT (GOV) — Vessel UT", color: "border-cyan-600 text-cyan-700" },
  PIPING_UT:          { label: "UT (GOV) — Piping UT", color: "border-cyan-600 text-cyan-700" },
};

const ACTION_COLOR: Record<string, string> = {
  CREATE: "border-emerald-500 text-emerald-700",
  UPDATE: "border-blue-500 text-blue-700",
  DELETE: "border-red-500 text-red-700",
  LOGIN: "border-zinc-400 text-zinc-600",
  LOGOUT: "border-zinc-400 text-zinc-600",
  IMPORT: "border-amber-500 text-amber-700",
  EXPORT: "border-amber-500 text-amber-700",
  APPROVE: "border-emerald-500 text-emerald-700",
  RETURN: "border-amber-500 text-amber-700",
  SUBMIT: "border-blue-500 text-blue-700",
  REVISE: "border-purple-500 text-purple-700",
  OVERRIDE: "border-red-500 text-red-700",
};

export function AdminDashboardView() {
  const {
    openPipelineReport, openMetroReport, openVbtReport,
    openEctReport, openRfetReport, openHardnessReport, openUtGovReport, refreshKey, setView,
  } = useAppStore();
  // Open the right editor for the row's module — the review queue covers
  // every report family, not just the pipeline one.
  const openByModule = (r: SummaryItem) => {
    if (r.module === "METRO") openMetroReport(r.id);
    else if (r.module === "VBT") openVbtReport(r.id);
    else if (r.module === "ECT") openEctReport(r.id);
    else if (r.module === "RFET") openRfetReport(r.id);
    else if (r.module === "HARDNESS") openHardnessReport(r.id);
    else if (r.module === "UTGOV") openUtGovReport(r.id);
    else openPipelineReport(r.id);
  };
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    void apiFetch<AdminSummary>("/api/admin-summary")
      .then((s) => mounted && setSummary(s))
      .catch((e) => mounted && setError(e.message))
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, [refreshKey]);

  if (loading) {
    return (
      <div className="p-8 text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading admin dashboard...
      </div>
    );
  }
  if (error) {
    return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  }
  if (!summary) return null;

  const cards = [
    { label: "Total Reports", value: summary.counts.totalReports, icon: FileText, color: "text-zinc-700" },
    { label: "Pending Approvals", value: summary.counts.pendingApprovals, icon: Clock, color: "text-blue-700" },
    { label: "Changes Pending", value: summary.counts.changesPending, icon: AlertTriangle, color: "text-amber-700" },
    { label: "Approved Reports", value: summary.counts.approvedReports, icon: CheckCircle2, color: "text-emerald-700" },
    { label: "Returned Reports", value: summary.counts.returnedReports, icon: RotateCcw, color: "text-red-700" },
    { label: "Total Employees", value: summary.counts.totalEmployees, icon: Users, color: "text-zinc-700" },
  ];

  return (
    <div className="space-y-6">
      {/* Page header — official ArunTech logo (exact image, aspect preserved) */}
      <div className="flex items-center gap-3">
        <img
          src="/aruntech-logo.png"
          alt="ArunTech logo"
          width={170}
          height={222}
          className="h-11 w-auto object-contain"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Approve inspection reports, manage employees, and monitor audit activity.
          </p>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardContent className="flex flex-col items-start gap-1 p-4">
                <Icon className={`h-5 w-5 ${c.color}`} />
                <div className="text-2xl font-bold tabular-nums">{c.value}</div>
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground leading-tight">
                  {c.label}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Companies grouping lives on its own dedicated page (sidebar →
          Companies) — the dashboard keeps its original structure. */}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Pending approvals */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-blue-700" /> Reports Awaiting Review
            </CardTitle>
            <CardDescription>
              {summary.pendingApprovalsList.length} report(s) need your action.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {summary.pendingApprovalsList.length === 0 && (
              <p className="text-sm text-muted-foreground py-3 text-center">
                No reports awaiting review. All caught up.
              </p>
            )}
            {summary.pendingApprovalsList.map((r) => {
              const ti = REPORT_TYPE_BADGE[r.reportType] ?? REPORT_TYPE_BADGE.PIPELINE_THICKNESS;
              return (
              <button
                key={r.id}
                onClick={() => openByModule(r)}
                className="w-full text-left rounded-md border p-3 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold">{r.reportNumber}</span>
                      <Badge variant="outline" className={`text-[10px] ${ti.color}`}>{ti.label}</Badge>
                      <Badge
                        variant="outline"
                        className={
                          r.status === "Submitted for Review"
                            ? "border-blue-500 text-blue-700"
                            : "border-amber-500 text-amber-700"
                        }
                      >
                        {r.status}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground truncate">
                      {r.client.name} · {r.plant?.name ?? r.location ?? "—"}
                    </div>
                    <div className="text-xs truncate">{r.pipelineDescription ?? "—"}</div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </div>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
                  <span className="flex items-center gap-1">
                    <UserIcon className="h-3 w-3" /> {r.inspector.name}
                  </span>
                  {r.submittedAt ? (
                    <span className="text-blue-700">
                      Submitted {formatDateTimeIndian(r.submittedAt)}
                    </span>
                  ) : (
                    <span>Updated {formatDateTimeIndian(r.updatedAt)}</span>
                  )}
                </div>
              </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Recent activity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4" /> Recent Audit Activity
            </CardTitle>
            <CardDescription>Latest 10 audit entries across the system.</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.recentActivity.length === 0 && (
              <p className="text-sm text-muted-foreground py-3 text-center">No recent activity.</p>
            )}
            <div className="space-y-2">
              {summary.recentActivity.map((a) => (
                <div key={a.id} className="flex items-start gap-2 text-xs">
                  <Badge variant="outline" className={ACTION_COLOR[a.action] ?? ""}>
                    {a.action}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <div className="truncate">
                      <span className="font-semibold">{a.userName ?? "system"}</span>
                      {" · "}
                      <span className="text-muted-foreground">{a.entity}</span>
                    </div>
                    {a.details && (
                      <div className="text-muted-foreground truncate">{a.details}</div>
                    )}
                  </div>
                  <div className="text-[10px] text-muted-foreground shrink-0">
                    {new Date(a.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setView("audit-logs")}>
                View all
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Provider Management (RLA) — admin-configured provider records; the
          Tank RLA "Provider" dropdown reads this table live. */}
      <ProviderManagementCard />

      {/* Recently approved reports */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" /> Recently Approved Reports
          </CardTitle>
          <CardDescription>
            Most recent 5 approved reports. Click any to view, download, or revise.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.recentApproved.length === 0 && (
            <p className="text-sm text-muted-foreground py-3 text-center">No approved reports yet.</p>
          )}
          <div className="space-y-2">
            {summary.recentApproved.map((r) => {
              const ti = REPORT_TYPE_BADGE[r.reportType] ?? REPORT_TYPE_BADGE.PIPELINE_THICKNESS;
              return (
              <button
                key={r.id}
                onClick={() => openByModule(r)}
                className="w-full text-left rounded-md border p-3 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold">{r.reportNumber}</span>
                      <Badge variant="outline" className="border-emerald-500 text-emerald-700">
                        Approved
                      </Badge>
                      <Badge variant="outline" className={`text-[10px] ${ti.color}`}>{ti.label}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">{r.client.name}</div>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <div>Inspector: {r.inspector.name}</div>
                    <div>Approved by: {r.approver?.name ?? "—"}</div>
                    <div>{r.approvedAt ? formatDateIndian(r.approvedAt) : "—"}</div>
                  </div>
                </div>
              </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Demo banner */}
      <Card className="border-amber-300 bg-amber-50">
        <CardContent className="flex items-start gap-3 p-4">
          <Badge variant="outline" className="border-amber-500 text-amber-800 bg-white">DEMO</Badge>
          <p className="text-xs text-amber-900">
            The admin dashboard aggregates reports across all employees. Use the
            sidebar to access Report History, Employees, Clients &amp; Plants,
            and the Audit Log.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Provider Management (RLA) — admin section ───
// Add / edit / deactivate / delete the providers offered in the Tank RLA
// "Provider" dropdown. Changes are stored in the Provider table and reach
// new RLA reports immediately (no code change or redeployment). Deleting a
// provider used by saved reports is refused by the API (report-history
// safeguard) — deactivate it instead.
interface ProviderRow {
  id: string;
  name: string;
  logoPath: string | null;
  active: boolean;
  sortOrder: number;
}

function ProviderManagementCard() {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newLogo, setNewLogo] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editLogo, setEditLogo] = useState<File | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: ProviderRow[] }>("/api/providers");
      setProviders(res.items ?? []);
    } catch { /* keep the previous list */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function addProvider() {
    if (!newName.trim()) { toast.error("Provider name is required"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("name", newName.trim());
      if (newLogo) fd.append("logo", newLogo);
      await apiFetch("/api/providers", { method: "POST", body: fd });
      toast.success(`Provider "${newName.trim()}" added — it now appears in the RLA Provider dropdown`);
      setNewName("");
      setNewLogo(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  async function saveEdit(id: string) {
    if (!editName.trim()) { toast.error("Provider name cannot be empty"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("name", editName.trim());
      if (editLogo) fd.append("logo", editLogo);
      await apiFetch(`/api/providers/${id}`, { method: "PUT", body: fd });
      toast.success("Provider updated");
      setEditingId(null);
      setEditLogo(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  async function toggleActive(p: ProviderRow) {
    setBusy(true);
    try {
      await apiFetch(`/api/providers/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !p.active }),
      });
      toast.success(p.active ? `${p.name} deactivated — hidden from new reports (report history unchanged)` : `${p.name} activated`);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  async function removeProvider(p: ProviderRow) {
    setBusy(true);
    try {
      await apiFetch(`/api/providers/${p.id}`, { method: "DELETE" });
      toast.success(`Provider "${p.name}" deleted`);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4" /> Provider Management (RLA)
        </CardTitle>
        <CardDescription>
          Providers offered in the Tank RLA Report Details → Provider dropdown. Adding a provider makes it available in new RLA reports immediately — no code change or redeployment. A provider used by saved reports cannot be deleted; deactivate it instead.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Add provider */}
        <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">Provider name</label>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Bureau Veritas" className="h-8 w-56" />
          </div>
          <label className="cursor-pointer">
            <input type="file" accept="image/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; setNewLogo(f); e.target.value = ""; }} />
            <Button type="button" size="sm" variant="outline" asChild>
              <span><ImageUp className="mr-2 h-4 w-4" />{newLogo ? newLogo.name.slice(0, 22) : "Logo (optional)"}</span>
            </Button>
          </label>
          <Button size="sm" onClick={() => void addProvider()} disabled={busy || !newName.trim()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
            Add Provider
          </Button>
        </div>

        {/* Provider list */}
        {loading ? (
          <p className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading providers…
          </p>
        ) : providers.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No providers configured yet — add the first one above.</p>
        ) : (
          <div className="space-y-2">
            {providers.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2">
                <div className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded border bg-white">
                  {p.logoPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/providers/${p.id}/logo`} alt={p.name} className="max-h-[90%] max-w-[92%] object-contain" />
                  ) : (
                    <span className="text-[9px] text-zinc-400">No logo</span>
                  )}
                </div>
                {editingId === p.id ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-8 w-56" />
                    <label className="cursor-pointer">
                      <input type="file" accept="image/*" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0] ?? null; setEditLogo(f); e.target.value = ""; }} />
                      <Button type="button" size="sm" variant="outline" asChild>
                        <span><ImageUp className="mr-2 h-3.5 w-3.5" />{editLogo ? editLogo.name.slice(0, 20) : "Replace logo"}</span>
                      </Button>
                    </label>
                    <Button size="sm" onClick={() => void saveEdit(p.id)} disabled={busy}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setEditLogo(null); }}>Cancel</Button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-sm">{p.name}</span>
                        <Badge variant="outline" className={p.active ? "border-emerald-500 text-emerald-700" : "border-zinc-400 text-zinc-500"}>
                          {p.active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="text-[10px] text-muted-foreground">Shown in the Tank RLA Provider dropdown {p.active ? "now" : "once activated"}.</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" className="h-8 px-2" disabled={busy}
                        onClick={() => { setEditingId(p.id); setEditName(p.name); setEditLogo(null); }} title="Edit provider">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-[11px]" disabled={busy} onClick={() => void toggleActive(p)}>
                        {p.active ? "Deactivate" : "Activate"}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-600 hover:bg-red-50" disabled={busy}
                        onClick={() => void removeProvider(p)} title="Delete provider (blocked while used by saved reports)">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
