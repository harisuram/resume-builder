/**
 * Long contact details and long names wrap inside their column in the HTML
 * templates (the gallery preview and thumbnails draw these). For every
 * template, the preview dialog's sheet gets a long email, LinkedIn URL and
 * name put in place of the sample's, and each must stay inside its column:
 * the sidebar rail, the labeled layout's contact grid cell, or the sheet.
 * The PDF side of the same rule is covered in components/pdf/WrapText.test.tsx
 * and the real-PDF check in e2e/pdf-long-text-and-breaks.spec.ts.
 */
import { expect, test, type Page } from "@playwright/test";
import { TEMPLATES } from "@/components/templates/shared/theme";
import { SAMPLE_RESUME } from "@/lib/sampleResume";

const LONG = {
  email: "venkata.satyanarayana.harideep@longcompanyexample.com",
  linkedin: "linkedin.com/in/alexandra-montgomery-3b41a5127",
  name: "Venkatasatyanarayanamurthy Montgomery-Whitfield",
};

/** Swaps the sample's text for the long values and reports any that end past
 * the edge of the box they have to stay in. */
async function overflowing(page: Page): Promise<string[]> {
  return page.getByRole("dialog").locator("[data-sample-resume]").evaluate(
    (sheet, { long, sample }) => {
      const swaps: Record<string, string> = {
        [sample.email]: long.email,
        [sample.linkedin]: long.linkedin,
      };
      const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      const touched: Text[] = [];
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        const value = node.data.trim();
        if (swaps[value]) {
          node.data = swaps[value];
          touched.push(node);
        }
      }
      const problems: string[] = [];
      if (touched.length < 2) problems.push(`only ${touched.length} of the email and LinkedIn URL found to replace`);
      // The name: the text node that ends with the sample person's surname
      // (Horizon sets that surname apart in an <em>, Kernel follows the name
      // with a cursor, so it isn't always a whole element's text).
      const nameWalker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      const names: Text[] = [];
      for (let node = nameWalker.nextNode() as Text | null; node; node = nameWalker.nextNode() as Text | null) {
        if (/Montgomery-Whitfield\s*$/.test(node.data)) names.push(node);
      }
      if (names.length === 0) problems.push("no name found to replace");
      for (const node of names) {
        node.data = long.name;
        touched.push(node);
      }

      for (const textNode of touched) {
        const el = textNode.parentElement!;
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const right = Math.max(...Array.from(range.getClientRects()).map((r) => r.right));
        const bounds = [
          el.closest("[data-resume-column]"),
          // A contact item: its own row or grid cell, so it can't run into
          // the next cell either.
          el.parentElement?.closest("span.flex, li"),
          sheet,
        ].filter(Boolean) as HTMLElement[];
        for (const box of bounds) {
          const edge = box.getBoundingClientRect().right;
          if (right > edge + 0.5) {
            problems.push(`"${textNode.data.slice(0, 32)}" ends ${Math.round(right - edge)}px past ${box.getAttribute("data-resume-column") ?? box.tagName.toLowerCase()}`);
            break;
          }
        }
      }
      return problems;
    },
    { long: LONG, sample: { email: SAMPLE_RESUME.basicInfo.email, linkedin: SAMPLE_RESUME.basicInfo.links.linkedin! } },
  );
}

test("long email, LinkedIn URL and name stay inside their column in every template", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/templates");
  const failures: string[] = [];
  for (const theme of TEMPLATES) {
    await page.getByRole("button", { name: `Preview ${theme.name} layout` }).click();
    await page.getByRole("dialog").locator("[data-sample-resume]").waitFor();
    const problems = await overflowing(page);
    if (problems.length) failures.push(`${theme.id}: ${problems.join("; ")}`);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
  }
  expect(failures).toEqual([]);
});
