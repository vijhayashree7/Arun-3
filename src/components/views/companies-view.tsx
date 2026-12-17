"use client";

// Companies — dedicated page behind its own sidebar item.
//
// Shows every report the signed-in user may access grouped by client /
// company (company name, report count, expand/collapse per company,
// View / Edit / Download PDF actions, inspection date and report info,
// newest inspection first inside each company). The grouping component is
// shared and read-only — it never duplicates or modifies reports.
//
// This page deliberately contains ONLY the companies grouping: the role
// dashboards keep their original structure without it.

import { Building2 } from "lucide-react";
import { CompanyReportsSection } from "@/components/views/company-reports-section";

export function CompaniesView() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Building2 className="h-6 w-6 text-amber-600" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Companies</h1>
          <p className="text-sm text-muted-foreground">
            Inspection reports grouped by client / company — expand a company to
            see its reports, newest inspection date first.
          </p>
        </div>
      </div>
      <CompanyReportsSection />
    </div>
  );
}
