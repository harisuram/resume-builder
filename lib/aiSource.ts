import { create } from "zustand";
import { aiOptions } from "./aiConfig";

/** Where AI rewrites come from: the site's free chain, or the person's own
 * API key, called straight from their browser. They pick on the first AI
 * click and can change it any time from "AI settings". */

export type AiMode = "free" | "own";
export type AiProviderId = "openai" | "anthropic" | "groq" | "mistral" | "openrouter";

export interface AiProviderInfo {
  name: string;
  defaultModel: string;
  /** Where the person creates a key. */
  keysUrl: string;
  keyPlaceholder: string;
}

/** Providers whose APIs accept requests from a browser page. Gemini isn't
 * here: its endpoint rejects browser requests. */
export const AI_PROVIDERS: Record<AiProviderId, AiProviderInfo> = {
  openai: {
    name: "OpenAI",
    defaultModel: "gpt-5-mini",
    keysUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-...",
  },
  anthropic: {
    name: "Anthropic (Claude)",
    defaultModel: "claude-opus-5-5",
    keysUrl: "https://console.anthropic.com/settings/keys",
    keyPlaceholder: "sk-ant-...",
  },
  groq: {
    name: "Groq",
    defaultModel: "openai/gpt-oss-120b",
    keysUrl: "https://console.groq.com/keys",
    keyPlaceholder: "gsk_...",
  },
  mistral: {
    name: "Mistral",
    defaultModel: "mistral-small-latest",
    keysUrl: "https://console.mistral.ai/api-keys",
    keyPlaceholder: "Your Mistral key",
  },
  openrouter: {
    name: "OpenRouter",
    defaultModel: "openai/gpt-oss-120b",
    keysUrl: "https://openrouter.ai/settings/keys",
    keyPlaceholder: "sk-or-...",
  },
};

export interface OwnKeySettings {
  provider: AiProviderId;
  model: string;
  key: string;
}

export interface AiChoice extends OwnKeySettings {
  mode: AiMode;
  remember: boolean;
}

/** The choice itself, without the key. */
export const AI_SOURCE_KEY = "ai-source-v1";
/** The key, only when the person ticks "Remember on this device". */
export const AI_OWN_KEY_KEY = "ai-own-key-v1";
/** Once the shared free AI is used up, its buttons step aside for a while.
 * Kept for the whole site so every AI feature backs off together. */
export const AI_LIMITED_UNTIL_KEY = "ai-optimize-limited-until";
export const AI_BACKOFF_MS = 4 * 60 * 60 * 1000;

interface AiSourceState extends Omit<AiChoice, "mode"> {
  /** Null until the person has picked once. */
  mode: AiMode | null;
  loaded: boolean;
  dialogOpen: boolean;
  /** Whether the free AI is backing off, as of the last check. */
  limited: boolean;
}

const DEFAULTS: AiSourceState = {
  mode: null,
  provider: "openai",
  model: AI_PROVIDERS.openai.defaultModel,
  key: "",
  remember: false,
  loaded: false,
  dialogOpen: false,
  limited: false,
};

export const useAiSourceStore = create<AiSourceState>()(() => ({ ...DEFAULTS }));

const isProvider = (value: unknown): value is AiProviderId =>
  typeof value === "string" && Object.hasOwn(AI_PROVIDERS, value);

/** The choice in effect under the site's config (lib/aiConfig.ts): with one
 * option offered there's nothing to pick, and a saved pick the site no
 * longer offers doesn't count. */
export function effectiveMode(mode: AiMode | null): AiMode | null {
  const options = aiOptions();
  if (options.length === 1) return options[0];
  return mode && options.includes(mode) ? mode : null;
}

/** Reads the saved choice once, in the browser. Storage can be blocked, so
 * a failed read just leaves the choice unmade. */
export function loadAiSource(): void {
  if (useAiSourceStore.getState().loaded || typeof window === "undefined") return;
  const next: Partial<AiSourceState> = { loaded: true };
  try {
    const saved = JSON.parse(localStorage.getItem(AI_SOURCE_KEY) ?? "null") as Partial<AiChoice> | null;
    if (saved && (saved.mode === "free" || saved.mode === "own")) {
      next.mode = saved.mode;
      if (isProvider(saved.provider)) next.provider = saved.provider;
      if (typeof saved.model === "string" && saved.model.trim()) next.model = saved.model.trim();
      next.remember = saved.remember === true;
      if (next.remember) next.key = localStorage.getItem(AI_OWN_KEY_KEY) ?? "";
    }
  } catch {
    // Blocked or corrupt storage: ask again.
  }
  next.mode = effectiveMode(next.mode ?? null);
  useAiSourceStore.setState(next);
}

