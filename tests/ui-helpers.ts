import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

type User = ReturnType<typeof userEvent.setup>;

/** Detailed engineering tools live under the Resources destination. */
export async function openAdvancedTool(user: User, name: RegExp | string) {
  const innerTab = screen.queryByRole("tab", { name });
  if (innerTab) {
    await user.click(innerTab);
    return;
  }
  const resourcesTab = screen.getByRole("tab", { name: /^Resources/ });
  if (resourcesTab.getAttribute("aria-selected") !== "true") {
    await user.click(resourcesTab);
  }
  await user.click(screen.getByRole("button", { name }));
}
