import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMemo, useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudioLibraryPanel } from "@/components/studio/studio-library-panel";
import { AddToStudioButton } from "@/components/catalog/add-to-studio-button";
import {
  STUDIO_LIBRARY_GROUPS,
  filterStudioComponents,
  getStudioCatalogComponent,
  type StudioLibraryFilterState,
  type StudioLibrarySort,
} from "@/lib/studio/library";
import { makeProject } from "./fixtures";
import { getProjectRepository } from "@/lib/storage/project-repository";

function LibraryHarness({ onAdd }: { onAdd: (componentId: string) => void }) {
  const [query, setQuery] = useState("");
  const [groupId, setGroupId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [filters, setFilters] = useState<StudioLibraryFilterState>({});
  const [sort, setSort] = useState<StudioLibrarySort>("name");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const results = useMemo(
    () =>
      filterStudioComponents({
        query,
        groupId,
        categoryId,
        filters,
        sort: query.trim() ? "relevance" : sort,
      }),
    [query, groupId, categoryId, filters, sort],
  );
  const previewComponent = previewId ? getStudioCatalogComponent(previewId) : null;
  return (
    <StudioLibraryPanel
      query={query}
      onQueryChange={setQuery}
      groupId={groupId}
      onGroupChange={(value) => {
        setGroupId(value);
        setCategoryId("all");
        setFilters({});
      }}
      categoryId={categoryId}
      onCategoryChange={setCategoryId}
      filters={filters}
      onFiltersChange={setFilters}
      sort={sort}
      onSortChange={setSort}
      results={results}
      previewComponent={previewComponent}
      onPreview={(componentId) =>
        setPreviewId((current) => (current === componentId ? null : componentId))
      }
      onClosePreview={() => setPreviewId(null)}
      onAdd={onAdd}
      onDragStart={() => undefined}
    />
  );
}

describe("Studio library Phase 5 panel", () => {
  it("paginates compact cards and lazily opens a detailed preview without rendering 500 cards", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<LibraryHarness onAdd={onAdd} />);

    expect(screen.getAllByRole("button", { name: /^Inspect / })).toHaveLength(24);
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/624 components · showing 1–24/);
    expect(screen.queryByRole("region", { name: /Component preview:/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/showing 25–48/);

    const search = screen.getByLabelText("Search components");
    await user.type(search, "BME280");
    expect(screen.getAllByRole("button", { name: /^Inspect / }).length).toBeLessThanOrEqual(24);
    const inspect = screen.getByRole("button", { name: /^Inspect .*BME280/i });
    await user.click(inspect);

    const preview = screen.getByRole("region", { name: /Component preview:/ });
    expect(within(preview).getByText(/Geometry:/)).toBeInTheDocument();
    expect(within(preview).getByText("Dimensions")).toBeInTheDocument();
    expect(within(preview).getByText("Weight")).toBeInTheDocument();
    expect(within(preview).getByText("Price")).toBeInTheDocument();
    expect(within(preview).getByText(/Alternatives to compare|No comparable/i)).toBeInTheDocument();
    expect(within(preview).getByText(/does not replace parts automatically/i)).toBeInTheDocument();

    await user.click(within(preview).getByRole("button", { name: /Add to workspace/i }));
    expect(onAdd).toHaveBeenCalledWith("bme280");
  });

  it("shows only relevant filters for the selected group and handles empty results", async () => {
    const user = userEvent.setup();
    render(<LibraryHarness onAdd={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    expect(screen.getByLabelText("Operating voltage (V)")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Material$/)).not.toBeInTheDocument();

    const groupSelect = screen.getByLabelText("Component group");
    expect(
      Array.from(groupSelect.querySelectorAll("option")).map((option) => option.value),
    ).toEqual(["all", ...STUDIO_LIBRARY_GROUPS.map((group) => group.id)]);

    await user.selectOptions(groupSelect, "motors");
    expect(screen.getByLabelText("Component category")).toHaveTextContent("DC motors");
    expect(screen.getByLabelText("Min speed (rpm)")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Material$/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Inspect / }).length).toBeGreaterThan(0);

    await user.selectOptions(groupSelect, "structural");
    expect(screen.getByLabelText(/^Material$/)).toBeInTheDocument();
    expect(screen.getByLabelText("Max density (kg/m³)")).toBeInTheDocument();
    expect(screen.getByLabelText("Min tensile (MPa)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Operating voltage (V)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Min speed (rpm)")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Search components"), "zzzz-not-a-part");
    expect(screen.getByText("No matching components")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Inspect / })).toHaveLength(0);
  });
});

describe("Component detail Add to 3D Studio action", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("explains how to create or open a project when none is active", async () => {
    render(<AddToStudioButton componentId="bme280" componentName="BME280" />);
    expect(await screen.findByText("No active project yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open a project" })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: "Create a project" })).toHaveAttribute(
      "href",
      "/projects/new",
    );
    expect(screen.queryByRole("button", { name: /Add to 3D Studio/i })).not.toBeInTheDocument();
  });

  it("adds the component to the active project Studio design without leaving the page", async () => {
    const project = makeProject({ id: "proj-add-ui", title: "UI Add Assembly" });
    await getProjectRepository().save(project);
    const user = userEvent.setup();
    render(<AddToStudioButton componentId="bme280" componentName="BME280" />);

    const add = await screen.findByRole("button", { name: "Add to 3D Studio" });
    await user.click(add);

    expect(await screen.findByRole("status")).toHaveTextContent(/Added BME280 to UI Add Assembly/);
    const link = screen.getByRole("link", { name: /Open 3D Studio/ });
    expect(link).toHaveAttribute("href", "/projects/proj-add-ui?tab=studio");

    const saved = await getProjectRepository().get("proj-add-ui");
    expect(saved?.studioDesign?.components.some((item) => item.catalogComponentId === "bme280")).toBe(
      true,
    );
    expect(saved?.studioDesign?.components).toHaveLength(1);
    await waitFor(async () => {
      const reloaded = await getProjectRepository().get("proj-add-ui");
      expect(reloaded?.studioDesign?.components[0].modelReference).toBe("primitive:sensor");
    });
  });
});
