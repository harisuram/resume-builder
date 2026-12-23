/**
 * The country templates in a real browser, one per region (the first template
 * each region lists): the full ~10-page sample with a long name, with and
 * without a photo, with automatic page breaks checked for stranded headings against Atlas. The preview
 * must be the same drawing as the download in each case, and the photo must
 * be drawn only when it isn't skipped. Then the matching cover letter
 * downloads in that template, the builder's suggested section order applies
 * and undoes, and /templates/by-country fits a phone in both themes.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { COUNTRY_REGIONS } from "@/components/templates/shared/countryTemplates";
import { getTheme } from "@/components/templates/shared/theme";
import { TOUR_DISMISSED_KEY } from "@/lib/builderTour";
import { emptyCoverLetter } from "@/lib/coverLetter";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import type { ResumeData } from "@/lib/types";
import { makeLongResume } from "./fixtures/longResume";
import { downloadedPdf, fingerprint, firstDifference, openBuilder, previewPdf } from "./helpers/pdfIdentity";

const LONG_NAME = "Maximiliana Alessandra Wolkenstein-Oberhausen von Liechtenberg";
const CASES = COUNTRY_REGIONS.map((region) => ({ region, id: region.templateIds[0] }));

type PdfjsModule = typeof import("pdfjs-dist");
async function pdfjs(): Promise<PdfjsModule> {
  return (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfjsModule;
}

interface Run {
  page: number;
  /** Distance from the top of the page, as a share of its height. */
  fromTop: number;
  text: string;
}

async function readPdf(bytes: Uint8Array): Promise<{ runs: Run[]; images: number; pages: number }> {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: false }).promise;
  const imageOps = new Set([lib.OPS.paintImageXObject, lib.OPS.paintInlineImageXObject, lib.OPS.paintImageMaskXObject]);
  const runs: Run[] = [];
  let images = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { height } = page.getViewport({ scale: 1 });
    for (const item of (await page.getTextContent()).items) {
      if ("str" in item && item.str.trim()) runs.push({ page: n, fromTop: (height - item.transform[5]) / height, text: item.str });
    }
    images += (await page.getOperatorList()).fnArray.filter((fn) => imageOps.has(fn)).length;
  }
  const pages = doc.numPages;
  await doc.destroy();
  return { runs, images, pages };
}

function longResume(id: string, patch: Partial<ResumeData> = {}): ResumeData {
  const data = makeLongResume(id);
  // The shared fixture's part-time entries end before they start, which the
  // Download button refuses ("Fix the end date in Part-time work"). End each
  // in the month it starts so this spec can download.
  const partTime = data.sections.partTime?.map((entry) => ({ ...entry, endDate: entry.startDate }));
  return {
    ...data,
    basicInfo: { ...data.basicInfo, name: LONG_NAME },
    sections: { ...data.sections, partTime },
    ...patch,
  };
}

/** Opens the builder on `data` and returns the downloaded PDF, after holding
 * it to the preview's PDF drawing for drawing. */
async function previewAndDownload(page: Page, data: ResumeData) {
  await openBuilder(page, data);
  const preview = await previewPdf(page);
  // Download PDF lives on the export step.
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const saved = await downloadedPdf(page);
  expect(firstDifference(await fingerprint(preview.bytes), await fingerprint(saved))).toBeNull();
  return readPdf(saved);
}

/** Lower-case with spacing removed: band and tracked headings are drawn
 * letter by letter ("S K I L L S"). */
function squash(text: string) {
  return text.replace(/\s+/g, "").toLowerCase();
}

const HEADINGS = new Set(["keyachievements", "experience", "internships", "projects", "education", "skills", "certifications", "patents", "languages"]);

/** Section headings that are the last text on their page. */
function stranded(runs: Run[]) {
  return runs.filter(
    (run, i) => HEADINGS.has(squash(run.text)) && !runs.slice(i + 1).some((r) => r.page === run.page && r.fromTop > run.fromTop),
  );
}

function joined(runs: Run[]) {
  return runs.map((r) => r.text).join(" ").replace(/\s+/g, " ");
}

