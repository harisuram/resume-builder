import { ROLE_CATALOG } from "./catalogs";
import {
  BULLET_FAMILY_LABELS,
  bulletFamilyFor,
  libraryBulletSuggestions,
  loadBulletFamily,
  pickBullets,
  type BulletFamilyKey,
} from "./bulletSuggestions";
import { MAX_BULLET_LEN } from "./aiTasks";
import pharmacyPoints from "./bulletLibrary/pharmacy";

const FAMILIES = Object.keys(BULLET_FAMILY_LABELS) as BulletFamilyKey[];

/** Standard names that legitimately carry digits; any other number has to be
 * a placeholder like [X] or [N] for the user to fill in. */
const NAMED_WITH_DIGITS =
  /\b(ISO(\/IEC)? \d{4,5}(:\d{4})?|SOC [12]|Microsoft 365|Office 365|ITIL 4|Section 508|OSHA (10|30)|401\(k\)|5S|HL7|ICD-10|IFRS \d+|Ind AS \d+|NIST 800-\d+|WCAG 2\.\d|HTML5|CSS3|S3|EC2|B2B|B2C|3D|2D|24\/7|360-degree|Tier [123]|Level [123]|L[123]|Web3|Windows 1[01]|IPv[46]|802\.1X|5G|4G|COVID-19|K-12|1:1|W-2|1099|Form \d{3,4})(?![\w(])/g;

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

describe("bullet library content", () => {
  it.each(FAMILIES)("%s has 100 distinct, usable points", async (key) => {
    const points = await loadBulletFamily(key);
    expect(points).toHaveLength(100);
    expect(new Set(points.map(normalize)).size).toBe(100);
    for (const point of points) {
      expect(point).toBe(point.trim());
      expect(point.length).toBeGreaterThan(0);
      expect(point.length).toBeLessThanOrEqual(MAX_BULLET_LEN);
      expect(point).toMatch(/^[A-Z]/);
      expect(point).not.toMatch(/[.;:!]$/);
      expect(point.replace(/\bUS\b/g, "")).not.toMatch(/\b(I|me|my|we|our|us)\b/i);
    }
  });

  it.each(FAMILIES)("%s never states a number the user didn't give", async (key) => {
    for (const point of await loadBulletFamily(key)) {
      const outsidePlaceholders = point.replace(/\$?\[[^\]]+\](%|x\b)?/g, "").replace(NAMED_WITH_DIGITS, "");
      expect({ point, digits: /\d/.test(outsidePlaceholders) }).toEqual({ point, digits: false });
      expect({ point, money: /[%$₹€£]/.test(outsidePlaceholders) }).toEqual({ point, money: false });
    }
  });

  it("gives every family a label and its own file", async () => {
    for (const key of FAMILIES) {
      expect(BULLET_FAMILY_LABELS[key].length).toBeGreaterThan(0);
      await expect(loadBulletFamily(key)).resolves.toEqual(expect.any(Array));
    }
  });
});

describe("pickBullets", () => {
  const all = Array.from({ length: 100 }, (_, i) => `Point ${i}`);

  it("picks 20 different points from the family", () => {
    const picked = pickBullets(all, new Set());
    expect(picked).toHaveLength(20);
    expect(new Set(picked).size).toBe(20);
    expect(picked.every((point) => all.includes(point))).toBe(true);
  });

  it("shows all 100 once before repeating any", () => {
    const seen = new Set<string>();
    const rounds = Array.from({ length: 5 }, () => pickBullets(all, seen));
    expect(new Set(rounds.flat()).size).toBe(100);
  });

  it("starts over after every point has been shown", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) pickBullets(all, seen);
    const next = pickBullets(all, seen);
    expect(next).toHaveLength(20);
    expect(new Set(next).size).toBe(20);
  });

  it("finishes the unseen points first when fewer than 20 are left", () => {
    const seen = new Set(all.slice(0, 90));
    const picked = pickBullets(all, seen);
    expect(picked).toHaveLength(20);
    expect(all.slice(90).every((point) => picked.includes(point))).toBe(true);
    expect(new Set(picked).size).toBe(20);
  });

  it("isn't always the same order", () => {
    const orders = new Set(Array.from({ length: 5 }, () => pickBullets(all, new Set()).join("|")));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("uses the random source it's given", () => {
    const first = pickBullets(all, new Set(), 20, () => 0.5);
    const again = pickBullets(all, new Set(), 20, () => 0.5);
    expect(again).toEqual(first);
  });
});

describe("libraryBulletSuggestions", () => {
  it("returns 20 of the role's family points", async () => {
    const bullets = await libraryBulletSuggestions("Pharmacist", new Set());
    expect(bullets).toHaveLength(20);
    expect(bullets.every((point) => pharmacyPoints.includes(point))).toBe(true);
  });
});

describe("bulletFamilyFor", () => {
  it.each([
    ["Software Engineer", "software"],
    ["Salesforce Developer", "software"],
    ["Sales Engineer", "sales"],
    ["Security Guard", "public"],
    ["Penetration Tester", "security"],
    ["Interior Designer", "architecture"],
    ["Game Designer", "design"],
    ["Community Manager", "marketing"],
    ["Credit Analyst", "banking"],
    ["Equity Research Analyst", "banking"],
    ["Data Entry Operator", "operations"],
    ["General Laborer", "trades"],
    ["Loss Prevention Officer", "retail"],
    ["Clinical Pharmacist", "pharmacy"],
    ["Registered Nurse", "nursing"],
    ["Massage Therapist", "services"],
    ["Personal Trainer", "education"],
    ["Air Traffic Controller", "logistics"],
    ["Chef", "hospitality"],
    ["Welder", "trades"],
  ])("maps %s to %s", (role, family) => {
    expect(bulletFamilyFor(role)).toBe(family);
  });

  it("puts interns in their field when the title names one", () => {
    expect(bulletFamilyFor("Software Engineer Intern")).toBe("software");
    expect(bulletFamilyFor("Pharmacy Intern")).toBe("pharmacy");
    expect(bulletFamilyFor("Design Intern")).toBe("design");
    expect(bulletFamilyFor("Intern")).toBe("intern");
    expect(bulletFamilyFor("Internal Auditor")).toBe("finance");
  });

  it("falls back to general points for blank or unknown titles", () => {
    expect(bulletFamilyFor("")).toBe("general");
    expect(bulletFamilyFor("Wizard of Light")).toBe("general");
  });

  it("gives almost every catalog role a specific family", () => {
    const general = ROLE_CATALOG.filter((role) => bulletFamilyFor(role) === "general");
    expect(general.length).toBeLessThanOrEqual(10);
  });
});
