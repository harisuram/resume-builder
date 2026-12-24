import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SiteHeader } from "./SiteHeader";

describe("SiteHeader", () => {
  it("shows the site name in the home nav", () => {
    render(<SiteHeader home />);
    expect(screen.getByText("Free Resume Builder")).not.toHaveClass("max-md:sr-only");
  });

  it("puts a dark-mode toggle in the nav next to the builder CTA", () => {
    render(<SiteHeader />);
    expect(screen.getByRole("button", { name: /switch to (dark|light) mode/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start building" })).toHaveAttribute("href", "/builder");
  });
});

describe("SiteHeader mobile menu", () => {
  const LINKS: [string, string][] = [
    ["Templates", "/templates"],
    ["Guides", "/guides"],
    ["How to", "/how-to-make-a-resume"],
    ["Private", "/private"],
  ];

  it("opens the site links from a menu button and closes on Escape", async () => {
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Open menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAccessibleName("Close menu");
    expect(panel).toBeVisible();
    for (const [label, href] of LINKS) {
      const link = Array.from(panel.querySelectorAll("a")).find((a) => a.textContent === label);
      expect(link).toHaveAttribute("href", href);
    }

    await userEvent.keyboard("{Escape}");
    expect(panel).not.toBeVisible();
    expect(button).toHaveFocus();
  });

  it("closes after a link is chosen or a tap outside", async () => {
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Open menu" });
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    await userEvent.click(button);
    const guides = Array.from(panel.querySelectorAll("a")).find((a) => a.textContent === "Guides")!;
    guides.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(guides);
    expect(panel).not.toBeVisible();

    await userEvent.click(button);
    expect(panel).toBeVisible();
    await userEvent.click(document.body);
    expect(panel).not.toBeVisible();
  });
});
