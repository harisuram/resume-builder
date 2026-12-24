"use client";

import { useCallback, useState } from "react";
import { AiLimitNotice, AiRewriteUndo, AiSettingsLink } from "@/components/ai/AiControls";
import { Button } from "@/components/ui/Button";
import { DeleteIconButton } from "@/components/ui/DeleteIconButton";
import { FieldGroup, TextInput } from "@/components/ui/Field";
import { SuggestInput } from "@/components/ui/SuggestInput";
import { AI_MESSAGES, AiLimitError, optimizeExperienceBullets } from "@/lib/ai";
import { groundBulletsRewrite, partialRewriteMessage, rejectedRewriteMessage } from "@/lib/aiGrounding";
import { ensureAiSource } from "@/lib/aiSource";
import { ROLE_CATALOG } from "@/lib/catalogs";
import { isCurrentExperience, PRESENT_LABEL } from "@/lib/date";
import { useBuilderStore } from "@/lib/store";
import { showToast } from "@/lib/toast";
import type { Experience } from "@/lib/types";
import { useAiAvailable } from "@/lib/useAiAvailable";
import { useTouchedFields } from "@/lib/useTouchedFields";
import { getExperienceErrors, MAX_BULLET_LENGTH, MAX_FIELD_LENGTH, futureStartWarning } from "@/lib/validation";
import { BulletSuggestionsModal } from "./BulletSuggestionsModal";
import { BulletTextArea } from "./BulletTextArea";
import { CopyBulletsButton } from "./CopyBulletsButton";
import { ItemCard, useFocusNewIndex } from "./ItemCard";
import { SectionFormHeader } from "./SectionFormHeader";
import { SkippedNotice } from "./SkippedNotice";
import { MonthInput } from "@/components/ui/MonthInput";

const sameBullets = (a: string[], b: string[]) => a.length === b.length && a.every((bullet, i) => bullet === b[i]);

const EMPTY: Experience = { company: "", role: "", startDate: "", current: false, bullets: [""] };

