import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

type User = ReturnType<typeof userEvent.setup>;

/**
 * Phase 7 navigation: detailed engineering tools live under the optional
 * Advanced tools panel. Open the panel when needed, then select the tool tab.
 */
export async function openAdvancedTool(user: User, name: RegExp | string) {
  const toggle = screen.queryByRole("button", { name: /Advanced tools/i });
  if (toggle && toggle.getAttribute("aria-expanded") !== "true") {
    await user.click(toggle);
  }
  await user.click(screen.getByRole("tab", { name }));
}
