import { SECTION_ORDER } from "@/lib/persona";
import type { SectionKey } from "@/lib/types";
import type { TemplateTheme } from "./theme";

/* Templates suited to a country's hiring conventions. They reuse the shared
 * layouts and heading styles, so every section (photo, personal details,
 * additional, …) renders exactly as it does in the other templates.
 *
 * Appended after the original catalog. The order here follows the gallery's
 * spacing rules (theme.test.ts): never two sidebars side by side, at most two
 * single columns in a row, one name band at a time. Regions group them on
 * /templates/by-country instead, via COUNTRY_REGIONS below. */
export const COUNTRY_TEMPLATES: TemplateTheme[] = [
  {
    id: "hudson",
    name: "Hudson",
    description: "Lean serif, one page",
    layout: "single",
    accent: "#1F2933",
    headingStyle: "rule-full",
    density: "compact",
    fontDisplay: "serif",
  },
  {
    id: "ridgeline",
    name: "Ridgeline",
    description: "Navy name, spaced titles",
    layout: "single",
    accent: "#1D4E89",
    headerColor: "#14213D",
    headingStyle: "tracked",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "linden",
    name: "Linden",
    description: "Label rail, tidy dates",
    layout: "labeled",
    accent: "#2E5E6E",
    headingStyle: "rule-full",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "thornbury",
    name: "Thornbury",
    description: "Green serif, quiet rules",
    layout: "single",
    accent: "#24543F",
    headerColor: "#1B2A24",
    headingStyle: "rule-partial",
    density: "relaxed",
    fontDisplay: "serif",
  },
  {
    id: "fjord",
    name: "Fjord",
    description: "Airy, ruled sections",
    layout: "single",
    accent: "#3A6C85",
    headingStyle: "divider",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "isar",
    name: "Isar",
    description: "Photo rail, full rules",
    layout: "sidebar",
    sidebarSide: "left",
    accent: "#37506B",
    headingStyle: "rule-full",
    density: "relaxed",
    fontDisplay: "sans",
    showAvatar: true,
  },
  {
    id: "kestrel",
    name: "Kestrel",
    description: "Rust titles, open spacing",
    layout: "single",
    accent: "#8C4A2F",
    headerColor: "#2B2B2B",
    headingStyle: "plain",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "polder",
    name: "Polder",
    description: "Orange marks, navy name",
    layout: "single",
    accent: "#B4531F",
    headerColor: "#22313F",
    headingStyle: "marker",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "vistula",
    name: "Vistula",
    description: "Burgundy two-column",
    layout: "asymmetric",
    accent: "#8E2F3C",
    headingStyle: "rule-partial",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "birch",
    name: "Birch",
    description: "Grey boxed titles",
    layout: "single",
    accent: "#4B5563",
    headerColor: "#1F2937",
    headingStyle: "boxed",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "cerrado",
    name: "Cerrado",
    description: "Green full-width rules",
    layout: "single",
    accent: "#2C6E49",
    headingStyle: "rule-full",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "garonne",
    name: "Garonne",
    description: "Right photo rail, serif",
    layout: "sidebar",
    sidebarSide: "right",
    accent: "#2B4C7E",
    headingStyle: "tracked",
    density: "compact",
    fontDisplay: "serif",
    showAvatar: true,
  },
  {
    id: "lumen",
    name: "Lumen",
    description: "Wine italic serif",
    layout: "single",
    accent: "#7A2A45",
    headerColor: "#2A1F2B",
    headingStyle: "tracked",
    density: "compact",
    fontDisplay: "serif",
    italicHeadings: true,
  },
  {
    id: "kasumi",
    name: "Kasumi",
    description: "Indigo boxed titles",
    layout: "single",
    accent: "#3D4A73",
    headingStyle: "boxed",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "hinoki",
    name: "Hinoki",
    description: "Serif label rail",
    layout: "labeled",
    accent: "#3B3A36",
    headingStyle: "rule-full",
    density: "compact",
    fontDisplay: "serif",
  },
  {
    id: "andes",
    name: "Andes",
    description: "Teal title bands",
    layout: "single",
    accent: "#1F6660",
    headerColor: "#17403D",
    headingStyle: "band",
    density: "relaxed",
    fontDisplay: "sans",
  },
  {
    id: "ipe",
    name: "Ipê",
    description: "Ochre titles, dark name",
    layout: "single",
    accent: "#8A5A00",
    headerColor: "#2E2A1F",
    headingStyle: "plain",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "solana",
    name: "Solana",
    description: "Terracotta photo rail",
    layout: "sidebar",
    sidebarSide: "left",
    accent: "#A84B2A",
    headingStyle: "rule-partial",
    density: "compact",
    fontDisplay: "sans",
    showAvatar: true,
  },
  {
    id: "dhow",
    name: "Dhow",
    description: "Navy band, bronze titles",
    layout: "single",
    accent: "#8F6326",
    headerColor: "#16324A",
    headingStyle: "rule-partial",
    density: "relaxed",
    fontDisplay: "sans",
    darkHeader: true,
    showAvatar: true,
  },
  {
    id: "banyan",
    name: "Banyan",
    description: "Blue compact column",
    layout: "single",
    accent: "#234E70",
    headingStyle: "rule-full",
    density: "compact",
    fontDisplay: "sans",
  },
  {
    id: "oasis",
    name: "Oasis",
    description: "Solid green photo rail",
    layout: "sidebar",
    sidebarSide: "left",
    accent: "#1D6A5B",
    headingStyle: "marker",
    density: "relaxed",
    fontDisplay: "sans",
    showAvatar: true,
    sidebarStyle: "solid",
  },
  {
    id: "deccan",
    name: "Deccan",
    description: "Plum title bands",
    layout: "single",
    accent: "#6B3558",
    headerColor: "#2D2433",
    headingStyle: "band",
    density: "compact",
    fontDisplay: "sans",
  },
];