for (const { region, id } of CASES) {
  const name = getTheme(id).name;

  test.describe(`${region.label}: ${name} — ${id}`, () => {
    test("long name with a photo: preview is the download, photo drawn", async ({ page }) => {
      const pdf = await previewAndDownload(page, longResume(id));
      expect(pdf.pages).toBeGreaterThan(1);
      // The name may wrap, and a word too long for its column is drawn in
      // pieces (components/pdf/WrapText.tsx), so compare without spacing.
      const text = squash(joined(pdf.runs));
      for (const word of LONG_NAME.split(" ")) expect(text).toContain(squash(word));
      expect(pdf.images).toBeGreaterThan(0);
    });

    test("photo skipped: preview is the download, no photo drawn", async ({ page }) => {
      const data = longResume(id);
      const pdf = await previewAndDownload(page, { ...data, sectionStatus: { ...data.sectionStatus, photo: "skipped" } });
      expect(pdf.images).toBe(0);
    });

    // Forced section breaks were removed (lib/resume.ts hasForcedPageBreak),
    // so pagination is automatic. The engine can still leave a heading as the
    // last line of a page (Atlas does with Skills on this sample), so hold
    // each country template to Atlas on the same content: never worse.
    test("page breaks strand no more section headings than Atlas does", async ({ page }) => {
      const pdf = await previewAndDownload(page, longResume(id));
      expect(pdf.pages).toBeGreaterThan(1);
      await openBuilder(page, longResume("atlas"));
      const atlas = await readPdf((await previewPdf(page)).bytes);
      expect(stranded(pdf.runs).length).toBeLessThanOrEqual(stranded(atlas.runs).length);
    });

    test("the matching cover letter downloads in this template", async ({ page }) => {
      const resume = longResume(id);
      const letter = {
        ...emptyCoverLetter(),
        company: "Northwind",
        position: "Staff Engineer",
        recipientName: "Dana Rivera",
        greeting: "Dear Dana Rivera,",
        closing: "Thank you for your time.",
      };
      letter.paragraphs = letter.paragraphs.map((p, i) => ({ ...p, text: `Paragraph ${i + 1} for ${region.label}.` }));
      await page.addInitScript(
        ([resumeJson, letterJson, tourKey]) => {
          window.localStorage.setItem("resumeData", resumeJson);
          window.localStorage.setItem("coverLetterData", letterJson);
          window.localStorage.setItem(tourKey, "1");
        },
        [JSON.stringify(resume), JSON.stringify(letter), TOUR_DISMISSED_KEY] as const,
      );
      await page.goto("/cover-letter/builder");
      await page.getByRole("navigation", { name: "Cover letter sections" }).getByRole("button", { name: /download/i }).click();
      await expect(page.getByText("Matches your resume’s template.")).toBeVisible();
      await expect(page.getByTestId("pdf-engine-preview").getByRole("status")).toHaveText(/^\d+ pages?$/, { timeout: 60_000 });
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
      const pdf = await readPdf(new Uint8Array(await readFile((await file.path())!)));
      const text = joined(pdf.runs);
      for (const word of LONG_NAME.split(" ")) expect(squash(text)).toContain(squash(word));
      expect(text).toContain("Dear Dana Rivera,");
      expect(text).toContain(`Paragraph 1 for ${region.label}.`);
      expect(text).toContain("Thank you for your time.");
    });
  });
}

test("the suggested section order applies on click and undoes", async ({ page }) => {
  const region = COUNTRY_REGIONS.find((r) => r.id === "in")!;
  await openBuilder(page, longResume("deccan"));
  const before = await readPdf((await previewPdf(page)).bytes);
  const at = (runs: Run[], re: RegExp) => runs.findIndex((r) => re.test(squash(r.text)));
  expect(at(before.runs, /^experience$/i)).toBeLessThan(at(before.runs, /^skills$/i));

  await page.getByRole("button", { name: `Use suggested section order for ${region.label}` }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Sections reordered for India." }).first()).toBeVisible();
  await expect
    .poll(async () => {
      const runs = (await readPdf((await previewPdf(page)).bytes)).runs;
      return at(runs, /^skills$/i) < at(runs, /^experience$/i);
    }, { timeout: 60_000 })
    .toBe(true);
  const saved = await page.evaluate(() => JSON.parse(window.localStorage.getItem("resumeData")!).sectionOrder);
  expect(saved).toEqual(region.sectionOrder);

  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect
    .poll(async () => {
      const runs = (await readPdf((await previewPdf(page)).bytes)).runs;
      return at(runs, /^experience$/i) < at(runs, /^skills$/i);
    }, { timeout: 60_000 })
    .toBe(true);
  // Every section's text is still there after the round trip.
  const after = await readPdf((await previewPdf(page)).bytes);
  expect(joined(after.runs).length).toBe(joined(before.runs).length);
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`/templates/by-country fits ${width}px in the ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [THEME_STORAGE_KEY, theme] as const);
      await page.goto("/templates/by-country");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { level: 1, name: "Resume templates by country" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      for (const region of COUNTRY_REGIONS) await expect(page.locator(`#${region.slug}`)).toBeAttached();
      await page.getByRole("navigation", { name: "Regions" }).getByRole("link", { name: "Japan" }).click();
      await expect(page).toHaveURL(/#japan$/);
      await expect(page.getByRole("heading", { level: 2, name: "Japan" })).toBeInViewport();
      if (process.env.COUNTRY_SHOTS) await page.screenshot({ path: `${process.env.COUNTRY_SHOTS}/by-country-${theme}-${width}.png` });
    });
  }
}
