import type { SectionKey, TemplateId } from "./types";
import { hasAnyResumeValue, useBuilderStore, type BuilderState } from "./store";
import { loadResumeData, saveResumeData } from "./storage";
import { showToast } from "./toast";

const DEFAULT_ERROR = "Couldn't save this resume on this device. Storage may be full.";

/** Whether writing `next` would replace a saved draft that has content with
 * one that has none — never done: an empty store (before the draft is loaded
 * back in, or after every field was emptied) mustn't wipe a good copy. Start
 * over clears the saved copy itself first. */
function wouldEmptyGoodDraft(next: Parameters<typeof hasAnyResumeValue>[0]): boolean {
  if (hasAnyResumeValue(next)) return false;
  try {
    return hasAnyResumeValue(loadResumeData());
  } catch {
    return false;
  }
}

/** Writes the current draft to this browser. Save & Next, Skip, import, PDF
 * download and autosave all go through here so a later visit can pick up
 * where they left. True when the draft is saved (or already safe). */
export function persistCurrentResume(errorMessage: string | null = DEFAULT_ERROR): boolean {
  lastAttempt = draftOf(useBuilderStore.getState());
  const data = useBuilderStore.getState().getResumeData();
  if (wouldEmptyGoodDraft(data)) return true;
  try {
    saveResumeData(data);
    useBuilderStore.getState().setHasSavedCopy(true);
    return true;
  } catch {
    if (errorMessage) showToast(errorMessage);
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

/** Quiet time after the last keystroke before the draft is saved. */
export const AUTOSAVE_DELAY_MS = 700;

/** The parts of the store that make up the saved draft; anything else
 * (hasSavedCopy, which saving itself flips) isn't a reason to save. */
const DRAFT_FIELDS = [
  "basicInfo",
  "photo",
  "sections",
  "sectionStatus",
  "templateId",
  "sectionOrder",
  "skillsLayout",
  "skillGroups",
] as const satisfies readonly (keyof BuilderState)[];

type Draft = Pick<BuilderState, (typeof DRAFT_FIELDS)[number]>;

function draftOf(state: BuilderState): Draft {
  return Object.fromEntries(DRAFT_FIELDS.map((field) => [field, state[field]])) as Draft;
}

/** The draft the last save went for (store updates are immutable, so the
 * same references mean nothing changed since). Lets autosave skip a save Next
 * or Skip has just made, and not toast a second time when that failed. */
let lastAttempt: Draft | null = null;

function savedAlready(state: BuilderState): boolean {
  return lastAttempt !== null && DRAFT_FIELDS.every((field) => state[field] === lastAttempt![field]);
}

export interface Autosave {
  /** Saves now if anything changed since the last save. */
  flush: () => void;
  /** Saves what's pending and stops listening. */
  stop: () => void;
}

/**
 * Saves the draft while the user types: AUTOSAVE_DELAY_MS after the last
 * change, and at once when the page is hidden or left (tab switch, close,
 * navigation, a phone backgrounding the browser) or when `flush` is called
 * (switching sections). Whatever is in the fields is saved, finished or not.
 * Start it only after the saved draft has been loaded back in.
 */
export function startAutosave(delayMs = AUTOSAVE_DELAY_MS): Autosave {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  // One toast per run of failures, not one per keystroke.
  let failing = false;

  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    if (savedAlready(useBuilderStore.getState())) return;
    const saved = persistCurrentResume(failing ? null : DEFAULT_ERROR);
    failing = !saved;
  };

  const unsubscribe = useBuilderStore.subscribe((state, prev) => {
    if (DRAFT_FIELDS.every((field) => state[field] === prev[field])) return;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  });

  const onHidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", flush);
  document.addEventListener("visibilitychange", onHidden);

  return {
    flush,
    stop: () => {
      flush();
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onHidden);
    },
  };
}
