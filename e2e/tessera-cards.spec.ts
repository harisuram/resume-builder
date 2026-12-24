import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { TesseraCase } from "./helpers/tesseraCardsAudit";

/**
 * Tessera sets every section on a white card. At a page break, a card whose
 * heading and first item didn't fit left its top padding behind as an empty
 * white card at the foot of the page, and the card on the next page started
 * with its heading against its top edge. Now the whole card moves, and a
 * card long enough to split keeps its padding on both pages.
 *
 * Real PDFs, rendered in Node and rasterized (helpers/tesseraCardsAudit.ts):
 * the break is moved through the resume by lengthening the summary, and a
 * nine-role Experience card splits across pages. No browser.
 */

const run = promisify(execFile);

test("Tessera moves whole cards and pads split ones on both pages", async () => {
  test.setTimeout(180_000);
  const { stdout } = await run("npx", ["jiti", "e2e/helpers/tesseraCardsAudit.ts"], {
    env: { ...process.env, JITI_JSX: "1", JITI_ALIAS: JSON.stringify({ "@": process.cwd() }) },
    maxBuffer: 16 * 1024 * 1024,
  });
  const cases = JSON.parse(stdout.slice(stdout.lastIndexOf("@@AUDIT@@") + "@@AUDIT@@".length)) as TesseraCase[];
  expect(cases.length).toBeGreaterThan(10);
  // The cases really do break pages, and the probe really found the cards.
  for (const c of cases) {
    expect(c.pages, c.name).toBeGreaterThan(1);
    expect(c.pieces, c.name).toBeGreaterThan(10);
  }
  // Nine roles split the Experience card: one more piece than sections.
  const split = cases.filter((c) => c.name.startsWith("9 roles"));
  expect(split.every((c) => c.pieces > cases[0].pieces)).toBe(true);
  expect(cases.flatMap((c) => c.problems.map((p) => `${c.name}: ${p}`))).toEqual([]);
});
