/**
 * Renders one template's two-page test resume to real PDFs with react-pdf
 * (the engine the Download button uses), reads them back with pdf.js and
 * prints what's wrong as JSON. Run by e2e/pdf-long-text-and-breaks.spec.ts
 * in a child process: react-pdf is ESM-only, which Playwright's test loader
 * can't require, so the spec runs this through jiti instead:
 *
 *   JITI_JSX=1 JITI_ALIAS='{"@":"<repo>"}' npx jiti e2e/helpers/pdfLongTextAudit.ts <templateId>
 */
import path from "node:path";
import { createElement } from "react";
import { getTheme } from "@/components/templates/shared/theme";
import { resumeSectionTitle } from "@/lib/persona";
import { SAMPLE_RESUME } from "@/lib/sampleResume";
import type { ResumeData, SectionKey } from "@/lib/types";

export interface AuditResult {
  id: string;
  /** Whether at least one variant ran past one page. */
  twoPages: boolean;
  problems: string[];
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
export const EMAIL = "venkata.satyanarayana.harideep@longcompanyexample.com";
export const LINKEDIN = "linkedin.com/in/alexandra-montgomery-3b41a5127";
/** Long names: several long words, and one word longer than any column. */
const NAMES = ["Venkata Satyanarayana Harideep Montgomery-Whitfield", "Venkatasatyanarayanamurthy Montgomery-Whitfield"];
/** Summary padding per variant: moves the page break through the resume. */
const SHIFTS = [0, 2, 4, 6];

const FILLER = [
  "Led the migration of the payments ledger to an event-sourced design, cutting reconciliation time from hours to minutes across four regions.",
  "Mentored six engineers and ran the weekly design review for the platform group.",
  "Cut cloud spend by 31% by right-sizing clusters and moving batch jobs to spot capacity.",
  "Built the incident tooling the on-call rotation now uses for every Sev-1 and Sev-2 page, with timelines generated from chat and alerts.",
];

function resumeFor(id: string, shift: number): ResumeData {
  const base = structuredClone(SAMPLE_RESUME);
  const exp = base.sections.experience ?? [];
  const roles = ["Staff Engineer", "Senior Engineer", "Engineer II", "Engineer"].map((role, i) => ({
    ...(exp[i % exp.length] ?? exp[0]),
    role,
    company: `Company ${i + 1}`,
    startDate: `${2020 - i * 3}-01`,
    endDate: `${2022 - i * 3}-12`,
    current: false,
    bullets: FILLER.slice(0, 2 + (i % 3)),
  }));
  base.sections.experience = roles;
  base.sections.internships = [{ ...roles[0], role: "Software Intern", company: "Intern Co", bullets: FILLER.slice(0, 2) }];
  base.sections.partTime = [{ ...roles[0], role: "Teaching Assistant", company: "University", bullets: FILLER.slice(1, 3) }];
  base.sections.summary = (base.sections.summary ?? "") + " Extra context.".repeat(shift * 9);
  base.sections.personalDetails = { dateOfBirth: "1990-01-02", nationality: "Indian" };
  base.sectionStatus = { ...base.sectionStatus, internships: "complete", partTime: "complete", personalDetails: "complete" };
  base.basicInfo = {
    ...base.basicInfo,
    name: NAMES[(shift / 2) % NAMES.length],
    email: EMAIL,
    links: {
      linkedin: LINKEDIN,
      github: "github.com/venkata-satyanarayana-harideep-oss",
      portfolio: "venkata-satyanarayana-harideep.example.com",
    },
  };
  return { ...base, templateId: id };
}

interface Run {
  page: number;
  x: number;
  right: number;
  top: number;
  bottom: number;
  text: string;
}

async function readRuns(buf: Uint8Array): Promise<{ runs: Run[]; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: buf, isEvalSupported: false }).promise;
  const runs: Run[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    for (const item of (await page.getTextContent()).items as { str?: string; transform: number[]; width: number; height: number }[]) {
      if (!item.str?.trim()) continue;
      const x = item.transform[4];
      const base = PAGE_H - item.transform[5];
      const size = Math.abs(item.transform[3]) || item.height;
      runs.push({ page: n, x, right: x + item.width, top: base - size * 0.8, bottom: base, text: item.str });
    }
  }
  const pages = doc.numPages;
  await doc.destroy();
  return { runs, pages };
}

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** The plain sidebar layouts' rail (34% of the page, either side). */
function railEdges(id: string): [number, number] | null {
  const theme = getTheme(id);
  if (theme.layout !== "sidebar" || theme.variant) return null;
  const rail = PAGE_W * 0.34;
  return theme.sidebarSide === "right" ? [PAGE_W - rail, PAGE_W] : [0, rail];
}

