/** What each AI feature asks for and how its answer is read. The server's
 * free chain and the browser's "own key" option both run these, so a rewrite
 * follows the same rules whichever AI answers it. Nothing here is secret or
 * server-only. */

/** Suggestions offer 20 points and "Add all" puts every one on the role.
 * The rewrite has to accept that set; 12 was rejecting a full suggestion
 * list with an error that said the role had no bullets. */
export const MAX_BULLETS = 20;
/** Suggestion lines stay short. The form itself allows 400, matching
 * MAX_BULLET_LENGTH in validation.ts, and the rewrite must too. */
export const MAX_BULLET_LEN = 300;
export const MAX_REWRITE_BULLET_LEN = 400;
export const SUGGESTION_COUNT = 20;
/** Matches `MAX_FIELD_LENGTH` in validation.ts. */
export const MAX_ROLE_LEN = 200;
export const MAX_SUMMARY_LEN = 800;
/** Matches `MAX_DESCRIPTION_LENGTH` in validation.ts. */
export const MAX_PROJECT_DESCRIPTION_LEN = 600;
/** One cover letter paragraph — the opening, the "why", the close. */
export const MAX_LETTER_PARAGRAPH_LEN = 1200;

/** Every rewrite rephrases only. The app also checks each answer against
 * the person's text (lib/aiGrounding.ts) and puts back anything that adds
 * a claim, since a model can still ignore this. */
const NO_NEW_CLAIMS =
  "Rephrase only: every fact in your answer must already be in the input. Never add " +
  "numbers, metrics, percentages, money, durations, dates, team sizes, tools, " +
  "technologies, employers, clients, titles, certifications, or outcomes the input " +
  "doesn't state, even if they seem likely; if a point has no number, leave it " +
  "without one. ";

const BULLETS_SYSTEM_PROMPT =
  "You rewrite resume experience bullets to be ATS-friendly: strong action verbs, " +
  "one concise line each (under ~20 words), plain text with no markdown or special " +
  "characters. Keep any numbers already present. " +
  NO_NEW_CLAIMS +
  "Return exactly as many bullets as " +
  'given, same order, as strict JSON: {"bullets": ["...", ...]}.';

const SUGGEST_SYSTEM_PROMPT =
  "You suggest resume experience bullets for a job title. Write exactly 20 " +
  "distinct bullets covering the core duties, tools, collaboration, and " +
  "achievements typical of that role. Each starts with a strong past-tense " +
  "action verb, is one line under ~22 words, plain text with no markdown and no " +
  "first-person pronouns. Never invent employers, product names, or specific " +
  "numbers; where a metric would help, use a placeholder like [X]% or [N] for " +
  'the user to fill in. Return strict JSON: {"bullets": ["...", ...]}.';

const SUMMARY_SYSTEM_PROMPT =
  "You rewrite a professional resume summary to be ATS-friendly: 2–4 concise " +
  "sentences, plain text, no markdown, no first-person pronouns (no I/me/my). " +
  "Keep any numbers already present. " +
  NO_NEW_CLAIMS +
  "Stay under 800 " +
  'characters. Return strict JSON: {"summary": "..."}.';

const PROJECT_SYSTEM_PROMPT =
  "You rewrite a resume project description to be ATS-friendly: 1–3 concise " +
  "sentences, plain text, no markdown, no first-person pronouns (no I/me/my). " +
  "Lead with what was built and the impact; weave in technologies already " +
  "listed when they fit naturally. Keep any numbers already present. " +
  NO_NEW_CLAIMS +
  "Never invent features. Stay under 600 characters. Return strict JSON: {\"description\": \"...\"}.";

const COVER_LETTER_SYSTEM_PROMPT =
  "You rewrite ONE paragraph of a cover letter to be clear, confident, and " +
  "specific. First person (I/me/my) is expected here, unlike resume text. Keep " +
  "a warm, professional tone; plain text with no markdown, no greeting or " +
  "sign-off, and no placeholders like [Company]. Keep every fact and number " +
  "already present. " +
  NO_NEW_CLAIMS +
  "Keep it a similar length to the input and under " +
  '1200 characters. Return strict JSON: {"text": "..."}.';

/** The JSON object in an AI answer, or null when there isn't a usable one. */
export function readJsonAnswer(content: string | undefined): Record<string, unknown> | null {
  const jsonText = content ? extractJsonObject(content) : null;
  if (!jsonText) return null;
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parseBullets(content: string | undefined): string[] | null {
  const bullets = readJsonAnswer(content)?.bullets;
  if (!Array.isArray(bullets)) return null;
  const kept = bullets.filter((b): b is string => typeof b === "string" && b.trim().length > 0).map((b) => b.trim());
  return kept.length > 0 ? kept : null;
}

/** Reads one text field from the answer, trimmed and capped at `max`. */
function textField(field: string, max: number) {
  return (content: string | undefined): string | null => {
    const value = readJsonAnswer(content)?.[field];
    const text = typeof value === "string" ? value.trim() : "";
    return text ? text.slice(0, max) : null;
  };
}

export const parseSummary = textField("summary", MAX_SUMMARY_LEN);
export const parseProjectDescription = textField("description", MAX_PROJECT_DESCRIPTION_LEN);
export const parseCoverLetterText = textField("text", MAX_LETTER_PARAGRAPH_LEN);

export function extractJsonObject(content: string): string | null {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : trimmed).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  return candidate.slice(start, end + 1);
}

