import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";

import { fakeApp, installResizeObserver } from "@/components/layout/fake-app";
import { AppContext } from "@/lib/app-state";

import { FirstRun } from "./first-run";
import { fieldSummary } from "./preset-picker";
import { PRESETS } from "@/lib/presets";

beforeAll(installResizeObserver);

describe("FirstRun", () => {
  it("asks for a name and a type before saving", async () => {
    const app = fakeApp({ settings: null });
    render(
      <AppContext.Provider value={app}>
        <FirstRun />
      </AppContext.Provider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Business name is required")).toBeInTheDocument();
    expect(screen.getByText("Choose a business type")).toBeInTheDocument();
    expect(app.saveSettings).not.toHaveBeenCalled();
  });

  it("saves the name, the chosen type and the system theme, then opens Today", async () => {
    const app = fakeApp({ settings: null });
    render(
      <AppContext.Provider value={app}>
        <FirstRun />
      </AppContext.Provider>,
    );

    expect(screen.getAllByRole("radio")).toHaveLength(5);
    await userEvent.type(screen.getByLabelText("Business name"), "  Sharma Clinic ");
    await userEvent.click(screen.getByRole("radio", { name: /Clinic/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(app.saveSettings).toHaveBeenCalledWith({ businessName: "Sharma Clinic", preset: "clinic", theme: "system" });
    expect(app.setView).toHaveBeenCalledWith("today");
  });

  it("shows each type's words and fields", () => {
    render(
      <AppContext.Provider value={fakeApp({ settings: null })}>
        <FirstRun />
      </AppContext.Provider>,
    );
    expect(screen.getByText("Patient / Patients")).toBeInTheDocument();
    expect(screen.getByText("Age, blood group, allergies, doctor")).toBeInTheDocument();
    expect(fieldSummary(PRESETS.interior)).toBe("Property, area (sq ft), budget, style");
  });
});
