import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { TEMPLATES } from "@/components/templates/shared/theme";
import type { AuditResult } from "./helpers/pdfLongTextAudit";

/**
 * Real PDFs for every template, with a two-page resume that has a long email
 * (venkata.satyanarayana.harideep@longcompanyexample.com), a long LinkedIn
 * URL and a long name, rendered at several summary lengths so the page break
 * falls at a different place each time. Checks that:
 *
 *  - long text wraps inside its column: nothing runs past the page edge or
 *    the sidebar rail, no lines are drawn over each other, nothing is cut off;
 *  - a section title, role, project or school title never ends a page with
 *    what it heads on the next;
 *  - no page is blank.
 *
 * The rendering runs in Node (see helpers/pdfLongTextAudit.ts); no browser.
 * The HTML side of long-text wrapping is e2e/long-contact-wrap.spec.ts.
 */

const run = promisify(execFile);

test.describe.configure({ mode: "parallel" });

for (const { id } of TEMPLATES) {
  test(`${id}: long text wraps in its column and titles stay with what follows`, async () => {
    const { stdout } = await run("npx", ["jiti", "e2e/helpers/pdfLongTextAudit.ts", id], {
      env: { ...process.env, JITI_JSX: "1", JITI_ALIAS: JSON.stringify({ "@": process.cwd() }) },
      maxBuffer: 16 * 1024 * 1024,
    });
    const [result] = JSON.parse(stdout.slice(stdout.lastIndexOf("@@AUDIT@@") + "@@AUDIT@@".length)) as AuditResult[];
    expect(result.twoPages, "the test resume runs past one page").toBe(true);
    expect(result.problems).toEqual([]);
  });
}