export function parseExperienceBody(body: unknown): { role: string; company: string; bullets: string[] } | { error: string } {
  const { role, company, bullets } = (body ?? {}) as { role?: unknown; company?: unknown; bullets?: unknown };
  const cleanBullets = Array.isArray(bullets)
    ? bullets
        .filter((b): b is string => typeof b === "string")
        .map((b) => b.trim())
        .filter((b) => b.length > 0 && b.length <= MAX_REWRITE_BULLET_LEN)
    : [];
  if (typeof role !== "string" || typeof company !== "string" || cleanBullets.length === 0) {
    return { error: "Add at least one bullet to this role (up to 20, each under 400 characters), then try the AI rewrite." };
  }
  if (cleanBullets.length > MAX_BULLETS) {
    return { error: "ATS rewrite handles up to 20 bullets for one role. Remove a few, then try again." };
  }
  return { role, company, bullets: cleanBullets };
}

export function parseSuggestBody(body: unknown): { role: string; company: string } | { error: string } {
  const { role, company } = (body ?? {}) as { role?: unknown; company?: unknown };
  if (typeof role !== "string" || role.trim().length === 0 || role.length > MAX_ROLE_LEN) {
    return { error: "Enter your role or title first, then ask for suggested points." };
  }
  const cleanCompany = typeof company === "string" ? company.trim().slice(0, MAX_ROLE_LEN) : "";
  return { role: role.trim(), company: cleanCompany };
}

export function parseSummaryBody(body: unknown): { summary: string } | { error: string } {
  const { summary } = (body ?? {}) as { summary?: unknown };
  if (typeof summary !== "string" || summary.trim().length === 0 || summary.length > MAX_SUMMARY_LEN) {
    return { error: "Write your summary first (up to 800 characters), then try the AI rewrite." };
  }
  return { summary: summary.trim() };
}

export function parseProjectBody(
  body: unknown,
): { name: string; description: string; technologies: string[] } | { error: string } {
  const { name, description, technologies } = (body ?? {}) as {
    name?: unknown;
    description?: unknown;
    technologies?: unknown;
  };
  if (
    typeof name !== "string" ||
    typeof description !== "string" ||
    description.trim().length === 0 ||
    description.length > MAX_PROJECT_DESCRIPTION_LEN
  ) {
    return { error: "Add a project description (up to 600 characters), then try the AI rewrite." };
  }
  const techs = Array.isArray(technologies)
    ? technologies.filter((t): t is string => typeof t === "string" && t.trim().length > 0).map((t) => t.trim())
    : [];
  return { name: name.trim(), description: description.trim(), technologies: techs };
}

export interface CoverLetterInput {
  section: string;
  text: string;
  position?: string;
  company?: string;
}

/** `position` and `company` are optional context — a blank one is dropped
 * rather than sent as an empty line. */
export function parseCoverLetterBody(body: unknown): CoverLetterInput | { error: string } {
  const { section, text, position, company } = (body ?? {}) as {
    section?: unknown;
    text?: unknown;
    position?: unknown;
    company?: unknown;
  };
  if (
    typeof section !== "string" ||
    typeof text !== "string" ||
    text.trim().length === 0 ||
    text.length > MAX_LETTER_PARAGRAPH_LEN
  ) {
    return { error: "Write this paragraph first (up to 1200 characters), then try the AI rewrite." };
  }
  const cleaned: CoverLetterInput = { section: section.trim(), text: text.trim() };
  if (typeof position === "string" && position.trim()) cleaned.position = position.trim();
  if (typeof company === "string" && company.trim()) cleaned.company = company.trim();
  return cleaned;
}

/** One AI request: the instructions, the text, and how to read the answer. */
export interface AiTask<T> {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  /** "groq" keeps a free-chain request on Groq's models only. */
  providers?: "all" | "groq";
  /** False when asking again must get a fresh answer. */
  cache?: boolean;
  /** The answer, or null when it can't be used. */
  parse: (content: string) => T | null;
}

export function bulletsTask(input: { role: string; company: string; bullets: string[] }): AiTask<string[]> {
  return {
    system: BULLETS_SYSTEM_PROMPT,
    user: `Role: ${input.role || "Unknown role"}\nCompany: ${input.company || "Unknown company"}\nBullets:\n${input.bullets
      .map((b, i) => `${i + 1}. ${b}`)
      .join("\n")}`,
    parse: parseBullets,
  };
}

