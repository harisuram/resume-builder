"use client";

import { useState } from "react";
import { regionForTemplate } from "@/components/templates/shared/countryTemplates";
import { resolveSectionOrder } from "@/lib/persona";
import { chooseSectionOrder } from "@/lib/persistResume";
import { useBuilderStore } from "@/lib/store";
import type { SectionKey } from "@/lib/types";

/** Regions whose suggestion the user has closed, so it doesn't come back on
 * every visit. Independent of `resumeData`. */
export const SUGGESTED_ORDER_DISMISSED_KEY = "suggestedSectionOrderDismissed";

function readDismissed(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SUGGESTED_ORDER_DISMISSED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writeDismissed(ids: string[]) {
  try {
    localStorage.setItem(SUGGESTED_ORDER_DISMISSED_KEY, JSON.stringify(ids));
  } catch {
    // Storage full or blocked: the prompt just stays closed for this visit.
  }
}

function sameOrder(a: SectionKey[], b: SectionKey[]) {
  return a.length === b.length && a.every((key, i) => key === b[i]);
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const closeButton =
  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--color-ink-faint)] transition hover:bg-[var(--color-accent-tint)] hover:text-[var(--color-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus)]";

/** Offers a country template's usual section order. Nothing moves until the
 * user clicks; only the order changes (every section and its content stays),
 * and the previous order comes back with Undo. Mount with `key={templateId}`
 * so a template switch starts fresh. */
export function SuggestedSectionOrder({ templateId }: { templateId: string }) {
  const region = regionForTemplate(templateId);
  const sectionOrder = useBuilderStore((s) => s.sectionOrder);
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  /** The order before the suggestion was applied — null is the default. */
  const [previous, setPrevious] = useState<{ order: SectionKey[] | null } | null>(null);

  if (!region) return null;
  const current = resolveSectionOrder(sectionOrder);
  const applied = sameOrder(current, region.sectionOrder);

  // Offer Undo only while the suggestion is still what's in place: after a
  // manual move, undoing would quietly throw that move away too.
  if (previous && applied) {
    return (
      <div
        role="status"
        className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] py-1 pl-3 pr-1 text-[11.5px] text-[var(--color-ink-soft)]"
      >
        <span className="min-w-0 flex-1">Sections reordered for {region.label}.</span>
        <button
          type="button"
          onClick={() => {
            chooseSectionOrder(previous.order);
            setPrevious(null);
          }}
          className="shrink-0 rounded-md px-2 py-1 font-semibold text-[var(--color-accent)] hover:bg-[var(--color-accent-tint)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus)]"
        >
          Undo
        </button>
        <button type="button" aria-label="Close" onClick={() => setPrevious(null)} className={closeButton}>
          <CloseIcon />
        </button>
      </div>
    );
  }

  if (applied || dismissed.includes(region.id)) return null;

  return (
    <div className="flex min-w-0 items-center gap-1">
      <button
        type="button"
        onClick={() => {
          setPrevious({ order: sectionOrder });
          chooseSectionOrder(region.sectionOrder);
        }}
        className="min-w-0 flex-1 rounded-lg border border-dashed border-[var(--color-accent)]/40 bg-[var(--color-accent-tint)] px-3 py-1.5 text-left text-[11.5px] font-medium leading-snug text-[var(--color-accent)] transition hover:border-[var(--color-accent)]/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus)]"
      >
        Use suggested section order for {region.label}
      </button>
      <button
        type="button"
        aria-label={`Dismiss the suggested section order for ${region.label}`}
        onClick={() => {
          const next = [...dismissed, region.id];
          setDismissed(next);
          writeDismissed(next);
        }}
        className={closeButton}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
