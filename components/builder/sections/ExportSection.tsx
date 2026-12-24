"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AdSlot } from "@/components/ads/AdSlot";
import { Button } from "@/components/ui/Button";
import { FieldGroup, TextInput } from "@/components/ui/Field";
import { AnimatedDownloadIcon, CheckIcon, SpinnerIcon } from "@/components/builder/AnimatedIcons";
import { PreviewPane } from "@/components/builder/PreviewPane";
import { getTheme } from "@/components/templates/shared/theme";
import { useResumePdf } from "@/components/builder/useResumePdf";
import { ADSENSE_SLOTS } from "@/lib/ads";
import { persistCurrentResume } from "@/lib/persistResume";
import { downloadIssues, type DownloadIssue } from "@/lib/printable";
import { useFieldAttention } from "@/lib/fieldAttention";
import { DownloadCheckDialog } from "./DownloadCheckDialog";
import { hasAnyResumeValue, useBuilderStore, useResumeData } from "@/lib/store";
import { showToast } from "@/lib/toast";

// Latin letters that aren't a base letter plus an accent, so NFKD leaves them.
const LETTER_SPELLINGS: Record<string, string> = {
  ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i",
};

/** A file-name-safe form of `name`: accents become plain letters (José →
 * jose), anything else that isn't a-z or 0-9 becomes `_`. When nothing is
 * left (an empty name, or one in a script with no Latin spelling) it's
 * `fallback`. */
export function slugifyName(name: string, fallback = "resume"): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (ch) => LETTER_SPELLINGS[ch])
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || fallback;
}

/** The ending added after the typed file name: the template's name, so
 * downloading the same resume in several templates gives distinct files
 * (jamie_rivera_atlas.pdf, jamie_rivera_ember.pdf) instead of the browser's
 * "(1)", "(2)". Left out when the typed name already ends with it. */
export function templateFileSuffix(baseName: string, templateId: string, fallback = "resume"): string {
  const base = slugifyName(baseName, fallback);
  const template = slugifyName(getTheme(templateId).name, "");
  if (!template || base === template || base.endsWith(`_${template}`)) return ".pdf";
  return `_${template}.pdf`;
}

/** The full download name: the typed (slugified) name plus the template suffix. */
export function pdfFileName(baseName: string, templateId: string, fallback = "resume"): string {
  return slugifyName(baseName, fallback) + templateFileSuffix(baseName, templateId, fallback);
}

/** How long the button holds its ✓ after a download before it resets. */
export const DOWNLOADED_HOLD_MS = 2000;

/** Saves `blob` as `fileName` through a temporary link. The URL is revoked
 * on the next tick, after the browser has started the download. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ExportSection() {
  const getResumeData = useBuilderStore((s) => s.getResumeData);
  const canDownload = useBuilderStore((s) =>
    hasAnyResumeValue({ basicInfo: s.basicInfo, photo: s.photo, sections: s.sections }),
  );
  // Seeded once from the resume's name; editable from there and then reused
  // as-is for every download in this session — it doesn't keep resetting
  // itself to match the name field if that changes later.
  const [fileBaseName, setFileBaseName] = useState(() => slugifyName(getResumeData().basicInfo.name));
  const data = useResumeData();
  // Every template renders through the PDF engine: the preview below draws
  // this render, and the download saves the same bytes — so page breaks can't
  // differ between what's shown and what's saved.
  const pdf = useResumePdf(data, true);
  const [phase, setPhase] = useState<"idle" | "building" | "done">("idle");
  const [issues, setIssues] = useState<DownloadIssue[] | null>(null);
  const resetTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function downloadPdf() {
    persistCurrentResume();
    window.clearTimeout(resetTimer.current);
    setPhase("building");
    try {
      saveBlob(await pdf.latestBlob(), pdfFileName(fileBaseName, data.templateId));
      setPhase("done");
      resetTimer.current = window.setTimeout(() => setPhase("idle"), DOWNLOADED_HOLD_MS);
    } catch {
      setPhase("idle");
      showToast("Couldn't build the PDF. Try again.");
    }
  }

  function handleDownloadPdf() {
    if (phase === "building") return;
    // Missing or invalid fields: say which, link to them, and let the user
    // download anyway (invalid values are left off the PDF).
    const found = downloadIssues(data);
    if (found.length > 0) {
      setIssues(found);
      return;
    }
    void downloadPdf();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="no-print">
        <h2 className="font-display text-[20px] font-semibold tracking-tight text-[var(--color-ink)]">Preview &amp; download</h2>
        <p className="mt-1 text-[13px] text-[var(--color-ink-soft)]">
          Pick a look, review it below, then download when it&rsquo;s ready.
        </p>
      </div>

      {canDownload && (
        <div className="no-print rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-card">
          <FieldGroup label="File name">
            <div className="flex min-w-0 items-center gap-1.5">
              <TextInput
                value={fileBaseName}
                onChange={(e) => setFileBaseName(e.target.value)}
                onBlur={() => setFileBaseName((current) => slugifyName(current))}
                placeholder="resume"
                className="w-full min-w-0 sm:max-w-[220px]"
                aria-label="File name"
              />
              <span className="shrink-0 text-[12px] text-[var(--color-ink-faint)]">
                {templateFileSuffix(fileBaseName, data.templateId)}
              </span>
            </div>
          </FieldGroup>

          <p className="mt-3 text-[11.5px] text-[var(--color-ink-faint)]">
            The preview below is the PDF file itself — page breaks match the download exactly.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={handleDownloadPdf}
              aria-label="Download PDF"
              aria-busy={phase === "building" || undefined}
            >
              {phase === "building" ? (
                <SpinnerIcon className="h-4 w-4" />
              ) : phase === "done" ? (
                <CheckIcon className="h-4 w-4" />
              ) : (
                <AnimatedDownloadIcon className="h-4 w-4" />
              )}
              {phase === "building" ? "Preparing PDF…" : phase === "done" ? "Downloaded" : "Download PDF"}
            </Button>
          </div>

          <p className="mt-4 border-t border-[var(--color-border)] pt-3 text-[12.5px] text-[var(--color-ink-soft)]">
            Applying somewhere?{" "}
            <Link
              href="/cover-letter/builder"
              onClick={() => persistCurrentResume()}
              className="font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
            >
              Write a matching cover letter &rarr;
            </Link>
          </p>
        </div>
      )}

      {issues && (
        <DownloadCheckDialog
          issues={issues}
          onClose={() => setIssues(null)}
          onGoTo={(issue) => {
            setIssues(null);
            useFieldAttention.getState().goToField(issue.step, issue.fieldId);
          }}
          onDownloadAnyway={() => {
            setIssues(null);
            void downloadPdf();
          }}
        />
      )}

      <PreviewPane printable pickerMobileOnly pdf={pdf} />

      {/* After the full résumé preview, never beside the Download button, so
          nobody reaches it by mis-tapping download. */}
      <AdSlot
        slot={ADSENSE_SLOTS.builderExport}
        name="Export page"
        className="mt-6 flex flex-col items-center gap-1"
      />
    </div>
  );
}
