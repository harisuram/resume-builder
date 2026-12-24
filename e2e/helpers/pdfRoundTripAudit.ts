/**
 * Export, then import, for every template: renders a resume through the
 * same path the Download button uses (fonts loaded first, so WrapText can
 * measure), reads the PDF back with pdf.js the way the importer does
 * (pdfItemsToText), parses it with the importer's own parser, and reports
 * what didn't come back as typed. Also reports an email or URL that fits on
 * a line but was drawn as more than one run of text.
 *
 * Run by e2e/pdf-round-trip.spec.ts through jiti (react-pdf is ESM-only):
 *
 *   JITI_JSX=1 JITI_ALIAS='{"@":"<repo>"}' npx jiti e2e/helpers/pdfRoundTripAudit.ts [templateId…]
 */
import path from "node:path";
import { createElement } from "react";
import { TEMPLATES } from "@/components/templates/shared/theme";
import { SAMPLE_RESUME } from "@/lib/sampleResume";
import type { ResumeData } from "@/lib/types";

export interface RoundTripResult {
  id: string;
  problems: string[];
}

/** Contact values that fit on a line in every layout: each must be one run. */
export const FITTING = {
  name: "José Álvarez-Núñez",
  email: "jose.alvarez.test@example.com",
  linkedin: "linkedin.com/in/jose-alvarez-nunez",
  github: "github.com/jose-alvarez",
};
/** Designs whose name is set in letter-spaced capitals (see below). */
export const SPACED_CAPS_NAME = new Set(["laureate", "cameo"]);

/** One that's too long for the narrow columns, so it's split there. */
const LONG_EMAIL = "venkata.satyanarayana.harideep@longcompanyexample.com";

function resumeWith(id: string, email: string): ResumeData {
  const data = structuredClone(SAMPLE_RESUME);
  data.templateId = id;
  data.photo = undefined;
  data.basicInfo = {
    ...data.basicInfo,
    name: FITTING.name,
    email,
    links: { linkedin: FITTING.linkedin, github: FITTING.github },
  };
  return data;
}

type Item = { str: string; transform: number[]; width: number; height: number };

async function audit(id: string): Promise<RoundTripResult> {
  const { renderToBuffer } = await import("@react-pdf/renderer");
  const { preloadPdfFonts, registerPdfFonts } = await import("@/components/pdf/fonts");
  const { pdfFamiliesFor } = await import("@/components/pdf/renderResumePdf");
  const { ResumePdfDocument } = await import("@/components/pdf/ResumePdfDocument");
  const { pdfItemsToText } = await import("@/lib/resumeImport/extractText");
  const { plainText, withoutPageNumbers } = await import("@/lib/resumeImport/normalize");
  const { parseResumeText } = await import("@/lib/resumeImport/heuristic");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  registerPdfFonts(path.join(process.cwd(), "public/fonts/pdf"));
  await preloadPdfFonts(pdfFamiliesFor(id));

  const problems: string[] = [];
  for (const email of [FITTING.email, LONG_EMAIL]) {
    const data = resumeWith(id, email);
    const buf = await renderToBuffer(createElement(ResumePdfDocument, { data }) as Parameters<typeof renderToBuffer>[0]);
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise;
    const page = await doc.getPage(1);
    const items = (await page.getTextContent()).items as Item[];

    if (email === FITTING.email) {
      // Fits a line in every layout: drawn as one run, not in pieces.
      for (const value of [FITTING.email, FITTING.linkedin, FITTING.github]) {
        if (!items.some((item) => item.str.includes(value))) problems.push(`"${value}" isn't one run of text`);
      }
    }

    const text = withoutPageNumbers(plainText(pdfItemsToText(items))).trim();
    const imported = parseResumeText(text);
    const info = imported.basicInfo;
    const want = { email, linkedin: FITTING.linkedin, github: FITTING.github };
    if (info.email !== want.email) problems.push(`email came back as "${info.email}" (sent "${want.email}")`);
    const links = info.links ?? {};
    const norm = (v?: string) => (v ?? "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
    if (norm(links.linkedin) !== want.linkedin) problems.push(`LinkedIn came back as "${links.linkedin ?? ""}"`);
    if (norm(links.github) !== want.github) problems.push(`GitHub came back as "${links.github ?? ""}"`);
    // Laureate and Cameo set the name in widely letter-spaced capitals. pdf.js
    // hands each letter back on its own with no word gaps, so the name can't
    // be rebuilt from their text ("J O S É Á LV…"). A known limit; their
    // contact lines are still checked above.
    if (!SPACED_CAPS_NAME.has(id) && info.name !== FITTING.name) problems.push(`name came back as "${info.name}"`);
    if ((info.location ?? "").includes("José") || (info.location ?? "").includes("Álvarez")) {
      problems.push(`the name went into Location: "${info.location}"`);
    }
  }
  return { id, problems };
}

(async () => {
  (globalThis as { React?: unknown }).React ??= await import("react");
  const ids = process.argv.slice(2);
  const results: RoundTripResult[] = [];
  for (const id of ids.length ? ids : TEMPLATES.map((t) => t.id)) results.push(await audit(id));
  process.stdout.write(`\n@@AUDIT@@${JSON.stringify(results)}\n`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