/** Whether a photo is expected: "leave-out" where including one is unusual
 * or discouraged, "optional" where it's common but not required. */
export type PhotoAdvice = "leave-out" | "optional";

export interface CountryRegion {
  id: string;
  label: string;
  /** Anchor on /templates/by-country. */
  slug: string;
  pageLength: string;
  photo: PhotoAdvice;
  tips: string[];
  templateIds: string[];
  /** Every orderable section (SECTION_ORDER), with the region's usual
   * leaders first. Summary is pinned above all sections, so it isn't here. */
  sectionOrder: SectionKey[];
}

/** `first`, then every other orderable section in its default order. */
function leadWith(first: SectionKey[]): SectionKey[] {
  return [...first, ...SECTION_ORDER.filter((key) => !first.includes(key))];
}

export const COUNTRY_REGIONS: CountryRegion[] = [
  {
    id: "us-ca",
    label: "USA & Canada",
    slug: "usa-canada",
    pageLength: "1 page, 2 if senior",
    photo: "leave-out",
    tips: [
      "Use numbers to show results: revenue, users, time saved.",
      "Leave out date of birth and marital status.",
    ],
    templateIds: ["hudson", "ridgeline"],
    sectionOrder: leadWith(["experience", "keyAchievements", "projects"]),
  },
  {
    id: "uk-ie",
    label: "UK & Ireland",
    slug: "uk-ireland",
    pageLength: "Up to 2 pages",
    photo: "leave-out",
    tips: ["Open with a short profile of a few lines.", "Use British spelling (organise, programme, CV)."],
    templateIds: ["thornbury", "kestrel"],
    sectionOrder: leadWith(["keyAchievements", "experience"]),
  },
  {
    id: "dach",
    label: "Germany, Austria & Switzerland",
    slug: "germany-austria-switzerland",
    pageLength: "About 2 pages",
    photo: "optional",
    tips: [
      "Give exact dates (month and year) for every role.",
      "Explain gaps rather than leaving them blank.",
      "State your German level, for example B2 or C1.",
    ],
    templateIds: ["linden", "isar"],
    sectionOrder: leadWith(["experience", "education", "certifications"]),
  },
  {
    id: "nl-nordics",
    label: "Netherlands & Nordics",
    slug: "netherlands-nordics",
    pageLength: "1–2 pages",
    photo: "optional",
    tips: ["Keep the wording plain and direct.", "Name the tools you used in each job."],
    templateIds: ["fjord", "polder"],
    sectionOrder: leadWith(["experience", "projects", "skills"]),
  },
  {
    id: "pl-ee",
    label: "Poland & Eastern Europe",
    slug: "poland-eastern-europe",
    pageLength: "1–2 pages",
    photo: "optional",
    tips: [
      "For Poland, copy the RODO consent clause from the job ad into Additional.",
      "State your English level.",
    ],
    templateIds: ["vistula", "birch"],
    sectionOrder: leadWith(["skills", "experience"]),
  },
  {
    id: "fr",
    label: "France",
    slug: "france",
    pageLength: "1 page, 2 if experienced",
    photo: "optional",
    tips: ["Group your skills by theme.", "Give language levels on the A1–C2 scale."],
    templateIds: ["garonne", "lumen"],
    sectionOrder: leadWith(["experience", "projects", "education"]),
  },
  {
    id: "es-latam",
    label: "Spain & Latin America",
    slug: "spain-latin-america",
    pageLength: "1 page, 2 if experienced",
    photo: "optional",
    tips: ["A photo is more often expected in Latin America than in Spain."],
    templateIds: ["solana", "andes"],
    sectionOrder: leadWith(["experience", "education", "skills"]),
  },
  {
    id: "br",
    label: "Brazil",
    slug: "brazil",
    pageLength: "1–2 pages",
    photo: "leave-out",
    tips: ["Use the keywords from the job ad.", "Leave out your CPF, RG and marital status."],
    templateIds: ["cerrado", "ipe"],
    sectionOrder: leadWith(["experience", "skills"]),
  },
  {
    id: "jp",
    label: "Japan",
    slug: "japan",
    pageLength: "1–5 pages",
    photo: "optional",
    tips: [
      "These templates are for the work-history document (shokumu keirekisho).",
      "Employers may also ask for a separate rirekisho form.",
    ],
    templateIds: ["hinoki", "kasumi"],
    sectionOrder: leadWith(["experience", "projects", "skills"]),
  },
  {
    id: "me",
    label: "Middle East (UAE & Saudi Arabia)",
    slug: "middle-east",
    pageLength: "2 pages",
    photo: "optional",
    tips: ["Include your nationality and visa status.", "Give your notice period."],
    templateIds: ["dhow", "oasis"],
    sectionOrder: leadWith(["keyAchievements", "experience"]),
  },
  {
    id: "in",
    label: "India",
    slug: "india",
    pageLength: "1–2 pages",
    photo: "leave-out",
    tips: ["Give your notice period.", "Use the keywords recruiters search on Naukri and LinkedIn."],
    templateIds: ["banyan", "deccan"],
    sectionOrder: leadWith(["skills", "experience"]),
  },
];

export function photoAdviceLabel(photo: PhotoAdvice): string {
  return photo === "optional" ? "Photo optional" : "Leave the photo out";
}

/** The region a country template belongs to; null for the other templates. */
export function regionForTemplate(id: string): CountryRegion | null {
  return COUNTRY_REGIONS.find((region) => region.templateIds.includes(id)) ?? null;
}
