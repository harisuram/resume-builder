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
