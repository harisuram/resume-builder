import { unzipSync } from "fflate";

export const MAX_IMPORT_BYTES = 6 * 1024 * 1024;
/** `?import=1` on /builder: arrived from "Import my resume" on the home page. */
export function wantsImportPrompt(search: string): boolean {
  const value = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("import");
  return value !== null && value !== "0" && value !== "false";
}

export const ACCEPT_RESUME_FILES = ".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown";

export type ResumeFileKind = "pdf" | "docx" | "txt";

export class ResumeFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResumeFileError";
  }
}

export function classifyResumeFile(file: Pick<File, "name" | "type">): ResumeFileKind | "legacy-doc" | "unsupported" {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  if (name.endsWith(".doc") && !name.endsWith(".docx")) return "legacy-doc";
  if (name.endsWith(".pdf") || type === "application/pdf") return "pdf";
  if (
    name.endsWith(".docx") ||
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (name.endsWith(".txt") || name.endsWith(".md") || type.startsWith("text/")) return "txt";
  return "unsupported";
}

export function validateResumeFile(file: File): ResumeFileKind {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new ResumeFileError("That file is too large — try one under 6MB.");
  }
  const kind = classifyResumeFile(file);
  if (kind === "legacy-doc") {
    throw new ResumeFileError("This looks like an old .doc file. Save it as PDF or .docx and try again.");
  }
  if (kind === "unsupported") {
    throw new ResumeFileError("Use a PDF, Word (.docx), or text file.");
  }
  return kind;
}

export async function extractResumeText(file: File): Promise<string> {
  const kind = validateResumeFile(file);
  const bytes = await readFileBytes(file);
  if (kind === "txt") return new TextDecoder("utf-8").decode(bytes);
  if (kind === "docx") return extractDocxText(bytes);
  return extractPdfText(bytes);
}

function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new ResumeFileError("Couldn't read that file."));
    reader.readAsArrayBuffer(file);
  });
}

function extractDocxText(data: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new ResumeFileError("Couldn't read that Word file. Try exporting it as PDF.");
  }
  const decoder = new TextDecoder("utf-8");
  const parts: string[] = [];
  const names = Object.keys(files).sort((a, b) => {
    const score = (name: string) => (name.includes("header") ? 0 : name.includes("document") ? 1 : 2);
    return score(a) - score(b);
  });
  for (const name of names) {
    if (!/word\/(document|header\d*)\.xml$/i.test(name)) continue;
    parts.push(wordXmlToText(decoder.decode(files[name])));
  }
  const text = parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw new ResumeFileError("That Word file didn't contain readable text.");
  return text;
}