export function ExperienceForm({
  sectionKey,
  title,
  help,
}: {
  sectionKey: "experience" | "internships" | "partTime";
  title: string;
  help: string;
}) {
  const items = useBuilderStore((s) => s.sections[sectionKey]) ?? [];
  const status = useBuilderStore((s) => s.sectionStatus[sectionKey]) ?? "not_started";
  const addListItem = useBuilderStore((s) => s.addListItem);
  const updateListItem = useBuilderStore((s) => s.updateListItem);
  const removeListItem = useBuilderStore((s) => s.removeListItem);
  const { focusIndex, focusNew } = useFocusNewIndex();
  const { available: aiAvailable, markLimited: markAiLimited } = useAiAvailable();
  const [optimizingIndex, setOptimizingIndex] = useState<number | null>(null);
  /** Each entry's last AI rewrite, offered for undo until its bullets change. */
  const [rewrites, setRewrites] = useState<Record<number, { original: string[]; rewritten: string[] }>>({});
  const forgetRewrite = (index: number) =>
    setRewrites((current) => {
      if (!(index in current)) return current;
      const next = { ...current };
      delete next[index];
      return next;
    });
  const [suggestIndex, setSuggestIndex] = useState<number | null>(null);
  /** Built-in points only, because the AI choice was cancelled. */
  const [suggestLibraryOnly, setSuggestLibraryOnly] = useState(false);
  /** Which bullet row to focus after "+ Add bullet" (entry index + bullet index). */
  const [focusBullet, setFocusBullet] = useState<{ entry: number; bullet: number } | null>(null);
  const { touch, errorFor } = useTouchedFields();

  const skipped = status === "skipped";

  function setBullets(index: number, bullets: string[]) {
    updateListItem(sectionKey, index, { bullets });
  }

  /** Fills the first blank bullet row before appending, so a fresh entry's
   * empty starter row doesn't sit above the added points. Reads the store
   * directly because "Add all" calls this several times in one tick. */
  function addSuggestedBullet(index: number, bullet: string) {
    const current = useBuilderStore.getState().sections[sectionKey]?.[index]?.bullets ?? [];
    const blank = current.findIndex((b) => !b.trim());
    const next = [...current];
    if (blank === -1) next.push(bullet);
    else next[blank] = bullet;
    setBullets(index, next);
  }

  const closeSuggestions = useCallback(() => setSuggestIndex(null), []);

  async function handleOptimize(index: number, exp: Experience) {
    const bullets = exp.bullets.map((b) => b.trim()).filter(Boolean);
    if (bullets.length === 0) return;
    if (!(await ensureAiSource())) return;
    setOptimizingIndex(index);
    try {
      const optimized = await optimizeExperienceBullets({ role: exp.role, company: exp.company, bullets });
      const grounded = groundBulletsRewrite(bullets, optimized, [exp.role, exp.company]);
      if (grounded.bullets === null) {
        showToast(rejectedRewriteMessage(grounded.claims));
        return;
      }
      if (grounded.kept > 0) showToast(partialRewriteMessage(grounded.claims, grounded.kept));
      setBullets(index, grounded.bullets);
      setRewrites((current) => ({ ...current, [index]: { original: exp.bullets, rewritten: grounded.bullets! } }));
    } catch (err) {
      if (err instanceof AiLimitError) markAiLimited();
      showToast(err instanceof Error ? err.message : AI_MESSAGES.unavailable);
    } finally {
      setOptimizingIndex(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <SectionFormHeader title={title} help={help} />
      {skipped ? (
        <SkippedNotice label={title} sectionKey={sectionKey} />
      ) : (
        <>
      <div className="flex flex-col gap-3">
        {items.map((exp, i) => {
          const errors = getExperienceErrors(exp);
          const companyError = errorFor(`${i}.company`, errors.company);
          const roleError = errorFor(`${i}.role`, errors.role);
          const endError = errorFor(`${i}.endDate`, errors.endDate);
          const hasStart = Boolean(exp.startDate);
          const present = hasStart && isCurrentExperience(exp);
          const showPresentCheckbox = !exp.endDate;
          const undo = rewrites[i] && sameBullets(rewrites[i].rewritten, exp.bullets) ? rewrites[i] : null;
          return (
          <ItemCard
            key={i}
            autoFocus={i === focusIndex}
            onRemove={() => {
              // Later entries move up a place, so their undo can't follow.
              setRewrites({});
              removeListItem(sectionKey, i);
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldGroup label="Company / organization" htmlFor={`${sectionKey}-${i}-company`} required error={companyError}>
                <TextInput
                  id={`${sectionKey}-${i}-company`}
                  value={exp.company}
                  onChange={(e) => updateListItem(sectionKey, i, { company: e.target.value })}
                  onBlur={touch(`${i}.company`)}
                  placeholder="Acme Corp"
                  maxLength={MAX_FIELD_LENGTH}
                  invalid={Boolean(companyError)}
                />
              </FieldGroup>
              <FieldGroup label="Role / title" htmlFor={`${sectionKey}-${i}-role`} required error={roleError}>
                <SuggestInput
                  id={`${sectionKey}-${i}-role`}
                  value={exp.role}
                  onChange={(value) => updateListItem(sectionKey, i, { role: value })}
                  onBlur={touch(`${i}.role`)}
                  placeholder="Software Engineer, Pharmacist, Architect…"
                  maxLength={MAX_FIELD_LENGTH}
                  invalid={Boolean(roleError)}
                  suggestions={ROLE_CATALOG}
                  suggestionLabel="Suggested roles"
                />
              </FieldGroup>
              <div className="sm:col-span-2">
                <FieldGroup label="Location (optional)" htmlFor={`${sectionKey}-${i}-location`}>
                  <TextInput
                    id={`${sectionKey}-${i}-location`}
                    value={exp.location ?? ""}
                    onChange={(e) => updateListItem(sectionKey, i, { location: e.target.value || undefined })}
                    placeholder="Bengaluru, India"
                    maxLength={MAX_FIELD_LENGTH}
                  />
                </FieldGroup>
              </div>
              <div className="grid grid-cols-1 items-start gap-x-3 gap-y-2 sm:col-span-2 md:grid-cols-2">
                <FieldGroup label="Start date" htmlFor={`${sectionKey}-${i}-start`} warning={futureStartWarning(exp.startDate ?? "")}>
                  <MonthInput
                    id={`${sectionKey}-${i}-start`}
                    value={exp.startDate}
                    className="w-full min-w-0 md:min-w-[14rem]"
                    onValueChange={(startDate) => {
                      updateListItem(
                        sectionKey,
                        i,
                        startDate ? { startDate } : { startDate: "", endDate: undefined, current: false },
                      );
                    }}
                    onBlur={touch(`${i}.startDate`)}
                  />
                </FieldGroup>
                <FieldGroup
                  label="End date"
                  htmlFor={`${sectionKey}-${i}-end`}
                  error={present ? undefined : endError}
                  labelRight={
                    showPresentCheckbox ? (
                      <label
                        htmlFor={`${sectionKey}-${i}-present`}
                        className={`flex items-center gap-2 text-[12.5px] font-medium whitespace-nowrap text-[var(--color-ink-soft)] ${
                          hasStart ? "cursor-pointer" : "cursor-not-allowed opacity-60"
                        }`}
                      >
                        <input
                          id={`${sectionKey}-${i}-present`}
                          type="checkbox"
                          checked={present}
                          disabled={!hasStart}
                          onChange={(e) =>
                            updateListItem(
                              sectionKey,
                              i,
                              e.target.checked ? { current: true, endDate: undefined } : { current: false },
                            )
                          }
                          className="h-3.5 w-3.5 accent-[var(--color-accent)] disabled:cursor-not-allowed"
                        />
                        {PRESENT_LABEL}
                      </label>
                    ) : null
                  }
                >
                  {present ? (
                    <TextInput id={`${sectionKey}-${i}-end`} value={PRESENT_LABEL} readOnly className="w-full min-w-0 md:min-w-[14rem]" />
                  ) : (
                    <MonthInput
                      id={`${sectionKey}-${i}-end`}
                      value={exp.endDate ?? ""}
                      disabled={!hasStart}
                      className="w-full min-w-0 md:min-w-[14rem]"
                      onValueChange={(endDate) =>
                        updateListItem(sectionKey, i, { endDate: endDate || undefined, current: false })
                      }
                      onBlur={touch(`${i}.endDate`)}
                      invalid={Boolean(endError)}
                    />
                  )}
                </FieldGroup>
              </div>
            </div>

            <div className="border-t border-[var(--color-border)] pt-3">
              <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <p className="text-[12px] font-medium tracking-wide text-[var(--color-ink-soft)]">
                  What did you do? (one bullet each)
                </p>
                <CopyBulletsButton bullets={exp.bullets} />
              </div>
              <div className="flex flex-col gap-2">
                {exp.bullets.map((bullet, bi) => {
                  const bulletError = errorFor(`${i}.bullet.${bi}`, errors.bullets[bi]);
                  return (
                  <div key={bi}>
                    <div className="flex items-start gap-2">
                      <BulletTextArea
                        value={bullet}
                        onChange={(nextValue) => {
                          forgetRewrite(i);
                          const next = [...exp.bullets];
                          next[bi] = nextValue;
                          setBullets(i, next);
                        }}
                        onBlur={touch(`${i}.bullet.${bi}`)}
                        placeholder="Shipped a feature that increased signups by 12%"
                        maxLength={MAX_BULLET_LENGTH}
                        invalid={Boolean(bulletError)}
                        aria-label={`Bullet ${bi + 1}`}
                        autoFocus={focusBullet?.entry === i && focusBullet.bullet === bi}
                      />
                      <DeleteIconButton
                        onClick={() => setBullets(i, exp.bullets.filter((_, idx) => idx !== bi))}
                        aria-label="Remove bullet"
                        className="mt-0.5 h-9 w-9 shrink-0 md:h-8 md:w-8"
                      />
                    </div>
                    {bulletError ? (
                      <p role="alert" className="mt-1 text-[11.5px] text-red-600">
                        {bulletError}
                      </p>
                    ) : null}
                  </div>
                  );
                })}
              </div>
              {undo ? (
                <div className="mt-2">
                  <AiRewriteUndo
                    original={undo.original}
                    onUndo={() => {
                      forgetRewrite(i);
                      setBullets(i, undo.original);
                    }}
                  />
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setFocusBullet({ entry: i, bullet: exp.bullets.length });
                    setBullets(i, [...exp.bullets, ""]);
                  }}
                  className="text-[12px] font-medium text-[var(--color-accent)] transition-opacity hover:opacity-80"
                >
                  + Add bullet
                </button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!exp.role.trim()}
                  title={exp.role.trim() ? undefined : "Enter a role or title first"}
                  onClick={async () => {
                    // Built-in points need no AI, so the modal opens either way.
                    setSuggestLibraryOnly(!(await ensureAiSource()));
                    setSuggestIndex(i);
                  }}
                >
                  ✨ Suggest points
                </Button>
                {aiAvailable && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={optimizingIndex === i || exp.bullets.every((b) => !b.trim())}
                      onClick={() => handleOptimize(i, exp)}
                    >
                      {optimizingIndex === i ? "Optimizing…" : "✨ Make ATS-friendly"}
                    </Button>
                    <AiSettingsLink />
                  </>
                )}
              </div>
              {!aiAvailable && <AiLimitNotice />}
            </div>
          </ItemCard>
          );
        })}
      </div>

      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        onClick={() => {
          focusNew(items.length);
          addListItem(sectionKey, EMPTY);
        }}
      >
        + Add {sectionKey === "experience" ? "experience" : "role"}
      </Button>
      {suggestIndex !== null && items[suggestIndex] ? (
        <BulletSuggestionsModal
          key={`${suggestIndex}-${items[suggestIndex].role}`}
          role={items[suggestIndex].role.trim()}
          company={items[suggestIndex].company.trim()}
          bullets={items[suggestIndex].bullets}
          aiAvailable={aiAvailable && !suggestLibraryOnly}
          onAdd={(bullet) => addSuggestedBullet(suggestIndex, bullet)}
          onAiLimited={markAiLimited}
          onClose={closeSuggestions}
        />
      ) : null}
        </>
      )}
    </div>
  );
}
