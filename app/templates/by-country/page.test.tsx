import { render, screen, within } from "@testing-library/react";
import TemplatesByCountryPage, { metadata } from "./page";
import { COUNTRY_REGIONS } from "@/components/templates/shared/countryTemplates";
import { getTheme } from "@/components/templates/shared/theme";

describe("templates by country", () => {
  it("has its own title and canonical path", () => {
    expect(metadata.alternates?.canonical).toBe("/templates/by-country");
    expect(String(metadata.title)).toMatch(/by country/i);
  });

  it("gives every region an anchored section with its length, photo advice, tips and templates", () => {
    render(<TemplatesByCountryPage />);
    const nav = screen.getByRole("navigation", { name: "Regions" });
    for (const region of COUNTRY_REGIONS) {
      expect(within(nav).getByRole("link", { name: region.label })).toHaveAttribute("href", `#${region.slug}`);
      const section = screen.getByRole("region", { name: region.label });
      expect(section).toHaveAttribute("id", region.slug);
      expect(within(section).getByText(region.pageLength)).toBeInTheDocument();
      expect(within(section).getByText(region.photo === "optional" ? "Photo optional" : "Leave the photo out")).toBeInTheDocument();
      for (const tip of region.tips) expect(within(section).getByText(tip)).toBeInTheDocument();
      for (const id of region.templateIds) {
        const { name } = getTheme(id);
        expect(within(section).getByRole("heading", { level: 3, name })).toBeInTheDocument();
        expect(within(section).getByRole("link", { name: `Use ${name} template` })).toHaveAttribute(
          "href",
          `/builder?template=${encodeURIComponent(id)}`,
        );
      }
    }
  });

  it("links back to the full gallery", () => {
    render(<TemplatesByCountryPage />);
    expect(screen.getByRole("link", { name: /All templates/ })).toHaveAttribute("href", "/templates");
  });
});