export function suggestTask(input: { role: string; company: string }): AiTask<string[]> {
  return {
    system: SUGGEST_SYSTEM_PROMPT,
    user: `Role: ${input.role}` + (input.company ? `\nCompany: ${input.company}` : ""),
    temperature: 0.6,
    maxTokens: 3000,
    providers: "groq",
    // "Get new points" asks again on purpose, so it can't get the last answer.
    cache: false,
    parse: (content) => {
      const parsed = parseBullets(content);
      if (!parsed) return null;
      const unique = [...new Set(parsed.filter((b) => b.length <= MAX_BULLET_LEN))].slice(0, SUGGESTION_COUNT);
      return unique.length > 0 ? unique : null;
    },
  };
}

export function summaryTask(input: { summary: string }): AiTask<string> {
  return { system: SUMMARY_SYSTEM_PROMPT, user: `Summary:\n${input.summary}`, parse: parseSummary };
}

export function projectTask(input: { name: string; description: string; technologies: string[] }): AiTask<string> {
  const techLine = input.technologies.length > 0 ? input.technologies.join(", ") : "(none listed)";
  return {
    system: PROJECT_SYSTEM_PROMPT,
    user: `Project: ${input.name || "Untitled project"}\n` + `Technologies: ${techLine}\n` + `Description:\n${input.description}`,
    parse: parseProjectDescription,
  };
}

export function coverLetterTask(input: CoverLetterInput): AiTask<string> {
  return {
    system: COVER_LETTER_SYSTEM_PROMPT,
    user:
      `Paragraph purpose: ${input.section || "Cover letter paragraph"}\n` +
      (input.position ? `Position: ${input.position}\n` : "") +
      (input.company ? `Company: ${input.company}\n` : "") +
      `Paragraph:\n${input.text}`,
    parse: parseCoverLetterText,
  };
}

export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
export const DEFAULT_MAX_TOKENS = 1500;

export type ChatProvider = "groq" | "mistral" | "openai" | "openrouter";

/** gpt-oss models spend part of the token budget reasoning before they
 * answer; at a 400-token cap a long summary ran out mid-answer
 * (`json_validate_failed`). Low effort plus headroom fixes that. */
const GPT_OSS = /gpt-oss/i;
/** Qwen thinks out loud by default; hidden keeps the reply to the JSON alone. */
const QWEN = /qwen/i;
/** OpenAI's GPT-5 and o-series models reason first and take no temperature. */
const OPENAI_REASONING = /^(gpt-5|o\d)/i;

/** One OpenAI-style chat request for a task. Every provider's quirks live
 * here, so the free chain and the own-key path send the same thing. */
export function chatCompletionBody(
  provider: ChatProvider,
  model: string,
  task: Pick<AiTask<unknown>, "system" | "user" | "temperature" | "maxTokens">,
): Record<string, unknown> {
  const maxTokens = task.maxTokens ?? DEFAULT_MAX_TOKENS;
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: task.system },
      { role: "user", content: task.user },
    ],
    response_format: { type: "json_object" },
  };
  if (provider === "openai" && OPENAI_REASONING.test(model)) {
    return { ...body, max_completion_tokens: Math.max(maxTokens, 4000), reasoning_effort: "low" };
  }
  body.temperature = task.temperature ?? 0.4;
  if (provider === "mistral" || provider === "openrouter") return { ...body, max_tokens: maxTokens };
  body.max_completion_tokens = maxTokens;
  if (provider === "groq" && GPT_OSS.test(model)) body.reasoning_effort = "low";
  else if (provider === "groq" && QWEN.test(model)) body.reasoning_format = "hidden";
  return body;
}

type Checked<I> = I | { error: string };
const build = <I extends object, T>(parsed: Checked<I>, make: (input: I) => AiTask<T>) =>
  "error" in parsed ? parsed : make(parsed);

/** Each rewrite request the browser can make: how its input is checked, the
 * task it runs, and the field its answer comes back in. A request without a
 * known `kind` is an experience entry's bullets. */
const REQUESTS = {
  experience: { field: "bullets", build: (body: unknown) => build(parseExperienceBody(body), bulletsTask) },
  suggest: { field: "bullets", build: (body: unknown) => build(parseSuggestBody(body), suggestTask) },
  summary: { field: "summary", build: (body: unknown) => build(parseSummaryBody(body), summaryTask) },
  project: { field: "description", build: (body: unknown) => build(parseProjectBody(body), projectTask) },
  coverLetter: { field: "text", build: (body: unknown) => build(parseCoverLetterBody(body), coverLetterTask) },
} as const;

export type AiRequestKind = keyof typeof REQUESTS;

/** The checked task for a request body, or the reason it can't run. */
export function aiRequest(body: unknown): { kind: AiRequestKind; field: string; task: AiTask<unknown> } | { error: string } {
  const named = (body as { kind?: unknown } | null)?.kind;
  const kind: AiRequestKind = typeof named === "string" && Object.hasOwn(REQUESTS, named) ? (named as AiRequestKind) : "experience";
  const { field, build: make } = REQUESTS[kind];
  const task = make(body) as AiTask<unknown> | { error: string };
  return "error" in task ? task : { kind, field, task };
}
