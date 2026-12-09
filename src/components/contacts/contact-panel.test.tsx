import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getContact, updateContact } from "@/lib/api";

import { ContactPanel } from "./contact-panel";
import { fakeApp, renderWithApp, sampleDetail, sampleRow } from "./test-helpers";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getContact: vi.fn(), updateContact: vi.fn(), deleteContact: vi.fn() };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

describe("ContactPanel", () => {
  beforeEach(() => {
    vi.mocked(getContact).mockReset();
    vi.mocked(updateContact).mockReset();
  });

  it("shows the header, the pinned note box and the field groups", async () => {
    vi.mocked(getContact).mockResolvedValue(
      sampleDetail({ id: 1, pinnedNote: "Allergic to wool", openFollowUps: 2 }),
    );
    renderWithApp(<ContactPanel contactId={1} tab="home" />);

    expect(await screen.findByText("Allergic to wool")).toBeInTheDocument();
    expect(screen.getByText("Ananya Rao")).toBeInTheDocument();
    expect(screen.getByText("+91 98450 11223")).toBeInTheDocument();
    expect(screen.getByText("General")).toBeInTheDocument();
    expect(screen.getByText("Business details")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Follow-ups/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "WhatsApp" })).toBeEnabled();
  });

  it("closes the panel when the contact no longer exists", async () => {
    const app = fakeApp();
    vi.mocked(getContact).mockRejectedValue({ code: "NOT_FOUND", message: "Contact not found" });
    renderWithApp(<ContactPanel contactId={99} tab="home" />, app);
    await waitFor(() => expect(app.closePanel).toHaveBeenCalled());
  });

  it("shows Try again when the contact cannot load, and loads it again", async () => {
    const user = userEvent.setup();
    vi.mocked(getContact)
      .mockRejectedValueOnce({ code: "DB", message: "Database is locked" })
      .mockResolvedValueOnce(sampleDetail({ id: 1, pinnedNote: "Allergic to wool" }));
    renderWithApp(<ContactPanel contactId={1} tab="home" />);

    expect(await screen.findByText("Could not load this customer")).toBeInTheDocument();
    expect(screen.getByText("Database is locked")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Allergic to wool")).toBeInTheDocument();
  });

  it("disables WhatsApp when there is no phone", async () => {
    vi.mocked(getContact).mockResolvedValue(sampleDetail({ phone: "" }));
    renderWithApp(<ContactPanel contactId={1} tab="home" />);
    expect(await screen.findByRole("button", { name: "WhatsApp" })).toBeDisabled();
  });

  it("edits a value inline and shows a duplicate number inline", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(getContact).mockResolvedValue(sampleDetail({ id: 1 }));
    vi.mocked(updateContact).mockRejectedValueOnce({
      code: "DUPLICATE_PHONE",
      message: "This number belongs to Meera Iyer",
      existingId: 7,
      existingName: "Meera Iyer",
    });
    renderWithApp(<ContactPanel contactId={1} tab="home" />, app);

    await user.click(await screen.findByText("+91 98450 11223"));
    const input = screen.getByRole("textbox", { name: "Phone" });
    await user.clear(input);
    await user.type(input, "98450 22334{Enter}");

    expect(await screen.findByText(/This number belongs to Meera Iyer/)).toBeInTheDocument();
    expect(updateContact).toHaveBeenCalledWith(1, expect.objectContaining({ phone: "98450 22334" }));

    vi.mocked(updateContact).mockResolvedValueOnce(sampleRow({ id: 1, phone: "919845099999" }));
    await user.clear(input);
    await user.type(input, "98450 99999{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Phone" })).not.toBeInTheDocument());
    expect(screen.getByText("+91 98450 99999")).toBeInTheDocument();
    expect(app.refresh).toHaveBeenCalled();
  });

  it("Esc cancels an inline edit without saving", async () => {
    const user = userEvent.setup();
    vi.mocked(getContact).mockResolvedValue(sampleDetail({ id: 1 }));
    renderWithApp(<ContactPanel contactId={1} tab="home" />);

    await user.click(await screen.findByText("M"));
    const input = screen.getByRole("textbox", { name: "Size" });
    await user.clear(input);
    await user.type(input, "XL{Escape}");
    expect(screen.queryByRole("textbox", { name: "Size" })).not.toBeInTheDocument();
    expect(updateContact).not.toHaveBeenCalled();
  });

  it("Log activity switches to the timeline tab", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(getContact).mockResolvedValue(sampleDetail({ id: 4 }));
    renderWithApp(<ContactPanel contactId={4} tab="home" />, app);
    await user.click(await screen.findByRole("button", { name: "Log activity" }));
    expect(app.openContact).toHaveBeenCalledWith(4, "timeline");
  });

  it("expand opens the full record page", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(getContact).mockResolvedValue(sampleDetail({ id: 4 }));
    renderWithApp(<ContactPanel contactId={4} tab="home" />, app);
    await screen.findByText("General");
    await user.click(screen.getByRole("button", { name: "Open full page" }));
    expect(app.setExpanded).toHaveBeenCalledWith(true);
  });
});
