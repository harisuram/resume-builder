import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { TEMPLATES } from "@/components/templates/shared/theme";
import type { RoundTripResult } from "./helpers/pdfRoundTripAudit";

/**
 * The PDF drew contact text in pieces ("jose." "test@" "example." "com"), so
 * importing our own PDF gave back "jose. test@ example. com". Now an email or
 * URL that fits a line is one run of text, and the importer joins pieces that
 * touch and repairs spaces inside addresses.
 *
 * Every layout is rendered in Node with real fonts, read back with pdf.js and
 * parsed with the importer (helpers/pdfRoundTripAudit.ts): once with contact
 * values that fit a line, once with an email too long for narrow columns.
 */

const run = promisify(execFile);

test("every layout's PDF imports back with the same contact details", async () => {
  test.setTimeout(600_000);
  const { stdout } = await run("npx", ["jiti", "e2e/helpers/pdfRoundTripAudit.ts"], {
    env: { ...process.env, JITI_JSX: "1", JITI_ALIAS: JSON.stringify({ "@": process.cwd() }) },
    maxBuffer: 16 * 1024 * 1024,
  });
  const results = JSON.parse(stdout.slice(stdout.lastIndexOf("@@AUDIT@@") + "@@AUDIT@@".length)) as RoundTripResult[];
  expect(results.map((r) => r.id).sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
  expect(results.flatMap((r) => r.problems.map((p) => `${r.id}: ${p}`))).toEqual([]);
});
