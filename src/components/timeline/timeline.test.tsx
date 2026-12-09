import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApp, localIso, renderWithApp, sampleInteraction } from "@/components/contacts/test-helpers";
import { addInteraction } from "@/lib/api";

import { Timeline } from "./timeline";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, addInteraction: vi.fn(), deleteInteraction: vi.fn() };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

describe("Timeline", () => {
  beforeEach(() => {
    vi.mocked(addInteraction).mockReset();
  });

  it("shows the empty state when nothing is logged", () => {
    renderWithApp(<Timeline contactId={5} interactions={[]} onChange={vi.fn()} />);
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
    expect(screen.getByText("Log the first visit or call.")).toBeInTheDocument();
  });

  it("groups entries by day with the newest first", () => {
    const interactions = [
      sampleInteraction({ id: 1, kind: "Visit", note: "Bought a saree", at: localIso(0, 10, 0) }),
      sampleInteraction({ id: 2, kind: "Note", note: "Prefers cotton", at: localIso(3, 12, 0) }),
      sampleInteraction({ id: 3, kind: "Call", note: "Asked about the blouse", at: localIso(0, 15, 30) }),
      sampleInteraction({ id: 4, kind: "WhatsApp", note: "", at: localIso(1, 9, 5) }),
    ];
    renderWithApp(<Timeline contactId={5} interactions={interactions} onChange={vi.fn()} />);

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(["Today", "Yesterday"]);
    expect(headings).toHaveLength(3);

    const today = within(screen.getByRole("region", { name: "Today" }));
    const kinds = today.getAllByRole("listitem").map((li) => li.querySelector(".font-medium")?.textContent);
    expect(kinds).toEqual(["Call", "Visit"]);
    expect(today.getByText("3:30 pm")).toBeInTheDocument();
    expect(screen.getByText("Prefers cotton")).toBeInTheDocument();
  });

  it("runs one connector line through the days, up to the oldest entry", () => {
    const interactions = [
      sampleInteraction({ id: 1, kind: "Visit", at: localIso(0, 10, 0) }),
      sampleInteraction({ id: 2, kind: "Call", at: localIso(1, 12, 0) }),
      sampleInteraction({ id: 3, kind: "Note", at: localIso(4, 9, 0) }),
    ];
    const { container } = renderWithApp(<Timeline contactId={5} interactions={interactions} onChange={vi.fn()} />);
    // One entry per day: every entry but the oldest leads on to the next day.
    expect(container.querySelectorAll('[data-slot="timeline-connector"]')).toHaveLength(2);
    const oldest = within(screen.getAllByRole("region")[2]).getByRole("listitem");
    expect(oldest.querySelector('[data-slot="timeline-connector"]')).toBeNull();
  });

  it("logs an entry with the chosen kind and clears the input", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const app = fakeApp();
    vi.mocked(addInteraction).mockResolvedValue(sampleInteraction({ id: 9, kind: "Call" }));
    renderWithApp(<Timeline contactId={5} interactions={[]} onChange={onChange} />, app);

    await user.click(screen.getByRole("radio", { name: "Call" }));
    const input = screen.getByRole("textbox", { name: "What happened?" });
    await user.type(input, "  Asked for an alteration {Enter}");

    await waitFor(() => expect(addInteraction).toHaveBeenCalledWith(5, "Call", "Asked for an alteration"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(app.refresh).toHaveBeenCalled();
    expect(input).toHaveValue("");
  });

  it("defaults to Visit and allows an empty note", async () => {
    const user = userEvent.setup();
    vi.mocked(addInteraction).mockResolvedValue(sampleInteraction());
    renderWithApp(<Timeline contactId={7} interactions={[]} onChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: "Visit" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() => expect(addInteraction).toHaveBeenCalledWith(7, "Visit", ""));
  });
});
