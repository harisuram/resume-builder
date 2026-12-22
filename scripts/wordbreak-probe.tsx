/**
 * Word-break probe: renders one sentence in a 200pt-wide <Text> several
 * ways with the real @react-pdf renderer, then prints the lines pdfjs-dist
 * reads back. Shows whether a mid-word break comes from the hyphenation
 * callback, the Inter font files, or the text the templates feed in.
 *
 *   npm run probe:wordbreak
 */
import path from "node:path";
// jiti compiles JSX in classic mode, so React must be in scope.
import React from "react";
import { Document, Font, Page, Text, renderToBuffer } from "@react-pdf/renderer";
import { PDF_SANS, PDF_SERIF, registerPdfFonts } from "@/components/pdf/fonts";
import { pdfText } from "@/components/pdf/pdfText";

const SENTENCE = "Strong in state management and unit testing of builds per page review with React APIs RBAC";
const FONT_DIR = path.join(process.cwd(), "public/fonts/pdf");

type Variant = { name: string; family: string; text: string; setup?: () => void };

const appHyphenation = () => Font.registerHyphenationCallback((word) => [word]);

const VARIANTS: Variant[] = [
  { name: "a) Inter, app setup", family: PDF_SANS, text: SENTENCE },
  { name: "b) Laureate serif (Source Serif 4), app setup", family: PDF_SERIF, text: SENTENCE },
  { name: "c) Inter + registerHyphenationCallback(w => [w])", family: PDF_SANS, text: SENTENCE, setup: appHyphenation },
  { name: "d) Inter from the static TTF, registered directly", family: "InterStaticProbe", text: SENTENCE },
  { name: "e) Helvetica (built-in), app setup", family: "Helvetica", text: SENTENCE },
  { name: "f) Inter, text through the templates' pdfText()", family: PDF_SANS, text: pdfText(SENTENCE) },
  // Controls: what each suspected failure looks like when it does happen.
  { name: "g) control: Inter, NO hyphenation callback (textkit default)", family: PDF_SANS, text: SENTENCE, setup: () => Font.registerHyphenationCallback(null as never) },
  { name: "h) control: Inter, spaces replaced by U+00A0", family: PDF_SANS, text: SENTENCE.replace(/ /g, "\u00A0"), setup: appHyphenation },
  { name: "i) control: Inter, Cyrillic look-alikes inside words, not cleaned", family: PDF_SANS, text: SENTENCE.replace(/a/g, "\u0430") },
];

async function linesOf(buffer: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
  const page = await doc.getPage(1);
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const item of (await page.getTextContent()).items as { str: string; transform: number[] }[]) {
    if (!item.str) continue;
    const y = Math.round(item.transform[5]);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y)!.push({ x: item.transform[4], s: item.str });
  }
  await doc.destroy();
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, items]) => items.sort((p, q) => p.x - q.x).map((i) => i.s).join(""));
}

async function main() {
  registerPdfFonts(FONT_DIR);
  Font.register({ family: "InterStaticProbe", src: path.join(FONT_DIR, "inter-400.ttf") });
  for (const variant of VARIANTS) {
    appHyphenation(); // every variant starts from the app's setup
    variant.setup?.();
    const buffer = await renderToBuffer(
      <Document>
        <Page size="A4" style={{ padding: 40 }}>
          <Text style={{ width: 200, fontFamily: variant.family, fontSize: 9 }}>{variant.text}</Text>
        </Page>
      </Document>,
    );
    console.log(`\n${variant.name}`);
    for (const line of await linesOf(buffer)) console.log(`  | ${line.replace(/\u00A0/g, "·").replace(/[\u0400-\u04ff]/g, (c) => `[${c}]`)}`);
  }
  appHyphenation();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
