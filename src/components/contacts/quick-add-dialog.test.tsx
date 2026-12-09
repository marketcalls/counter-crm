import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createContact, getContact, updateContact } from "@/lib/api";
import { PRESETS } from "@/lib/presets";

import { QuickAddDialog } from "./quick-add-dialog";
import { fakeApp, renderWithApp, sampleDetail, sampleRow } from "./test-helpers";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, createContact: vi.fn(), updateContact: vi.fn(), getContact: vi.fn() };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const openApp = (overrides = {}) => fakeApp({ quickAdd: { open: true }, ...overrides });

describe("QuickAddDialog", () => {
  beforeEach(() => {
    vi.mocked(createContact).mockReset();
    vi.mocked(updateContact).mockReset();
    vi.mocked(getContact).mockReset();
    vi.mocked(toast.success).mockReset();
  });

  it("renders nothing while closed", () => {
    renderWithApp(<QuickAddDialog />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("uses the preset words and fields", () => {
    renderWithApp(<QuickAddDialog />, openApp({ preset: PRESETS.clinic }));
    expect(screen.getByRole("dialog", { name: "New patient" })).toBeInTheDocument();
    for (const label of ["Age", "Blood group", "Allergies", "Doctor"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it("requires a name", async () => {
    const user = userEvent.setup();
    renderWithApp(<QuickAddDialog />, openApp());
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Name is required")).toBeInTheDocument();
    expect(createContact).not.toHaveBeenCalled();
  });

  it("creates the contact, toasts and opens its panel", async () => {
    const user = userEvent.setup();
    const app = openApp();
    vi.mocked(createContact).mockResolvedValue(sampleRow({ id: 42, name: "Ananya Rao" }));
    renderWithApp(<QuickAddDialog />, app);

    await user.type(screen.getByLabelText("Name"), " Ananya Rao ");
    await user.type(screen.getByLabelText("Phone"), "98450 11223");
    await user.click(screen.getByRole("button", { name: "VIP" }));
    await user.type(screen.getByLabelText("Size"), "M");
    await user.type(screen.getByLabelText("Name"), "{Enter}");

    await waitFor(() =>
      expect(createContact).toHaveBeenCalledWith({
        name: "Ananya Rao",
        phone: "98450 11223",
        tags: ["VIP"],
        pinnedNote: "",
        fields: { size: "M" },
      }),
    );
    await waitFor(() => expect(app.openContact).toHaveBeenCalledWith(42));
    expect(toast.success).toHaveBeenCalledWith("Ananya Rao added");
    expect(app.closeQuickAdd).toHaveBeenCalled();
    expect(app.refresh).toHaveBeenCalled();
  });

  it("offers the existing contact when the phone is taken", async () => {
    const user = userEvent.setup();
    const app = openApp();
    vi.mocked(createContact).mockRejectedValue({
      code: "DUPLICATE_PHONE",
      message: "This number belongs to Meera Iyer",
      existingId: 7,
      existingName: "Meera Iyer",
    });
    renderWithApp(<QuickAddDialog />, app);

    await user.type(screen.getByLabelText("Name"), "Meera");
    await user.type(screen.getByLabelText("Phone"), "+91 98450-11223{Enter}");

    expect(await screen.findByText("This number belongs to Meera Iyer")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open Meera Iyer" }));
    expect(app.closeQuickAdd).toHaveBeenCalled();
    expect(app.openContact).toHaveBeenCalledWith(7);
  });

  it("Ctrl+Enter saves and starts an empty form", async () => {
    const user = userEvent.setup();
    const app = openApp();
    vi.mocked(createContact).mockResolvedValue(sampleRow({ id: 3, name: "Kavya" }));
    renderWithApp(<QuickAddDialog />, app);

    await user.type(screen.getByLabelText("Name"), "Kavya");
    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => expect(createContact).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue(""));
    expect(app.openContact).not.toHaveBeenCalled();
    expect(app.closeQuickAdd).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Kavya added");
  });

  it("edits an existing contact and keeps hidden field values", async () => {
    const user = userEvent.setup();
    const app = openApp({ quickAdd: { open: true, editId: 1 } });
    vi.mocked(getContact).mockResolvedValue(
      sampleDetail({ id: 1, name: "Ananya Rao", fields: { size: "M", company: "Rao and Sons" } }),
    );
    vi.mocked(updateContact).mockResolvedValue(sampleRow());
    renderWithApp(<QuickAddDialog />, app);

    expect(await screen.findByDisplayValue("Ananya Rao")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edit customer" })).toBeInTheDocument();
    expect(screen.getByLabelText("Phone")).toHaveValue("+91 98450 11223");

    const size = screen.getByLabelText("Size");
    await user.clear(size);
    await user.type(size, "L");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateContact).toHaveBeenCalledWith(1, {
        name: "Ananya Rao",
        phone: "+91 98450 11223",
        tags: ["VIP"],
        pinnedNote: "",
        fields: { size: "L", company: "Rao and Sons" },
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Saved");
    expect(app.closeQuickAdd).toHaveBeenCalled();
  });
});
