import Link from "next/link";
import { ArrowLeft, ArrowRight, ExternalLink, GitCompareArrows, Info } from "lucide-react";
import {
  CATALOG_GROUP_LABELS,
  type CatalogComponent,
  type CatalogGeometryFamily,
} from "@/types/catalog";
import {
  CATALOG_DISCIPLINE_LABELS,
  getCatalogCategory,
  getCategoryLabel,
  getComponentGroup,
  getComponentRole,
  getComponentSubcategory,
} from "@/lib/catalog/categories";
import { getCatalogAlternatives } from "@/lib/catalog/alternatives";
import { geometryMetaForComponent } from "@/lib/catalog/geometry";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";
import { AddToStudioButton } from "@/components/catalog/add-to-studio-button";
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

const GEOMETRY_FAMILY_LABELS: Record<CatalogGeometryFamily, string> = {
  "rectangular-enclosure": "Rectangular enclosure",
  cylinder: "Cylindrical component",
  wheel: "Wheel",
  shaft: "Shaft",
  gear: "Gear",
  beam: "Structural beam",
  plate: "Plate",
  board: "Board",
  battery: "Battery pack",
  motor: "Motor",
  sensor: "Sensor module",
  connector: "Connector",
  panel: "Panel",
  bracket: "Bracket",
  fastener: "Fastener",
  propeller: "Propeller",
  generic: "Generic placeholder",
};

