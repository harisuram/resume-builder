import type { SectionKey, TemplateId } from "./types";
import { useBuilderStore } from "./store";
import { saveResumeData } from "./storage";
import { showToast } from "./toast";

const DEFAULT_ERROR = "Couldn't save this resume on this device. Storage may be full.";

/** Writes the current draft to this browser. Save & Next, Skip, import, and PDF
 * download all go through here so a later visit can pick up where they left. */
export function persistCurrentResume(errorMessage = DEFAULT_ERROR): boolean {
  try {
    saveResumeData(useBuilderStore.getState().getResumeData());
    useBuilderStore.getState().setHasSavedCopy(true);
    return true;
  } catch {
    showToast(errorMessage);
    return false;
  }
}

/** A template pick is a deliberate choice, not typing: apply it and save the
 * draft straight away, so a reload right after picking keeps it. */
export function chooseResumeTemplate(id: TemplateId): void {
  useBuilderStore.getState().setTemplateId(id);
  persistCurrentResume();
}

/** Applies a whole section order (or null for the default) and saves, the
 * same way a template pick does — used by the suggested-order prompt and its
 * undo, so a reload keeps whichever the user chose last. */
export function chooseSectionOrder(order: SectionKey[] | null): void {
  useBuilderStore.getState().setSectionOrder(order);
  persistCurrentResume();
}