function wordXmlToText(xml: string): string {
  return xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/?>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:drawing[\s\S]*?<\/w:drawing>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type PdfTextItem = { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean };

async function extractPdfText(data: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const loadingTask = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  try {
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    const limit = Math.min(pdf.numPages, 8);
    for (let i = 1; i <= limit; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push(pdfItemsToText(content.items as PdfTextItem[]));
    }
    const text = pages.filter(Boolean).join("\n\n").trim();
    if (!text) {
      throw new ResumeFileError("Couldn't read text from that PDF. Try a text-based export instead of a scan.");
    }
    return text;
  } catch (err) {
    if (err instanceof ResumeFileError) throw err;
    throw new ResumeFileError("Couldn't read that PDF. Try another file or a Word/text export.");
  }
}

/** Rebuilds a page's text in reading order. A two-column page is read one
 * column at a time (full-width lines above the columns first) — joined line
 * by line across the page, a sidebar's "Skills" landed in the middle of the
 * experience entries and the import lost both. */
export function pdfItemsToText(items: PdfTextItem[]): string {
  const boxes = items
    .filter((item) => item?.str && item.str.trim())
    .map((item) => ({
      str: item.str as string,
      x: item.transform?.[4] ?? 0,
      y: Math.round((item.transform?.[5] ?? 0) * 2) / 2,
      w: item.width ?? 0,
      h: item.height || Math.abs(item.transform?.[3] ?? 0) || 10,
    }));
  const labeled = labelColumnText(boxes);
  if (labeled !== null) return labeled;
  const gutter = findColumnGutter(boxes);
  if (gutter === null) return repairSplitAddresses(boxesToLines(boxes));

  const sameLine = (a: number, b: number) => Math.abs(a - b) < 2.5;
  const crossingYs = boxes.filter((b) => b.x < gutter && b.x + b.w > gutter).map((b) => b.y);
  // The columns start at the first right-hand line no text crosses; anything
  // above that (name, contact line, a link wrapped under it) is the header.
  // When the right column carries the name (the largest type: a rail on the
  // right), the left column's first line marks the start instead — the
  // rail's own name and contact are read with the rail.
  const tallestOn = (right: boolean) =>
    Math.max(0, ...boxes.filter((b) => (b.x + b.w / 2 >= gutter) === right).map((b) => b.h));
  const nameOnRight = tallestOn(true) > tallestOn(false) + 2;
  const columnTop = Math.max(
    ...boxes
      .filter((b) => (nameOnRight ? b.x + b.w <= gutter : b.x >= gutter) && !crossingYs.some((y) => sameLine(y, b.y)))
      .map((b) => b.y),
  );
  const top = boxes.filter((b) => b.y > columnTop + 2.5);
  const rest = boxes.filter((b) => b.y <= columnTop + 2.5);
  const leftSide = rest.filter((b) => b.x + b.w / 2 < gutter);
  const rightSide = rest.filter((b) => b.x + b.w / 2 >= gutter);
  // The column with the name in it (the largest type) is read first: a rail
  // on the right holds the name and contact, which belong above the rest.
  const tallest = (side: TextBox[]) => Math.max(0, ...side.map((b) => b.h));
  const columns = tallest(rightSide) > tallest(leftSide) + 2 ? [rightSide, leftSide] : [leftSide, rightSide];
  return repairSplitAddresses(
    [boxesToLines(top), ...columns.map(boxesToLines)]
      .filter(Boolean)
      .join("\n"),
  );
}


/** A labeled CV's page, or null when it isn't one: the left margin holds
 * only section names (a few short lines, well apart, each level with the
 * content beside it) and everything below the header starts to their right.
 * findColumnGutter misses it — the names are far too little of the page's
 * text to count as a column. */
function labelColumnText(boxes: TextBox[]): string | null {
  if (boxes.length < 12) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const labelBoxes = boxes.filter((b) => b.x - x0 < 2);
  if (labelBoxes.length < 2) return null;
  const firstLabel = Math.max(...labelBoxes.map((b) => b.y));
  const headerTop = boxes.filter((b) => b.y > firstLabel + 14);
  const below = boxes.filter((b) => b.y <= firstLabel + 14);
  const content = below.filter((b) => b.x - x0 >= 2);
  const labelRight = Math.max(...labelBoxes.map((b) => b.x + b.w));
  if (content.some((b) => b.x < labelRight + 4)) return null;
  const left = below.filter((b) => b.x - x0 < 2);
  if (!isLabelGutter(left, content)) return null;
  return labeledText(headerTop, left, content);
}

/** A labeled CV read down the page: each section name on its own line just
 * before the content it labels. Read as a column, every name came first and
 * the content after with no headings at all. */
function labeledText(top: TextBox[], leftSide: TextBox[], rightSide: TextBox[]): string {
  const content = toLineList(rightSide);
  // Each name goes just above the highest content line beside it (a
  // wrapped first line sits higher than the name's own baseline).
  const labels = toLineList(leftSide).map((line) => {
    const beside = content.filter((c) => c.y >= line.y - 3 && c.y <= line.y + 14).map((c) => c.y);
    return { ...line, y: beside.length ? Math.max(...beside) + 0.5 : line.y + LABEL_LEAD };
  });
  const merged = [...labels, ...content].sort((a, b) => b.y - a.y);
  return repairSplitAddresses([boxesToLines(top), merged.map((line) => line.text).join("\n")].filter(Boolean).join("\n"));
}

type TextBox = { str: string; x: number; y: number; w: number; h: number };

/** The x of a vertical gap no text crosses, with a real share of the page's
 * text on each side — or null for a single-column page. Right-aligned dates
 * in a one-column resume don't qualify: they're a small share, and the body
 * lines between them cross the middle. */
function findColumnGutter(boxes: TextBox[]): number | null {
  if (boxes.length < 20) return null;
  const minX = Math.min(...boxes.map((b) => b.x));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const span = maxX - minX;
  if (span <= 0) return null;
  let best: { g: number; crossing: number; balance: number } | null = null;
  for (let step = 20; step <= 80; step++) {
    const g = minX + (span * step) / 100;
    let crossing = 0;
    let left = 0;
    let right = 0;
    for (const b of boxes) {
      if (b.x < g && b.x + b.w > g) crossing++;
      else if (b.x + b.w <= g) left++;
      else right++;
    }
    if (left < boxes.length * 0.2 || right < boxes.length * 0.2) continue;
    const balance = Math.min(left, right);
    if (!best || crossing < best.crossing || (crossing === best.crossing && balance > best.balance)) {
      best = { g, crossing, balance };
    }
  }
  // A few header lines may cross it; the columns themselves must not.
  if (!best || best.crossing > Math.max(3, boxes.length * 0.06)) return null;
  // Both sides have to run down the page together, not one above the other.
  const leftYs = boxes.filter((b) => b.x + b.w <= best.g).map((b) => b.y);
  const rightYs = boxes.filter((b) => b.x >= best.g).map((b) => b.y);
  const overlap = Math.min(Math.max(...leftYs), Math.max(...rightYs)) - Math.max(Math.min(...leftYs), Math.min(...rightYs));
  const height = Math.max(...boxes.map((b) => b.y)) - Math.min(...boxes.map((b) => b.y));
  return overlap > height * 0.3 ? best.g : null;
}

/** How far above its content line a label is sorted, in pt: enough to come
 * first when the two sit a few points apart, far less than the space between
 * sections. */
const LABEL_LEAD = 8;

/** Whether a gutter's left side is a column of section labels rather than a
 * sidebar: a few short lines, spaced well apart, each level (within about a line)
 * points) with a line on the right. A sidebar's lines run on, close
 * together, with no partner on the right. */
function isLabelGutter(left: TextBox[], right: TextBox[]): boolean {
  const labels = toLineList(left);
  if (labels.length < 2 || labels.length > 24) return false;
  if (labels.some((line) => line.text.length > 40)) return false;
  const rightYs = toLineList(right).map((line) => line.y);
  if (rightYs.length < labels.length * 2) return false;
  if (!labels.every((line) => rightYs.some((y) => Math.abs(y - line.y) < 14))) return false;
  const ys = labels.map((line) => line.y).sort((a, b) => b - a);
  return ys.slice(1).every((y, i) => ys[i] - y > 18);
}

function toLineList(boxes: TextBox[]): { y: number; text: string }[] {
  const text = boxesToLines(boxes);
  if (!text) return [];
  // boxesToLines drops the positions; group again for them (same rule).
  const ys: number[] = [];
  for (const box of boxes) if (!ys.some((y) => Math.abs(y - box.y) < 2.5)) ys.push(box.y);
  ys.sort((a, b) => b - a);
  const lines = text.split("\n");
  return lines.length === ys.length ? lines.map((t, i) => ({ y: ys[i], text: t })) : lines.map((t) => ({ y: 0, text: t }));
}

function boxesToLines(boxes: TextBox[]): string {
  const lines: { y: number; parts: { x: number; w: number; h: number; str: string }[] }[] = [];
  for (const box of boxes) {
    let line = lines.find((l) => Math.abs(l.y - box.y) < 2.5);
    if (!line) {
      line = { y: box.y, parts: [] };
      lines.push(line);
    }
    line.parts.push({ x: box.x, w: box.w, h: box.h, str: box.str });
  }
  lines.sort((a, b) => b.y - a.y);
  return lines
    .map((line) => {
      const parts = line.parts.sort((a, b) => a.x - b.x);
      let out = "";
      parts.forEach((part, i) => {
        const prev = parts[i - 1];
        // Pieces drawn touching are one word: a PDF can set an email or URL
        // as several runs side by side (ours did, to wrap long ones), and a
        // space between them gave "jose. test@ example. com". A real word
        // gap is a quarter of the type size or more.
        const gap = prev ? part.x - (prev.x + prev.w) : 0;
        const touching = prev && gap < Math.max(0.5, prev.h * 0.12);
        // Far more than a word space (a run of skill chips, or a date set
        // against the right margin): separate items, so keep them apart —
        // read with one space, chips "Go" "AWS" became the skill "Go AWS".
        const apart = prev && gap > prev.h * 1.2 && prev.w > 0;
        out += (i === 0 || touching ? "" : apart ? " | " : " ") + part.str;
      });
      return out.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean)
    .join("\n");
}

const EMAIL_WHOLE = /^[\w.+'-]+@[\w-]+(\.[\w-]+)+$/i;
const URL_WHOLE = /^(https?:\/\/|www\.|(linkedin|github|gitlab|behance|dribbble|medium)\.com\/)\S+$|^[\w-]+(\.[\w-]+)*\.[a-z]{2,}\/\S*$/i;
/** A piece of an address split after a separator (".", "@", "/", "-", "_",
 * "?", "&", "=", "#", ":"). */
const ENDS_SPLIT = /[.@/\-_?&=#:]$/;

/** Puts back together an email or URL that reached the text with spaces or
 * a line break inside it ("jose. test@ example. com", or a LinkedIn URL
 * wrapped onto a second line). Only a run of tokens that each end in an
 * address separator is joined, and only when the result is a whole email or
 * URL — so prose such as "Shipped it. Then" is left alone. */
export function repairSplitAddresses(text: string): string {
  const tokens = text.split(/(\s+)/);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || /^\s+$/.test(token) || !ENDS_SPLIT.test(token)) {
      out.push(token);
      continue;
    }
    // Grow a chain token by token while each one still ends in a separator;
    // keep the longest chain that reads as a whole address.
    let joined = token;
    let best: { end: number; value: string } | null = null;
    for (let j = i + 2; j < tokens.length && /^\s+$/.test(tokens[j - 1]); j += 2) {
      // At most one line break inside an address, and never a blank line.
      if ((tokens[j - 1].match(/\n/g) ?? []).length > 1) break;
      joined += tokens[j];
      const candidate = joined.replace(/[.,;:)]+$/, "");
      if (EMAIL_WHOLE.test(candidate) || URL_WHOLE.test(candidate)) best = { end: j, value: joined };
      if (!ENDS_SPLIT.test(tokens[j])) break;
    }
    if (best) {
      out.push(best.value);
      i = best.end;
    } else {
      out.push(token);
    }
  }
  return out.join("");
}
