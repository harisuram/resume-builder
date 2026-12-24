/**
 * Renders Tessera resumes to real PDFs with react-pdf (the engine the
 * Download button uses), rasterizes every page with pdf.js and checks the
 * white section cards on the page ground:
 *
 *  - every piece of a card on a page holds text: a card whose heading moved
 *    to the next page used to leave its top padding behind as an empty
 *    white card;
 *  - every piece has the card's padding above its first line and below its
 *    last: a card continued on a new page used to start with its text
 *    against its top edge.
 *
 * Run by e2e/tessera-cards.spec.ts in a child process (react-pdf is
 * ESM-only, which Playwright's loader can't require):
 *
 *   JITI_JSX=1 JITI_ALIAS='{"@":"<repo>"}' npx jiti e2e/helpers/tesseraCardsAudit.ts
 */
import path from "node:path";
import { createElement } from "react";
import { createCanvas } from "@napi-rs/canvas";
import { SAMPLE_RESUME } from "@/lib/sampleResume";
import type { ResumeData } from "@/lib/types";

export interface TesseraCase {
  name: string;
  pages: number;
  /** Card pieces found, over all pages. */
  pieces: number;
  problems: string[];
}

const PAGE_H = 841.89;
/** A point inside every card's left padding (cards start 24px = 18pt in). */
const PROBE_X = 24;
/** The card padding is 18px (13.5pt); allow for where a line's ink starts. */
const MIN_PAD = 10;

const BULLETS = [
  "Led the migration of the payments ledger to an event-sourced design, cutting reconciliation time from hours to minutes across four regions.",
  "Mentored six engineers and ran the weekly design review.",
  "Cut cloud spend by 31% by right-sizing clusters and moving batch jobs to spot capacity.",
];

/** `roles` roles of three bullets; `shift` pads the summary so the page
 * break falls somewhere else. */
function resume(roles: number, shift: number): ResumeData {
  const data = structuredClone(SAMPLE_RESUME);
  const exp = data.sections.experience ?? [];
  data.sections.experience = Array.from({ length: roles }, (_, i) => ({
    ...exp[i % exp.length],
    role: `Role ${i + 1}`,
    bullets: BULLETS,
  }));
  data.sections.summary = (data.sections.summary ?? "") + " Extra context.".repeat(shift * 3);
  return { ...data, templateId: "tessera" };
}

interface Line {
  top: number;
  bottom: number;
}

async function audit(name: string, data: ResumeData): Promise<TesseraCase> {
  const { renderToBuffer } = await import("@react-pdf/renderer");
  const { ResumePdfDocument } = await import("@/components/pdf/ResumePdfDocument");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const buf = await renderToBuffer(createElement(ResumePdfDocument, { data }) as Parameters<typeof renderToBuffer>[0]);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise;
  const problems: string[] = [];
  let pieces = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = createCanvas(viewport.width, viewport.height);
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport }).promise;
    const column = ctx.getImageData(PROBE_X * 2, 0, 1, viewport.height).data;
    const white = (row: number) => column[row * 4] > 250 && column[row * 4 + 1] > 250 && column[row * 4 + 2] > 250;

    const lines: Line[] = [];
    for (const item of (await page.getTextContent()).items as { str?: string; transform: number[] }[]) {
      if (!item.str?.trim()) continue;
      const size = Math.abs(item.transform[3]);
      const base = PAGE_H - item.transform[5];
      lines.push({ top: base - size * 0.75, bottom: base + size * 0.2 });
    }

    // Runs of white down the probe column: the card pieces on this page.
    for (let row = 0; row < viewport.height; row++) {
      if (!white(row)) continue;
      const start = row;
      while (row < viewport.height && white(row)) row++;
      const top = start / 2;
      const bottom = row / 2;
      if (bottom - top < 4) continue;
      pieces++;
      const inside = lines.filter((line) => line.top >= top - 1 && line.bottom <= bottom + 1);
      const where = `page ${n}, card ${top.toFixed(0)}–${bottom.toFixed(0)}pt`;
      if (inside.length === 0) {
        problems.push(`${where}: an empty card`);
        continue;
      }
      const above = Math.min(...inside.map((line) => line.top)) - top;
      const below = bottom - Math.max(...inside.map((line) => line.bottom));
      if (above < MIN_PAD) problems.push(`${where}: text ${above.toFixed(1)}pt below the card's top edge`);
      if (below < MIN_PAD) problems.push(`${where}: text ${below.toFixed(1)}pt above the card's bottom edge`);
    }
  }
  const pages = doc.numPages;
  await doc.destroy();
  return { name, pages, pieces, problems };
}

(async () => {
  // react-pdf's JSX runtime is classic in this toolchain.
  (globalThis as { React?: unknown }).React ??= await import("react");
  const { registerPdfFonts } = await import("@/components/pdf/fonts");
  registerPdfFonts(path.join(process.cwd(), "public/fonts/pdf"));
  const results: TesseraCase[] = [];
  // Four roles: the page break falls between cards and at their headings.
  for (let shift = 0; shift <= 10; shift++) results.push(await audit(`4 roles, summary +${shift}`, resume(4, shift)));
  // Nine roles: Experience is longer than what's left of the page and splits.
  for (const shift of [0, 3, 6]) results.push(await audit(`9 roles, summary +${shift}`, resume(9, shift)));
  process.stdout.write(`\n@@AUDIT@@${JSON.stringify(results)}\n`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