function formatAngleVector(vector: { x: number; y: number; z: number }): string {
  return `${vector.x}°, ${vector.y}°, ${vector.z}°`;
}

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
  const group = getComponentGroup(component);
  const subcategory = getComponentSubcategory(component);
  const geometryMeta = geometryMetaForComponent(component);
  const geometry = describeStudioGeometry(component);
  const alternatives = getCatalogAlternatives(component, { catalog, limit: 4 });
  const provenance = component.provenance ?? null;
  const procurement = component.procurement ?? null;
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
          <Badge tone="outline">{CATALOG_GROUP_LABELS[group]}</Badge>
          <Badge tone="outline">{getCategoryLabel(component.category)}</Badge>
          {subcategory && subcategory !== component.category ? (
            <Badge tone="neutral">
              {subcategory.replace(/-/g, " ")}
            </Badge>
          ) : null}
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
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-[28px]">
          {component.name}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {[component.manufacturer, component.model].filter(Boolean).join(" · ") ||
            "Manufacturer and model not recorded"}
        </p>
        <div className="mt-3 space-y-2">
          <AddToStudioButton
            componentId={component.id}
            componentName={component.name}
            catalogComponentExists={catalog.some((item) => item.id === component.id)}
          />
          <div className="flex flex-wrap gap-2">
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
                    <p className="bg-surface-subtle px-4 py-2 font-mono text-[11px] tracking-[0.01em] text-ink-faint sm:px-5">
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
                          <p className="bg-surface-subtle px-4 py-2 font-mono text-[11px] tracking-[0.01em] text-ink-faint sm:px-5">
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

          {component.interfaces && component.interfaces.length > 0 ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Interfaces and connections</CardTitle>
                  <CardDescription>
                    Electrical, mechanical, and structural interfaces recorded for this part. Studio
                    generates connection points from these records and the component dimensions.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {component.interfaces.map((entry) => (
                    <li key={entry.id} className="rounded-md border border-line p-3">
                      <p className="text-sm font-medium text-ink">
                        {entry.type.replace(/-/g, " ")}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
                        {entry.kind.replace(/-/g, " ")}
                        {entry.direction ? ` · ${entry.direction}` : ""}
                      </p>
                      {entry.connector ? (
                        <p className="mt-1 text-xs text-ink-muted">Connector: {entry.connector}</p>
                      ) : null}
                      {entry.protocol ? (
                        <p className="mt-0.5 text-xs text-ink-muted">Protocol: {entry.protocol}</p>
                      ) : null}
                      {entry.notes ? (
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{entry.notes}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Interfaces and connections</CardTitle>
                  <CardDescription>
                    No explicit interface list is recorded for this part. Compatibility checks use
                    the recorded specifications and category rules, and unknown combinations are
                    not marked compatible.
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div>
                <CardTitle>3D geometry</CardTitle>
                <CardDescription>
                  Reusable primitive geometry family used in Studio. Models are simplified shape
                  templates, not manufacturer CAD.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <SectionLabel>Geometry family</SectionLabel>
                <p className="mt-1 text-sm font-medium text-ink">
                  {GEOMETRY_FAMILY_LABELS[geometryMeta.family]}
                </p>
              </div>
              <div>
                <SectionLabel>Geometry confidence</SectionLabel>
                <p className="mt-1 text-sm font-medium text-ink">
                  {geometry.geometryConfidence === "verified"
                    ? "Verified dimensions"
                    : geometry.geometryConfidence === "estimated"
                      ? "Estimated from catalog dimensions"
                      : "Approximate placeholder"}
                </p>
              </div>
              <div>
                <SectionLabel>Dimensions in Studio</SectionLabel>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {geometry.dimensionsLabel}
                </p>
              </div>
              <div>
                <SectionLabel>Model reference</SectionLabel>
                <p className="mt-1 break-all font-mono text-xs text-ink-muted">
                  {geometry.modelReference}
                </p>
              </div>
              <div>
                <SectionLabel>Default orientation</SectionLabel>
                <p className="mt-1 font-mono text-xs text-ink-muted">
                  {formatAngleVector(geometry.defaultOrientation)} · scale {geometry.defaultScale}
                </p>
              </div>
              <div>
                <SectionLabel>External model asset</SectionLabel>
                <p className="mt-1 break-all font-mono text-xs text-ink-muted">
                  {geometry.modelAsset ?? "None — primitive template only"}
                </p>
              </div>
              {geometryMeta.connectionPoints && geometryMeta.connectionPoints.length > 0 ? (
                <div className="sm:col-span-2">
                  <SectionLabel>Connection point ids</SectionLabel>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {geometryMeta.connectionPoints.join(", ")}
                  </p>
                </div>
              ) : null}
              <p className="text-[11px] leading-relaxed text-ink-faint sm:col-span-2">
                Studio places one instance per item in your design. Detailed GLB or GLTF assets can
                be added later per record without loading them into the library list.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Catalog alternatives</CardTitle>
                <CardDescription>
                  Parts with a similar role, ranked by relevant known specifications. Inspect the
                  tradeoffs before changing anything in your design. FORGE never replaces a part
                  automatically.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {alternatives.length === 0 ? (
                <p className="rounded-md border border-dashed border-line px-4 py-4 text-sm text-ink-muted">
                  No other catalog component with a similar role and enough recorded data was found.
                </p>
              ) : (
                <ul className="space-y-3">
                  {alternatives.map((alternative) => (
                    <li
                      key={alternative.component.id}
                      className="rounded-md border border-line p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/components/${alternative.component.id}`}
                            className="text-sm font-medium text-ink hover:text-info hover:underline"
                          >
                            {alternative.component.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-ink-faint">
                            {[alternative.component.manufacturer, alternative.component.model]
                              .filter(Boolean)
                              .join(" · ") || "Manufacturer and model not recorded"}{" "}
                            · {getCategoryLabel(alternative.component.category)}
                          </p>
                        </div>
                        <Link
                          href={`/components/${alternative.component.id}`}
                          className="text-xs font-medium text-info underline underline-offset-2 hover:text-ink"
                        >
                          Inspect
                        </Link>
                      </div>
                      {alternative.tradeoffs.length > 0 ? (
                        <ul className="mt-2 space-y-1">
                          {alternative.tradeoffs.map((tradeoff) => (
                            <li
                              key={tradeoff}
                              className="text-xs leading-relaxed text-ink-muted"
                            >
                              {tradeoff}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-ink-faint">
                          No comparable known specifications to rank tradeoffs yet.
                        </p>
                      )}
                      {alternative.notes.map((note) => (
                        <p key={note} className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
                          {note}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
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

          {provenance || procurement ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Provenance and procurement</CardTitle>
                  <CardDescription>
                    How the data was sourced. Field-level statuses appear with each specification.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {provenance ? (
                  <div className="space-y-1.5 text-xs leading-relaxed text-ink-muted">
                    <div>
                      <SectionLabel>Specification source</SectionLabel>
                      <p className="mt-1">{provenance.specificationSource}</p>
                    </div>
                    <div>
                      <SectionLabel>Data confidence</SectionLabel>
                      <p className="mt-1 capitalize">
                        {provenance.dataConfidence}
                        {provenance.verificationStatus
                          ? ` · record status ${provenance.verificationStatus}`
                          : ""}
                      </p>
                    </div>
                    {provenance.datasheetReference ? (
                      <div>
                        <SectionLabel>Datasheet reference</SectionLabel>
                        <p className="mt-1 break-all">{provenance.datasheetReference}</p>
                      </div>
                    ) : null}
                    {provenance.manufacturerReference ? (
                      <div>
                        <SectionLabel>Manufacturer reference</SectionLabel>
                        <p className="mt-1 break-all">{provenance.manufacturerReference}</p>
                      </div>
                    ) : null}
                    {provenance.lastVerifiedDate ? (
                      <p className="text-[11px] text-ink-faint">
                        Last verified {provenance.lastVerifiedDate}
                      </p>
                    ) : null}
                    {provenance.fields && Object.keys(provenance.fields).length > 0 ? (
                      <p className="text-[11px] text-ink-faint">
                        Field-level provenance recorded for {Object.keys(provenance.fields).length}{" "}
                        fields (mixed statuses are shown per field above).
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {procurement ? (
                  <div className="space-y-2 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                    {procurement.manufacturerProductUrl ? (
                      <a
                        href={procurement.manufacturerProductUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 break-all text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                      >
                        Manufacturer product page
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {procurement.datasheetUrl ? (
                      <a
                        href={procurement.datasheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 break-all text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                      >
                        Datasheet
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    {procurement.distributorProductUrl ? (
                      <a
                        href={procurement.distributorProductUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 break-all text-info underline decoration-info/40 underline-offset-2 hover:text-ink"
                      >
                        Distributor listing
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                      </a>
                    ) : null}
                    <p className="text-[11px]">
                      {procurement.manufacturerReportedPrice != null
                        ? `Manufacturer-reported price: ${procurement.priceCurrency ?? "USD"} ${procurement.manufacturerReportedPrice.toFixed(2)}${procurement.priceIsEstimate ? " (estimate; prices change)" : ""}${procurement.priceLastCheckedDate ? ` · checked ${procurement.priceLastCheckedDate}` : ""}`
                        : "No manufacturer-reported price is stored. Pricing is unavailable and FORGE does not invent one."}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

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
