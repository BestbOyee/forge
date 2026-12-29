import Link from "next/link";
import { ArrowLeft, ArrowRight, ExternalLink, GitCompareArrows, Info } from "lucide-react";
import type { CatalogComponent } from "@/types/catalog";
import {
  CATALOG_DISCIPLINE_LABELS,
  getCatalogCategory,
  getCategoryLabel,
  getComponentRole,
} from "@/lib/catalog/categories";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { buildSpecRows, CATALOG_VERIFICATION_LABELS, formatSourceLine, type SpecRow } from "@/lib/catalog/format";
import {
  EVIDENCE_CONFIDENCE_LABELS,
  catalogEvidenceConfidence,
} from "@/lib/engineering/labels";
import { EvidenceLabelBadge } from "@/components/engineering/badges";
import { componentsWithRole } from "@/lib/catalog/search";
import { buttonClasses } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, SectionLabel } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CatalogVerificationBadge } from "@/components/catalog/catalog-badges";
import { formatUsd } from "@/lib/utils/format";

function groupRows(rows: SpecRow[]): { section: string; rows: SpecRow[] }[] {
  const groups: { section: string; rows: SpecRow[] }[] = [];
  for (const row of rows) {
    const existing = groups.find((group) => group.section === row.section);
    if (existing) existing.rows.push(row);
    else groups.push({ section: row.section, rows: [row] });
  }
  return groups;
}

