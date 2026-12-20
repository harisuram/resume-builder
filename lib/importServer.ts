import { failureResponse, jsonResponse, runTask, type OptimizeEnv } from "./optimizeServer";
import { importTask } from "./resumeImport/aiTask";
import { MAX_RESUME_CHARS, MIN_RESUME_CHARS } from "./resumeImport/limits";

export function parseImportBody(body: unknown): { text: string } | { error: string } {
  const text = (body as { text?: unknown } | null)?.text;
  if (typeof text !== "string") return { error: "Invalid resume text." };
  const trimmed = text.trim();
  if (trimmed.length < MIN_RESUME_CHARS) return { error: "That resume is too short to parse." };
  return { text: trimmed.slice(0, MAX_RESUME_CHARS) };
}

export async function handleImportPost(request: Request, env: OptimizeEnv): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  const parsed = parseImportBody(body);
  if ("error" in parsed) return jsonResponse({ error: parsed.error }, 400);

  const result = await runTask(
    env,
    importTask(parsed.text),
    "Resume import isn't configured. Add GROQ_API_KEY (and optionally MISTRAL_API_KEY) to .env.local (local) or as Cloudflare Worker secrets (production).",
  );
  if ("error" in result) {
    return result.code === "malformed"
      ? jsonResponse({ error: "Couldn't read that resume with AI. Try again.", code: "malformed" }, 502)
      : failureResponse(result);
  }
  return jsonResponse({ resume: result.value }, 200);
}
