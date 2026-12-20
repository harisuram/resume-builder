"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import { FieldGroup, Select, TextInput } from "@/components/ui/Field";
import { AI_MESSAGES } from "@/lib/ai";
import { aiOptions } from "@/lib/aiConfig";
import {
  AI_PROVIDERS,
  closeAiSettings,
  forgetOwnKey,
  saveAiChoice,
  useAiSourceStore,
  type AiMode,
  type AiProviderId,
} from "@/lib/aiSource";

type TestState = { status: "idle" } | { status: "testing" } | { status: "ok" } | { status: "failed"; message: string };

/** The AI settings dialog. Loaded only when it first opens. */
export function AiSourceDialog() {
  const saved = useAiSourceStore();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // With only an own key on offer there's no choice to make, just the key.
  const keyOnly = !aiOptions().includes("free");
  const [mode, setMode] = useState<AiMode>(keyOnly ? "own" : (saved.mode ?? "free"));
  const [provider, setProvider] = useState<AiProviderId>(saved.provider);
  const [model, setModel] = useState(saved.model);
  const [key, setKey] = useState(saved.key);
  const [remember, setRemember] = useState(saved.remember);
  const [test, setTest] = useState<TestState>({ status: "idle" });
  // Each test's number, so only the latest one's result is shown.
  const testRun = useRef(0);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeAiSettings(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const info = AI_PROVIDERS[provider];
  const canSave = mode === "free" || key.trim().length > 0;

  function changeProvider(next: AiProviderId) {
    // Keep a model the person typed; swap the suggested one for the new provider's.
    if (!model.trim() || model === info.defaultModel) setModel(AI_PROVIDERS[next].defaultModel);
    setProvider(next);
    resetTest();
  }

  /** Any edit makes an earlier test's answer stale. */
  function resetTest() {
    testRun.current++;
    setTest({ status: "idle" });
  }

  async function runTest() {
    const run = ++testRun.current;
    setTest({ status: "testing" });
    let next: TestState;
    try {
      const { testOwnKey } = await import("@/lib/ownKeyAi");
      await testOwnKey({ provider, model: model.trim() || info.defaultModel, key: key.trim() });
      next = { status: "ok" };
    } catch (err) {
      next = { status: "failed", message: err instanceof Error ? err.message : AI_MESSAGES.unavailable };
    }
    if (run === testRun.current) setTest(next);
  }

  function save() {
    if (!canSave) return;
    saveAiChoice({ mode, provider, model, key: mode === "own" ? key : saved.key, remember: mode === "own" && remember });
    closeAiSettings(true);
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 backdrop-blur-[2px] md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => closeAiSettings(false)}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="soft-scrollbar max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-card outline-none md:max-w-md md:rounded-2xl"
      >
        <h2 id={titleId} className="font-display text-[19px] font-semibold tracking-tight text-[var(--color-ink)]">
          {keyOnly ? "Add your AI key" : "How should AI write for you?"}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--color-ink-soft)]">
          {keyOnly
            ? "This site's AI runs on your own OpenAI, Anthropic, Groq, Mistral, or OpenRouter key; your provider bills you for what you use."
            : "You can change this any time from AI settings."}
        </p>

        {keyOnly ? null : (
          <fieldset className="mt-4 flex flex-col gap-2">
            <legend className="sr-only">AI source</legend>
            <ModeOption
              checked={mode === "free"}
              onSelect={() => setMode("free")}
              title="Free AI"
              detail="Uses free AI services. They share a daily limit, so on a busy day you may need to try again later."
            />
            <ModeOption
              checked={mode === "own"}
              onSelect={() => setMode("own")}
              title="My own API key"
              detail="Use your own OpenAI, Anthropic, Groq, Mistral, or OpenRouter key. No daily limit from this site; your provider bills you for what you use."
            />
          </fieldset>
        )}

        {mode === "own" ? (
          <div className={`mt-4 flex flex-col gap-3 ${keyOnly ? "" : "border-t border-[var(--color-border)] pt-4"}`}>
            <FieldGroup label="Provider" htmlFor="ai-provider">
              <Select id="ai-provider" value={provider} onChange={(e) => changeProvider(e.target.value as AiProviderId)}>
                {(Object.keys(AI_PROVIDERS) as AiProviderId[]).map((id) => (
                  <option key={id} value={id}>
                    {AI_PROVIDERS[id].name}
                  </option>
                ))}
              </Select>
            </FieldGroup>

            <FieldGroup
              label="API key"
              htmlFor="ai-key"
              labelRight={
                <a
                  href={info.keysUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[12px] font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
                >
                  Get a key
                </a>
              }
              hint={`Sent only to ${info.name}, straight from this browser. A ChatGPT Plus or Claude Pro subscription doesn't include an API key.`}
            >
              <TextInput
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={info.keyPlaceholder}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  resetTest();
                }}
              />
            </FieldGroup>

            <FieldGroup label="Model" htmlFor="ai-model" hint={`Suggested: ${info.defaultModel}`}>
              <TextInput
                id="ai-model"
                spellCheck={false}
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  resetTest();
                }}
              />
            </FieldGroup>

            <label className="flex items-start gap-2 text-[13px] text-[var(--color-ink)]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>
                Remember my key on this device
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--color-ink-faint)]">
                  Off, the key is forgotten when you close this tab. A saved key could be read by other scripts on
                  this page, such as ads, so leave this off on shared computers. Set a spending limit with your provider
                  either way.
                </span>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!key.trim() || test.status === "testing"}
                onClick={() => void runTest()}
              >
                {test.status === "testing" ? "Testing…" : "Test key"}
              </Button>
              {saved.key ? (
                <button
                  type="button"
                  className="text-[12px] font-medium text-[var(--color-ink-soft)] underline-offset-2 hover:text-[var(--color-ink)] hover:underline"
                  onClick={() => {
                    forgetOwnKey();
                    setKey("");
                    setRemember(false);
                    resetTest();
                  }}
                >
                  Forget key
                </button>
              ) : null}
              <p className="min-w-0 text-[12px] leading-relaxed" role="status">
                {test.status === "ok" ? (
                  <span className="text-[var(--color-accent)]">Key works with {model.trim() || info.defaultModel}.</span>
                ) : test.status === "failed" ? (
                  <span className="text-red-600">{test.message}</span>
                ) : null}
              </p>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="sm" className="min-h-11 w-full sm:min-h-0 sm:w-auto" onClick={() => closeAiSettings(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="min-h-11 w-full sm:min-h-0 sm:w-auto"
            disabled={!canSave}
            onClick={save}
          >
            Save
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ModeOption({
  checked,
  onSelect,
  title,
  detail,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        checked ? "border-[var(--color-accent)] bg-[var(--color-accent-tint)]" : "border-[var(--color-border)] hover:border-[var(--color-accent)]/40"
      }`}
    >
      <input
        type="radio"
        name="ai-mode"
        className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
        checked={checked}
        onChange={onSelect}
      />
      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold text-[var(--color-ink)]">{title}</span>
        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-[var(--color-ink-soft)]">{detail}</span>
      </span>
    </label>
  );
}
