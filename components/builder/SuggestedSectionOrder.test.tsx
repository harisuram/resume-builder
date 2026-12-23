import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { COUNTRY_REGIONS } from "@/components/templates/shared/countryTemplates";
import { resolveSectionOrder, SECTION_ORDER } from "@/lib/persona";
import { loadResumeData } from "@/lib/storage";
import { useBuilderStore } from "@/lib/store";
import { SUGGESTED_ORDER_DISMISSED_KEY, SuggestedSectionOrder } from "./SuggestedSectionOrder";

const INDIA = COUNTRY_REGIONS.find((r) => r.id === "in")!;
const PROMPT = /Use suggested section order for India/;

beforeEach(() => {
  localStorage.clear();
  act(() => useBuilderStore.getState().resetStore());
});

function order() {
  return resolveSectionOrder(useBuilderStore.getState().sectionOrder);
}

describe("SuggestedSectionOrder", () => {
  it("says nothing for a template without a region", () => {
    const { container } = render(<SuggestedSectionOrder templateId="atlas" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("changes nothing until clicked", () => {
    render(<SuggestedSectionOrder templateId="banyan" />);
    expect(screen.getByRole("button", { name: PROMPT })).toBeInTheDocument();
    expect(useBuilderStore.getState().sectionOrder).toBeNull();
  });

  it("reorders on click, keeps every section's content, saves, and undoes", async () => {
    act(() => {
      useBuilderStore.getState().setSkills(["Go", "SQL"]);
      useBuilderStore.getState().setSummary("Backend engineer.");
      useBuilderStore.getState().setHobbies(["Chess"]);
    });
    const before = JSON.parse(JSON.stringify(useBuilderStore.getState().getResumeData().sections));
    render(<SuggestedSectionOrder templateId="banyan" />);

    await userEvent.click(screen.getByRole("button", { name: PROMPT }));
    expect(order()).toEqual(INDIA.sectionOrder);
    expect(useBuilderStore.getState().getResumeData().sections).toEqual(before);
    expect(loadResumeData()?.sectionOrder).toEqual(INDIA.sectionOrder);
    expect(screen.getByRole("status")).toHaveTextContent("Sections reordered for India.");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(useBuilderStore.getState().sectionOrder).toBeNull();
    expect(order()).toEqual(SECTION_ORDER);
    expect(loadResumeData()?.sectionOrder).toBeUndefined();
    expect(useBuilderStore.getState().getResumeData().sections).toEqual(before);
  });

  it("undoes back to the user's own custom order", async () => {
    act(() => useBuilderStore.getState().reorderSection("hobbies", 0));
    const custom = useBuilderStore.getState().sectionOrder;
    render(<SuggestedSectionOrder templateId="banyan" />);
    await userEvent.click(screen.getByRole("button", { name: PROMPT }));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(useBuilderStore.getState().sectionOrder).toEqual(custom);
  });

  it("drops Undo once the user moves a section themselves", async () => {
    render(<SuggestedSectionOrder templateId="banyan" />);
    await userEvent.click(screen.getByRole("button", { name: PROMPT }));
    act(() => useBuilderStore.getState().moveSection("hobbies", "up"));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("stays hidden once dismissed, for that region only", async () => {
    const { unmount } = render(<SuggestedSectionOrder templateId="banyan" />);
    await userEvent.click(screen.getByRole("button", { name: /Dismiss the suggested section order for India/ }));
    expect(screen.queryByRole("button", { name: PROMPT })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(SUGGESTED_ORDER_DISMISSED_KEY)!)).toEqual(["in"]);
    unmount();

    render(<SuggestedSectionOrder templateId="deccan" />);
    expect(screen.queryByRole("button", { name: PROMPT })).not.toBeInTheDocument();
    render(<SuggestedSectionOrder templateId="garonne" />);
    expect(screen.getByRole("button", { name: /^Use suggested section order for France/ })).toBeInTheDocument();
  });

  // UK & Ireland and the Middle East lead with key achievements, then
  // experience — already the default order, so there is nothing to offer.
  it("stays hidden where the suggestion is already the default order", () => {
    const { container } = render(<SuggestedSectionOrder templateId="dhow" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("hides when the order already matches", () => {
    act(() => useBuilderStore.getState().setSectionOrder(INDIA.sectionOrder));
    const { container } = render(<SuggestedSectionOrder templateId="banyan" />);
    expect(container).toBeEmptyDOMElement();
  });
});