/** Saves the person's pick. The key goes to storage only when they asked
 * for that; otherwise it lives in memory until the tab closes. */
export function saveAiChoice(choice: AiChoice): void {
  const model = choice.model.trim() || AI_PROVIDERS[choice.provider].defaultModel;
  const key = choice.key.trim();
  useAiSourceStore.setState({ ...choice, model, key, loaded: true });
  try {
    const { mode, provider, remember } = choice;
    localStorage.setItem(AI_SOURCE_KEY, JSON.stringify({ mode, provider, model, remember }));
    if (remember && key) localStorage.setItem(AI_OWN_KEY_KEY, key);
    else localStorage.removeItem(AI_OWN_KEY_KEY);
  } catch {
    // Storage blocked: the choice still holds for this visit.
  }
}

/** Removes the key from memory and from this device. */
export function forgetOwnKey(): void {
  useAiSourceStore.setState({ key: "", remember: false });
  try {
    localStorage.removeItem(AI_OWN_KEY_KEY);
    const saved = JSON.parse(localStorage.getItem(AI_SOURCE_KEY) ?? "null") as Partial<AiChoice> | null;
    if (saved) localStorage.setItem(AI_SOURCE_KEY, JSON.stringify({ ...saved, remember: false }));
  } catch {
    // Nothing stored to remove.
  }
}

/** When the free AI backoff ends (ms since epoch). */
let limitedUntil = 0;

/** Reads the free AI backoff saved by any tab into the shared state. */
export function syncAiLimit(): void {
  try {
    limitedUntil = Math.max(limitedUntil, Number(localStorage.getItem(AI_LIMITED_UNTIL_KEY) ?? 0) || 0);
  } catch {
    // Storage blocked: only this visit's backoff applies.
  }
  const limited = Date.now() < limitedUntil;
  if (limited !== useAiSourceStore.getState().limited) useAiSourceStore.setState({ limited });
}

/** Starts the free AI backoff for every AI button at once. */
export function markAiLimited(): void {
  limitedUntil = Date.now() + AI_BACKOFF_MS;
  useAiSourceStore.setState({ limited: true });
  try {
    localStorage.setItem(AI_LIMITED_UNTIL_KEY, String(limitedUntil));
  } catch {
    // Still backed off for this visit.
  }
}

/** Whether the free AI is backing off right now. */
export function isAiLimited(): boolean {
  syncAiLimit();
  return useAiSourceStore.getState().limited;
}

/** The settings an own-key request runs with, or null when AI should go to
 * the free chain. */
export function currentOwnKey(): (OwnKeySettings & { ready: boolean }) | null {
  loadAiSource();
  const { mode, provider, model, key } = useAiSourceStore.getState();
  if (effectiveMode(mode) !== "own") return null;
  return { provider, model, key, ready: key.length > 0 };
}

let pending: ((saved: boolean) => void) | null = null;

/** Opens the AI settings dialog; resolves true once a choice is saved. */
export function openAiSettings(): Promise<boolean> {
  loadAiSource();
  // Without an own-key option there's nothing to set.
  if (!aiOptions().includes("own")) return Promise.resolve(aiOptions().includes("free"));
  pending?.(false);
  useAiSourceStore.setState({ dialogOpen: true });
  return new Promise((resolve) => {
    pending = resolve;
  });
}

/** Called by the dialog when it closes. */
export function closeAiSettings(saved: boolean): void {
  useAiSourceStore.setState({ dialogOpen: false });
  const resolve = pending;
  pending = null;
  resolve?.(saved);
}

/** Runs before every AI button: true right away once a usable choice exists,
 * otherwise asks first (and again when an own key wasn't kept). */
export async function ensureAiSource(): Promise<boolean> {
  loadAiSource();
  if (aiOptions().length === 0) return false;
  const { mode, key } = useAiSourceStore.getState();
  const current = effectiveMode(mode);
  if (current === "free" || (current === "own" && key)) return true;
  return openAiSettings();
}

/** For tests: a fresh, unpicked state. */
export function resetAiSourceForTests(state: Partial<AiSourceState> = {}): void {
  pending = null;
  limitedUntil = 0;
  useAiSourceStore.setState({ ...DEFAULTS, ...state });
}
