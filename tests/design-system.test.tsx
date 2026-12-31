import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { SpotlightCard } from "@/components/motion/spotlight";
import { StudioShortcutsDialog } from "@/components/studio/studio-shortcuts-dialog";

describe("FORGE design system components", () => {
  it("preserves button semantics, loading state, and asChild composition", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button onClick={onClick}>Run check</Button>,
    );
    expect(screen.getByRole("button", { name: "Run check" })).toHaveClass("bg-accent");
    rerender(
      <Button loading onClick={onClick}>
        Run check
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Run check" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Run check" })).toHaveAttribute("aria-busy", "true");
    rerender(
      <Button asChild>
        <a href="#projects">Open projects</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Open projects" })).toHaveAttribute("href", "#projects");
  });

  it("opens and closes a shadcn dialog with keyboard support", async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Open details</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Component details</DialogTitle>
          <DialogDescription>Catalog information for this part.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Open details" }));
    expect(await screen.findByRole("dialog", { name: "Component details" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Component details" })).not.toBeInTheDocument();
    });
  });

  it("switches tabs and toggles checkbox and switch controls", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Tabs defaultValue="specs">
          <TabsList>
            <TabsTrigger value="specs">Specifications</TabsTrigger>
            <TabsTrigger value="sources">Sources</TabsTrigger>
          </TabsList>
          <TabsContent value="specs">Voltage: 5 V</TabsContent>
          <TabsContent value="sources">Manufacturer datasheet</TabsContent>
        </Tabs>
        <Checkbox aria-label="Compare components" />
        <Switch aria-label="Enable grid snap" />
        <Slider aria-label="Grid step" defaultValue={[10]} max={20} step={5} />
      </div>,
    );

    expect(screen.getByText("Voltage: 5 V")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Sources" }));
    expect(screen.getByText("Manufacturer datasheet")).toBeVisible();

    const checkbox = screen.getByRole("checkbox", { name: "Compare components" });
    expect(checkbox).toHaveAttribute("aria-checked", "false");
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");

    const toggle = screen.getByRole("switch", { name: "Enable grid snap" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");

    expect(screen.getByRole("slider", { name: "Grid step" })).toHaveAttribute(
      "aria-valuenow",
      "10",
    );
  });

  it("renders technical labels, final metric values, and spotlight content", () => {
    render(
      <TooltipProvider>
        <Badge tone="accent" dot>
          CALCULATED
        </Badge>
        <Kbd>⌘K</Kbd>
        <AnimatedNumber value={68} format={(value) => `${Math.round(value)}%`} />
        <SpotlightCard className="test-surface">
          <span>Project surface</span>
        </SpotlightCard>
      </TooltipProvider>,
    );
    expect(screen.getByText("CALCULATED")).toBeInTheDocument();
    expect(screen.getByText("⌘K")).toBeInTheDocument();
    expect(screen.getByText("68%")).toBeInTheDocument();
    expect(screen.getByText("Project surface")).toBeInTheDocument();
  });

  it("opens the Studio controls dialog with tabbed shortcut groups", async () => {
    const user = userEvent.setup();
    render(<StudioShortcutsDialog />);
    await user.click(screen.getByRole("button", { name: "Studio keyboard shortcuts" }));
    const dialog = await screen.findByRole("dialog", { name: "Studio controls" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("Orbit camera")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Editing" }));
    expect(screen.getByText("Duplicate selected part")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "AI" }));
    expect(screen.getByText("Send prompt")).toBeVisible();
  });
});