function columnOf(id: string, run: Run): string {
  const theme = getTheme(id);
  const rail = railEdges(id);
  if (rail) return run.x >= rail[0] - 1 && run.x < rail[1] - 1 ? "rail" : "main";
  if (theme.layout === "asymmetric") return run.x < PAGE_W * 0.36 ? "narrow" : "wide";
  return "page";
}

function problemsIn(id: string, data: ResumeData, runs: Run[], pages: number): string[] {
  const problems: string[] = [];
  const theme = getTheme(id);
  const rail = railEdges(id);

  for (const r of runs) {
    if (r.right > PAGE_W - 4) problems.push(`past the page edge: "${r.text.slice(0, 40)}"`);
    // A dark name band spans the page above the columns: not rail text.
    const inBand = theme.darkHeader && r.page === 1 && r.top < 150;
    if (rail && !inBand && columnOf(id, r) === "rail" && r.right > rail[1] + 0.5) {
      problems.push(`past the rail: "${r.text.slice(0, 40)}" ends at ${r.right.toFixed(1)}pt, rail ends at ${rail[1].toFixed(1)}pt`);
    }
  }
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i];
      const b = runs[j];
      if (a.page !== b.page) continue;
      const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const across = Math.min(a.right, b.right) - Math.max(a.x, b.x);
      if (down > 2 && across > 2) problems.push(`overlap on page ${a.page}: "${a.text.slice(0, 30)}" × "${b.text.slice(0, 30)}"`);
    }
  }

  const s = data.sections;
  const titles = new Set([
    ...(Object.keys(s) as SectionKey[]).map((k) => squash(resumeSectionTitle(k, data))),
    "workexperience",
    "summary",
    "profile",
  ]);
  const itemTitles = [
    ...(["experience", "internships", "partTime"] as const).flatMap((k) =>
      (s[k] ?? []).filter((e) => e.bullets.some(Boolean)).map((e) => squash(e.role)),
    ),
    ...(s.projects ?? []).map((p) => squash(p.name)),
    ...(s.education ?? []).map((e) => squash(e.institution)),
  ];
  const ordered = [...runs].sort((a, b) => a.page - b.page || a.top - b.top || a.x - b.x);
  ordered.forEach((r, i) => {
    const t = squash(r.text);
    if (!titles.has(t) && !itemTitles.some((it) => t === it || (it.length > 6 && t.startsWith(it)))) return;
    const col = columnOf(id, r);
    const next = ordered.slice(i + 1).find((n) => columnOf(id, n) === col && !(n.page === r.page && Math.abs(n.top - r.top) < 3));
    if (next && next.page > r.page) problems.push(`"${r.text}" ends page ${r.page}; "${next.text.slice(0, 30)}" starts page ${next.page}`);
  });

  for (let n = 1; n <= pages; n++) {
    if (!runs.some((r) => r.page === n)) problems.push(`page ${n} of ${pages} is blank`);
  }
  return problems;
}

async function audit(id: string): Promise<AuditResult> {
  const { renderToBuffer } = await import("@react-pdf/renderer");
  const { registerPdfFonts } = await import("@/components/pdf/fonts");
  const { ResumePdfDocument } = await import("@/components/pdf/ResumePdfDocument");
  registerPdfFonts(path.join(process.cwd(), "public/fonts/pdf"));
  const problems: string[] = [];
  let twoPages = false;
  for (const shift of SHIFTS) {
    const data = resumeFor(id, shift);
    const buf = await renderToBuffer(createElement(ResumePdfDocument, { data }) as Parameters<typeof renderToBuffer>[0]);
    const { runs, pages } = await readRuns(new Uint8Array(buf));
    twoPages ||= pages >= 2;
    // Every character of the long values is drawn: nothing is cut off.
    const all = squash(runs.map((r) => r.text).join(""));
    for (const value of [EMAIL, LINKEDIN, data.basicInfo.name]) {
      if (!all.includes(squash(value))) problems.push(`[summary +${shift}] "${value}" isn't drawn in full`);
    }
    for (const p of problemsIn(id, data, runs, pages)) problems.push(`[summary +${shift}] ${p}`);
  }
  return { id, twoPages, problems };
}

(async () => {
  // react-pdf's JSX runtime is classic in this toolchain.
  (globalThis as { React?: unknown }).React ??= await import("react");
  const results: AuditResult[] = [];
  for (const id of process.argv.slice(2)) results.push(await audit(id));
  process.stdout.write(`\n@@AUDIT@@${JSON.stringify(results)}\n`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
