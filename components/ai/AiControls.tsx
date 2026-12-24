"use client";

import dynamic from "next/dynamic";
import { useEffect, type ReactNode } from "react";
import { aiOptions } from "@/lib/aiConfig";
import { closeAiSettings, loadAiSource, openAiSettings, useAiSourceStore } from "@/lib/aiSource";

// Most visits never open it, so its code loads on first open.
const AiSourceDialog = dynamic(() => import("./AiSourceDialog").then((m) => m.AiSourceDialog), { ssr: false });

/** Mounted once per page that has AI buttons; shows the AI settings dialog
 * whenever something asks for it. */
export function AiSourceHost() {
  const open = useAiSourceStore((s) => s.dialogOpen);
  useEffect(() => {
    loadAiSource();
    // Leaving the page cancels an open choice, so it can't pop up on the
    // next page or finish a rewrite nobody is looking at.
    return () => closeAiSettings(false);
  }, []);
  return open ? <AiSourceDialog /> : null;
}

/** A small text link to the AI settings, beside the AI buttons. Only when
 * there's an own key to set; free AI alone has no settings. */
export function AiSettingsLink() {
  if (!aiOptions().includes("own")) return null;
  return (
    <button
      type="button"
      onClick={() => void openAiSettings()}
      className="text-[12px] font-medium text-[var(--color-ink-soft)] underline-offset-2 transition-colors hover:text-[var(--color-accent)] hover:underline"
    >
      AI settings
    </button>
  );
}

/** Shown where the AI buttons were once the free limit is used up, so the
 * person can switch to their own key instead of waiting (when the site
 * offers one). Nothing when the site has no free AI to run out of. */
export function AiLimitNotice() {
  const options = aiOptions();
  if (!options.includes("free")) return null;
  return (
    <p className="text-[12px] leading-relaxed text-[var(--color-ink-soft)]">
      Free AI limit reached for now.
      {options.includes("own") ? (
        <>
          {" "}
          <button
            type="button"
            onClick={() => void openAiSettings()}
            className="font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
          >
            Use your own key
          </button>
        </>
      ) : null}
    </p>
  );
}

/** The row under a field with AI buttons: the buttons and the settings link,
 * or, while the free limit is used up, the way to an own key instead. */
export function AiActions({ available, children }: { available: boolean; children: ReactNode }) {
  if (!available) return <AiLimitNotice />;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {children}
      <AiSettingsLink />
    </div>
  );
}

/** Under a field the AI just rewrote: what the person had written, and a
 * button that puts it back exactly. The form drops it once the field is
 * edited again or Undo is pressed. */
export function AiRewriteUndo({ original, onUndo }: { original: string | string[]; onUndo: () => void }) {
  const lines = (Array.isArray(original) ? original : [original]).filter((line) => line.trim());
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2 text-[12px] leading-relaxed text-[var(--color-ink-soft)]">
      {lines.length > 1 ? (
        <>
          <p className="font-medium">Original:</p>
          <ul className="list-disc pl-4">
            {lines.map((line, i) => (
              <li key={i} className="whitespace-pre-wrap">
                {line}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="whitespace-pre-wrap">
          <span className="font-medium">Original:</span> {lines[0] ?? ""}
        </p>
      )}
      <button
        type="button"
        onClick={onUndo}
        className="self-start font-medium text-[var(--color-accent)] underline-offset-2 transition-opacity hover:underline hover:opacity-80"
      >
        Undo AI rewrite
      </button>
    </div>
  );
}
