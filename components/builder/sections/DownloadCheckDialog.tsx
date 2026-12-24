"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import type { DownloadIssue } from "@/lib/printable";

/** Shown when Download is pressed with fields missing or invalid: each issue
 * links to its field, and the user can still download anyway. */
export function DownloadCheckDialog({
  issues,
  onGoTo,
  onDownloadAnyway,
  onClose,
}: {
  issues: DownloadIssue[];
  onGoTo: (issue: DownloadIssue) => void;
  onDownloadAnyway: () => void;
  onClose: () => void;
}) {
  const firstLink = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    firstLink.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-check-title"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-card">
        <h2 id="download-check-title" className="font-display text-[17px] font-semibold tracking-tight text-[var(--color-ink)]">
          Check these before you download
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-ink-soft)]">
          {issues.length === 1 ? "One field needs a look." : `${issues.length} fields need a look.`} Choose one to go to it.
        </p>
        <ul className="mt-3 flex flex-col gap-1">
          {issues.map((issue, i) => (
            <li key={`${issue.step}-${issue.fieldId ?? ""}-${i}`}>
              <button
                ref={i === 0 ? firstLink : undefined}
                type="button"
                onClick={() => onGoTo(issue)}
                className="w-full rounded-lg px-2 py-2 text-left text-[13px] text-red-700 underline-offset-2 hover:bg-[var(--color-accent-tint)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] dark:text-red-400"
              >
                {issue.text}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button variant="secondary" size="sm" className="min-h-11 w-full sm:min-h-0 sm:w-auto" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" className="min-h-11 w-full sm:min-h-0 sm:w-auto" onClick={onDownloadAnyway}>
            Download anyway
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
