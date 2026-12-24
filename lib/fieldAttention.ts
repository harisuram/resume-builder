"use client";

import { create } from "zustand";
import type { NavKey } from "@/components/builder/nav";

/**
 * Two ways the builder draws the user to fields that need fixing:
 *
 * - `revealed`: every form shows its field errors straight away instead of
 *   waiting for each field to be left (useTouchedFields). Set after an import
 *   (its values were never typed, so never "left") and when a download
 *   warning sends the user to a field. Cleared by Start over.
 * - `target`: a step to open and a field id to focus there. BuilderShell
 *   opens the step and focuses the field once it's on screen.
 */
interface FieldAttention {
  revealed: boolean;
  target: { step: NavKey; fieldId?: string; seq: number } | null;
  revealErrors: () => void;
  goToField: (step: NavKey, fieldId?: string) => void;
  clearTarget: () => void;
  reset: () => void;
}

let seq = 0;

export const useFieldAttention = create<FieldAttention>((set) => ({
  revealed: false,
  target: null,
  revealErrors: () => set({ revealed: true }),
  goToField: (step, fieldId) => set({ revealed: true, target: { step, fieldId, seq: ++seq } }),
  clearTarget: () => set({ target: null }),
  reset: () => set({ revealed: false, target: null }),
}));

/** Focuses the element with `id` once it exists (the step it's on may still
 * be mounting), giving up after `tries` frames. */
export function focusWhenReady(id: string, tries = 30): void {
  const attempt = (left: number) => {
    const el = document.getElementById(id);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView?.({ block: "center", behavior: "smooth" });
      return;
    }
    if (left > 0) requestAnimationFrame(() => attempt(left - 1));
  };
  attempt(tries);
}
