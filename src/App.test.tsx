/**
 * Shell-level behaviour of <App />: what start-up shows when the saved settings
 * cannot be read, and where toasts sit while the side panel is open. Settings
 * come from a mocked getSettings; everything else uses the in-memory mock.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import App from "@/App";
import { installResizeObserver } from "@/components/layout/fake-app";
import * as api from "@/lib/api";
import type { Settings } from "@/lib/api";
import { resetMock } from "@/lib/mock-backend";
import { ThemeProvider } from "@/lib/theme";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getSettings: vi.fn() };
});

const CLINIC: Settings = { businessName: "Sharma Clinic", preset: "clinic", theme: "light" };

function renderApp() {
  const user = userEvent.setup();
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
  return user;
}

beforeAll(installResizeObserver);

beforeEach(() => {
  resetMock();
  vi.mocked(api.getSettings).mockReset();
});

describe("App start-up", () => {
  it("shows first run when no settings are saved", async () => {
    vi.mocked(api.getSettings).mockResolvedValue(null);
    renderApp();
    expect(await screen.findByRole("heading", { name: "Set up Counter" })).toBeInTheDocument();
  });

  it("shows an error with Try again, not first run, when the settings cannot be read", async () => {
    vi.mocked(api.getSettings)
      .mockRejectedValueOnce({ code: "DB", message: "database is locked" })
      .mockResolvedValueOnce(CLINIC);
    const user = renderApp();

    expect(await screen.findByRole("heading", { name: "Could not open your data" })).toBeInTheDocument();
    expect(screen.getAllByText("database is locked").length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Set up Counter" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { level: 1, name: /Today/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Could not open your data" })).not.toBeInTheDocument();
    expect(api.getSettings).toHaveBeenCalledTimes(2);
  });
});

describe("Toasts", () => {
  /** The sonner list that holds a toast with this text. */
  const toaster = async (text: string) => (await screen.findByText(text)).closest("[data-sonner-toaster]") as HTMLElement;

  it("sit beside the side panel while it is open, so its footer stays clickable", async () => {
    vi.mocked(api.getSettings).mockResolvedValue(CLINIC);
    const user = renderApp();
    await screen.findByRole("heading", { level: 1, name: /Today/ });

    act(() => {
      toast("Panel closed toast");
    });
    expect((await toaster("Panel closed toast")).style.getPropertyValue("--offset-right")).toBe("24px");

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("complementary", { name: "Search" })).toBeInTheDocument();
    act(() => {
      toast("Panel open toast");
    });
    await waitFor(async () =>
      expect((await toaster("Panel open toast")).style.getPropertyValue("--offset-right")).toBe("424px"),
    );
  });
});
