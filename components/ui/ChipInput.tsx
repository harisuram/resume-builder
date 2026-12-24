"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { filterCatalog } from "@/lib/catalogs";
import { DeleteIconButton } from "./DeleteIconButton";
import { SuggestionList } from "./SuggestionList";

const PHONE_MEDIA = "(max-width: 767px)";

function subscribePhone(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(PHONE_MEDIA);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function isPhone() {
  return typeof window.matchMedia === "function" && window.matchMedia(PHONE_MEDIA).matches;
}

export function ChipInput({
  values,
  onChange,
  placeholder,
  maxLength,
  itemLabel = "item",
  suggestions,
  taken,
  takenMessage,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  maxLength?: number;
  itemLabel?: string;
  /** Optional catalog. Already-selected values are hidden; the user can still
   * type anything and press Enter. */
  suggestions?: string[];
  /** Values that live elsewhere (another skill group) and so can't be added
   * here either: they're rejected with `takenMessage` and kept out of the
   * suggestions. */
  taken?: string[];
  takenMessage?: string;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | undefined>();
  // Not an error: the value is on the list, so the box is just cleared.
  const [notice, setNotice] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<number | null>(null);
  const listboxId = useId();
  // Phones get the Add pill instead of a hardware Enter key, so the
  // "…, press Enter" hint is dropped from the placeholder there.
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const shownPlaceholder = phone ? placeholder?.replace(/,\s*press Enter\.?$/i, "") : placeholder;

  const matches = useMemo(
    () => (suggestions ? filterCatalog(suggestions, draft, taken ? [...values, ...taken] : values) : []),
    [suggestions, draft, values, taken],
  );
  const showList = Boolean(suggestions) && open && matches.length > 0;

  function add(value: string) {
    const next = value.trim();
    setNotice(undefined);
    if (!next) {
      setDraft("");
      setError(undefined);
      return;
    }
    if (maxLength && next.length > maxLength) {
      setError(`Keep it under ${maxLength} characters.`);
      return;
    }
    if (values.some((existing) => existing.toLowerCase() === next.toLowerCase())) {
      // Already there: say so and clear the box, rather than leaving the
      // duplicate typed in it as an error to delete by hand.
      setDraft("");
      setError(undefined);
      setHighlight(null);
      setNotice("Already added");
      return;
    }
    if (taken?.some((existing) => existing.toLowerCase() === next.toLowerCase())) {
      setError(takenMessage ?? `That ${itemLabel} is already on the list.`);
      return;
    }
    onChange([...values, next]);
    setDraft("");
    setError(undefined);
    setHighlight(null);
  }

  function commitDraft() {
    add(draft);
  }

  function commitFromKeys() {
    if (highlight !== null && matches[highlight]) {
      add(matches[highlight]);
      return;
    }
    commitDraft();
  }

  return (
    <div>
      <div className={`relative ${showList ? "z-50" : ""}`}>
        <div
          data-field-control=""
          className={`rounded-lg border bg-[var(--color-surface)] p-2 transition duration-150 ease-out focus-within:ring-2 ${
            error
              ? "border-red-500 focus-within:border-red-500 focus-within:ring-red-500/20"
              : "border-[var(--color-border)] focus-within:border-[var(--color-accent)] focus-within:ring-[var(--color-accent)]/15"
          }`}
        >
          <div className="flex flex-wrap gap-1.5">
            {values.map((value, i) => (
              <span
                key={i}
                className="group flex items-center gap-1 rounded-full bg-[var(--color-accent-tint)] px-2 py-0.5 text-[12px] text-[var(--color-accent)] transition-colors"
              >
                {value}
                <DeleteIconButton
                  icon="close"
                  onClick={() => onChange(values.filter((_, idx) => idx !== i))}
                  aria-label={`Remove ${value}`}
                  className="h-5 w-5 rounded-full text-[var(--color-accent)] hover:bg-[var(--color-accent)]/15 hover:text-[var(--color-accent)]"
                  iconClassName="h-3 w-3"
                />
              </span>
            ))}
            {/* The input sizes to what's typed on phones (via the hidden
                mirror), so the Add pill sits right after the text. */}
            <span className={`grid min-w-0 flex-1 sm:min-w-[8ch] ${draft.trim() ? "max-md:max-w-full max-md:flex-none" : ""}`}>
            <span
              data-value={draft || " "}
              className="invisible col-start-1 row-start-1 h-0 overflow-hidden whitespace-pre px-1 text-[13.5px] after:content-[attr(data-value)]"
              aria-hidden="true"
            />
            <input
              size={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setHighlight(null);
                setOpen(true);
                if (error) setError(undefined);
                if (notice) setNotice(undefined);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && matches.length > 0) {
                  e.preventDefault();
                  setOpen(true);
                  setHighlight((current) => {
                    if (current === null) return 0;
                    return Math.min(matches.length - 1, current + 1);
                  });
                } else if (e.key === "ArrowUp" && matches.length > 0) {
                  e.preventDefault();
                  setHighlight((current) => {
                    if (current === null) return matches.length - 1;
                    return Math.max(0, current - 1);
                  });
                } else if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  commitFromKeys();
                } else if (e.key === "Escape") {
                  setOpen(false);
                  setHighlight(null);
                } else if (e.key === "Backspace" && draft === "" && values.length > 0) {
                  onChange(values.slice(0, -1));
                  setError(undefined);
                }
              }}
              onBlur={() => {
                setOpen(false);
                setHighlight(null);
                commitDraft();
              }}
              placeholder={shownPlaceholder}
              aria-label={shownPlaceholder}
              aria-invalid={Boolean(error) || undefined}
              aria-expanded={showList || undefined}
              aria-controls={showList ? listboxId : undefined}
              aria-autocomplete={suggestions ? "list" : undefined}
              role={suggestions ? "combobox" : undefined}
              maxLength={maxLength}
              className="col-start-1 row-start-1 w-full min-w-0 bg-transparent px-1 py-0.5 text-[13.5px] text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-faint)] sm:min-w-[8ch]"
            />
            </span>
            {/* Phones have no obvious Enter for this, so a faint Add pill
                shows up once something is typed. Pointer-down is held so
                the input keeps focus and the keyboard stays open. */}
            {draft.trim() ? (
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={commitFromKeys}
                aria-label={`Add ${itemLabel}`}
                className="animate-pop-in flex shrink-0 items-center gap-1 self-center whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--color-ink)_5%,transparent)] px-2 py-0.5 text-[12px] text-[var(--color-ink-faint)] transition duration-150 active:scale-95 active:text-[var(--color-ink-soft)] md:hidden"
              >
                Add
              </button>
            ) : null}
          </div>
        </div>
        {showList && (
          <SuggestionList
            id={listboxId}
            items={matches}
            highlight={highlight}
            onHighlight={setHighlight}
            onSelect={add}
            label={`Suggested ${itemLabel}s`}
          />
        )}
      </div>
      {/* One line kept for the message, so it appearing on blur doesn't
          move what's below out from under a click. */}
      <div className="mt-1 min-h-[1.5em] text-[11.5px] leading-[1.5]">
        {error ? (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        ) : (
          <p role="status" className="text-[var(--color-ink-soft)]">
            {notice}
          </p>
        )}
      </div>
    </div>
  );
}
