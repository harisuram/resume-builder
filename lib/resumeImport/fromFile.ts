import { AI_LIMIT_MESSAGE, AiError, AiLimitError, aiErrorFromResponse, ownKeyForRequest } from "../ai";
import { aiOptions } from "../aiConfig";
import { isAiLimited, markAiLimited } from "../aiSource";
import { extractResumeText, ResumeFileError, validateResumeFile } from "./extractText";
import { groundImportedResume } from "./ground";
import { parseResumeText } from "./heuristic";
import { MAX_RESUME_CHARS, MIN_RESUME_CHARS } from "./limits";
import {
  mergeImportedResumes,
  normalizeParsedResume,
  plainText,
  withoutPageNumbers,
  type ImportedResume,
} from "./normalize";

export type ImportProgress = "reading" | "extracting" | "parsing" | "filling";

export async function importResumeFromFile(
  file: File,
  onProgress?: (stage: ImportProgress) => void,
): Promise<ImportedResume> {
  onProgress?.("reading");
  validateResumeFile(file);

  onProgress?.("extracting");
  const text = withoutPageNumbers(plainText(await extractResumeText(file))).trim();
  if (text.length < MIN_RESUME_CHARS) {
    throw new ResumeFileError("Couldn't read enough text from that file. Try a PDF, Word, or text export.");
  }

  onProgress?.("parsing");
  const heuristic = parseResumeText(text);
  if (readsWithoutAi(heuristic)) {
    // The local parse already has everything, so the shared free AI
    // allowance is kept for the files that need it.
    onProgress?.("filling");
    return heuristic;
  }
  let overlay: ImportedResume | null = null;
  try {
    overlay = await parseResumeWithAi(text);
  } catch (err) {
    // Only worth stopping for when the file couldn't be read without the AI.
    if (err instanceof AiLimitError && heuristic.filled.length === 0) {
      throw new AiLimitError(
        "The free AI limit is used up, and this file couldn't be read without it. Try a PDF or Word export with clear section headings, or fill in the sections yourself.",
      );
    }
    // With their own key, a bad key or used-up credit is the thing to fix,
    // not the file.
    if (err instanceof AiError && err.ownKey && heuristic.filled.length === 0) throw err;
  }

  // The AI reads structure well but rewords; hold it to the file's own text.
  const merged = overlay ? mergeImportedResumes(heuristic, groundImportedResume(overlay, text, heuristic)) : heuristic;
  if (merged.filled.length === 0) {
    throw new ResumeFileError("Couldn't find resume details in that file. Try a clearer PDF or a text export.");
  }

  onProgress?.("filling");
  return merged;
}

/** True when the local parse found a whole resume: who it is and how to reach
 * them, work history with a role, company, and points for every job,
 * education, and skills. Anything less still goes to the AI. */
export function readsWithoutAi(resume: ImportedResume): boolean {
  const { basicInfo, sections } = resume;
  if (!basicInfo.name.trim() || !(basicInfo.email.trim() || basicInfo.phone.trim())) return false;
  const jobs = [...(sections.experience ?? []), ...(sections.internships ?? []), ...(sections.partTime ?? [])];
  if (jobs.length === 0) return false;
  const jobsComplete = jobs.every(
    (job) => job.role.trim() && job.company.trim() && job.bullets.some((bullet) => bullet.trim()),
  );
  if (!jobsComplete) return false;
  const education = sections.education ?? [];
  if (education.length === 0 || !education.every((entry) => entry.institution.trim())) return false;
  return (sections.skills ?? []).length > 0;
}

async function parseResumeWithAi(text: string): Promise<ImportedResume> {
  // With AI switched off the local parse stands on its own.
  if (aiOptions().length === 0) throw new Error("AI is off on this site.");
  const own = ownKeyForRequest();
  if (own) {
    // Their browser asks their provider directly; the prompt loads only then.
    const [{ runOwnKeyTask }, { importTask }] = await Promise.all([import("../ownKeyAi"), import("./aiTask")]);
    return runOwnKeyTask(importTask(text.slice(0, MAX_RESUME_CHARS)), own);
  }

  if (isAiLimited()) throw new AiLimitError(AI_LIMIT_MESSAGE);

  const res = await fetch("/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, MAX_RESUME_CHARS) }),
  });

  if (res.status === 429) {
    // Only the shared quota backs the feature off for hours; the per-minute
    // throttle is a short pause (the file is still read without AI).
    const err = await aiErrorFromResponse(res);
    if (err instanceof AiLimitError) markAiLimited();
    throw err;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Couldn't parse that resume. Try again later.");
  }
  const body = (await res.json()) as { resume?: unknown };
  const parsed = normalizeParsedResume(body.resume ?? body);
  if (parsed.filled.length === 0) {
    throw new Error("Couldn't parse that resume. Try again later.");
  }
  return parsed;
}

export { ResumeFileError };
