"use client";

import { useEffect } from "react";
import { aiOptions } from "./aiConfig";
import { effectiveMode, loadAiSource, markAiLimited, syncAiLimit, useAiSourceStore } from "./aiSource";

/** Whether the AI buttons should show: never when the site offers no AI
 * (lib/aiConfig.ts), and they step aside together once the shared free
 * limit is used up; with the person's own key that limit doesn't apply. */
export function useAiAvailable(): { available: boolean; markLimited: () => void } {
  const ownKey = useAiSourceStore((s) => effectiveMode(s.mode) === "own");
  const limited = useAiSourceStore((s) => s.limited);

  useEffect(() => {
    // Saved choices and a backoff from another tab live in storage, so they
    // can only be read after mount.
    loadAiSource();
    syncAiLimit();
  }, []);

  return { available: aiOptions().length > 0 && (ownKey || !limited), markLimited: markAiLimited };
}