function SpecRowItem({ row }: { row: SpecRow }) {
  return (
    <div className="grid gap-1.5 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-12 sm:gap-3 sm:px-5">
      <div className="sm:col-span-4">
        <p className="text-sm font-medium text-ink">{row.label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">{row.explanation}</p>
      </div>
      <div className="sm:col-span-8">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-sm font-semibold text-ink">{row.value}</span>
          <CatalogVerificationBadge status={row.verification} />
          {CATALOG_VERIFICATION_LABELS[row.verification] !==
          EVIDENCE_CONFIDENCE_LABELS[row.evidence] ? (
            <EvidenceLabelBadge label={row.evidence} />
          ) : null}
        </div>
        {row.sourceLabel ? (
          <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
            Source:{" "}
            {row.sourceUrl ? (
              <a
                href={row.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
              >
                {row.sourceLabel}
              </a>
            ) : (
              row.sourceLabel
            )}
          </p>
        ) : (
          <p className="mt-1 text-[11px] text-ink-faint">No source recorded for this value.</p>
        )}
      </div>
    </div>
  );
}

export function ComponentDetail({
  component,
  catalog = CATALOG_COMPONENTS,
}: {
  component: CatalogComponent;
  catalog?: CatalogComponent[];
}) {
  const rows = buildSpecRows(component);
  const essentialRows = rows.filter((row) => !row.advanced);
  const advancedRows = rows.filter((row) => row.advanced);
  const essentialGroups = groupRows(essentialRows);
  const advancedGroups = groupRows(advancedRows);
  const category = getCatalogCategory(component.category);
  const role = getComponentRole(component.category);
  const peers = componentsWithRole(role, catalog).filter((item) => item.id !== component.id);
  const compareHref =
    peers.length > 0
      ? `/components/compare?ids=${encodeURIComponent([component.id, peers[0].id].join(","))}`
      : "/components/compare";

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/components"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Component explorer
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge tone="outline">{getCategoryLabel(component.category)}</Badge>
          {component.disciplines.map((discipline) => (
            <Badge key={discipline} tone="neutral">
              {CATALOG_DISCIPLINE_LABELS[discipline]}
            </Badge>
          ))}
          <CatalogVerificationBadge status={component.verificationStatus} />
          {CATALOG_VERIFICATION_LABELS[component.verificationStatus] !==
          EVIDENCE_CONFIDENCE_LABELS[
            catalogEvidenceConfidence(component.verificationStatus, component.sources.length > 0)
          ] ? (
            <EvidenceLabelBadge
              label={catalogEvidenceConfidence(component.verificationStatus, component.sources.length > 0)}
            />
          ) : null}
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
          {component.name}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {[component.manufacturer, component.model].filter(Boolean).join(" · ") ||
            "Manufacturer and model not recorded"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={compareHref} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
            Compare with another {getCategoryLabel(component.category).toLowerCase()} part
          </Link>
          <Link href="/projects" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            Open a project to check fit
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {component.verificationStatus === "unverified" ? (
        <Alert tone="warn" title="Unverified generic record">
          This record has no structured specifications or sources. FORGE cannot use it for
          compatibility checks. Treat every value as unknown until you find a datasheet.
        </Alert>
      ) : component.verificationStatus === "partially-verified" ? (
        <Alert tone="info" title="Partially verified record">
          Some values below come from manufacturer sources, but other fields are still unknown.
          Compatibility results that rely on this part are downgraded to &ldquo;compatible with
          conditions&rdquo; until the gaps are checked.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-8">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>What it does</CardTitle>
                <CardDescription>{component.description}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <SectionLabel>Primary function</SectionLabel>
                <p className="mt-1 text-sm font-medium leading-relaxed text-ink">
                  {component.primaryFunction}
                </p>
              </div>
              {component.typicalApplications.length > 0 ? (
                <div>
                  <SectionLabel>Typical applications</SectionLabel>
                  <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                    {component.typicalApplications.map((item) => (
                      <li key={item} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Technical specifications</CardTitle>
                <CardDescription>
                  Each value shows its verification status and source. Missing values are left out
                  instead of guessed.
                </CardDescription>
              </div>
            </CardHeader>
            {rows.length === 0 ? (
              <CardContent>
                <p className="rounded-md border border-dashed border-line px-4 py-5 text-sm text-ink-muted">
                  No structured specifications are recorded for this part. It remains unknown and is
                  never treated as compatible.
                </p>
              </CardContent>
            ) : (
              <div>
                {essentialGroups.map((group) => (
                  <div key={group.section} className="border-t border-line">
                    <p className="bg-surface-subtle px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint sm:px-5">
                      {group.section}
                    </p>
                    <div>
                      {group.rows.map((row) => (
                        <SpecRowItem key={`${group.section}-${row.id}`} row={row} />
                      ))}
                    </div>
                  </div>
                ))}
                {advancedRows.length > 0 ? (
                  <details className="group border-t border-line">
                    <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-ink-muted hover:text-ink sm:px-5">
                      <span className="inline-flex items-center gap-2">
                        <Info className="h-4 w-4 text-info" aria-hidden />
                        Advanced specifications ({advancedRows.length})
                        <span className="text-xs font-normal text-ink-faint">
                          — expand for pin counts, memory, tolerances, and notes
                        </span>
                      </span>
                    </summary>
                    <div className="border-t border-line">
                      {advancedGroups.map((group) => (
                        <div key={group.section} className="border-b border-line last:border-b-0">
                          <p className="bg-surface-subtle px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint sm:px-5">
                            {group.section}
                          </p>
                          {group.rows.map((row) => (
                            <SpecRowItem key={`${group.section}-${row.id}`} row={row} />
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            )}
          </Card>

          {component.operatingRequirements.length > 0 ||
          component.compatibilityConstraints.length > 0 ||
          component.requiredSupportingComponents.length > 0 ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Operating requirements and compatibility</CardTitle>
                  <CardDescription>
                    What this part needs from the rest of the design, and what FORGE checks against
                    other selected parts.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-3">
                {component.operatingRequirements.length > 0 ? (
                  <div>
                    <SectionLabel>Operating requirements</SectionLabel>
                    <ul className="mt-2 space-y-1.5">
                      {component.operatingRequirements.map((item) => (
                        <li key={item} className="text-xs leading-relaxed text-ink-muted">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {component.compatibilityConstraints.length > 0 ? (
                  <div>
                    <SectionLabel>Compatibility constraints</SectionLabel>
                    <ul className="mt-2 space-y-1.5">
                      {component.compatibilityConstraints.map((item) => (
                        <li key={item} className="text-xs leading-relaxed text-warn/90">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {component.requiredSupportingComponents.length > 0 ? (
                  <div>
                    <SectionLabel>Required supporting components</SectionLabel>
                    <ul className="mt-2 space-y-1.5">
                      {component.requiredSupportingComponents.map((item) => (
                        <li key={item} className="text-xs leading-relaxed text-ink-muted">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-5 lg:col-span-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Price and verification</CardTitle>
                <CardDescription>Only sourced prices and statuses are shown.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <SectionLabel>Reference price</SectionLabel>
                {component.estimatedCostUsd != null ? (
                  <>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-lg font-semibold text-ink">
                      {formatUsd(component.estimatedCostUsd)}{" "}
                      <span className="text-xs font-normal text-ink-faint">{component.currency}</span>
                      <EvidenceLabelBadge
                        label={catalogEvidenceConfidence(
                          component.verificationStatus,
                          component.sources.length > 0,
                        )}
                        detail={component.costNote ?? "Catalog reference price status."}
                      />
                    </p>
                    {component.costNote ? (
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{component.costNote}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
                    No verified price recorded. FORGE does not estimate prices for this catalog.
                    <EvidenceLabelBadge label="unknown"/>
                  </p>
                )}
              </div>
              <div>
                <SectionLabel>Verification</SectionLabel>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <CatalogVerificationBadge status={component.verificationStatus} />
                  {component.lastVerifiedDate ? (
                    <span className="text-xs text-ink-faint">
                      Last verified {component.lastVerifiedDate}
                    </span>
                  ) : (
                    <span className="text-xs text-ink-faint">No verification date</span>
                  )}
                </div>
                {component.verificationNotes.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {component.verificationNotes.map((note) => (
                      <li key={note} className="text-xs leading-relaxed text-ink-muted">
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div>
                <SectionLabel>Data source</SectionLabel>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{component.dataSource}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Sources and documentation</CardTitle>
                <CardDescription>
                  {component.sources.length > 0
                    ? "Manufacturer documentation and official references used for this record."
                    : "No source is recorded for this unverified record."}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {component.sources.length > 0 ? (
                <ul className="space-y-3">
                  {component.sources.map((source) => (
                    <li key={source.id} className="border-b border-line pb-3 last:border-b-0 last:pb-0">
                      <p className="text-xs font-medium text-ink">{formatSourceLine(source)}</p>
                      <p className="mt-0.5 text-[11px] text-ink-faint">
                        {source.type.replace(/-/g, " ")}
                        {source.accessedAt ? ` · accessed ${source.accessedAt}` : ""}
                      </p>
                      {source.note ? (
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{source.note}</p>
                      ) : null}
                      {source.url ? (
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 break-all text-[11px] text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                        >
                          {source.url}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs leading-relaxed text-ink-muted">
                  No source URL is stored. This record cannot be treated as verified.
                </p>
              )}
            </CardContent>
          </Card>

          {category ? (
            <Card>
              <CardContent className="pt-4 sm:pt-5">
                <SectionLabel>Category notes</SectionLabel>
                <p className="mt-1 text-sm font-medium text-ink">{category.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{category.description}</p>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
