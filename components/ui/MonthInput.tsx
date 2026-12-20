"use client";

import { useState, type InputHTMLAttributes } from "react";
import { isYearOnly } from "@/lib/date";
import { TextInput } from "./Field";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  invalid?: boolean;
};

/** A month picker that also holds a bare year ("2018"). An imported resume
 * that gives only a year keeps it, instead of gaining a month nobody wrote —
 * and `<input type="month">` can't show a year on its own. "Add month"
 * switches to the month picker, starting from January of that year. */
export function MonthInput({ value, onValueChange, className = "", disabled, ...props }: Props) {
  // Typing a year is only saved once it's four digits (or cleared).
  const [draft, setDraft] = useState<string | null>(null);
  const [focusMonth, setFocusMonth] = useState(false);

  if (!isYearOnly(value) && draft === null) {
    return (
      <TextInput
        {...props}
        type="month"
        value={value}
        disabled={disabled}
        className={className}
        autoFocus={focusMonth || props.autoFocus}
        onChange={(e) => onValueChange(e.target.value)}
      />
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <TextInput
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        placeholder="YYYY"
        value={draft ?? value}
        disabled={disabled}
        className={`${className} tabular-nums`}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, 4);
          if (next.length === 4 || next === "") {
            setDraft(next === "" ? "" : null);
            onValueChange(next);
          } else {
            setDraft(next);
          }
        }}
        onBlur={(e) => {
          // A half-typed year isn't saved; show the saved value again.
          if (draft !== null && draft !== "") setDraft(null);
          if (draft === "") setDraft(null);
          props.onBlur?.(e);
        }}
      />
      <button
        type="button"
        disabled={disabled || !isYearOnly(value)}
        onClick={() => {
          setDraft(null);
          setFocusMonth(true);
          onValueChange(`${value}-01`);
        }}
        className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[12px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-accent-tint)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:opacity-50"
      >
        Add month
      </button>
    </div>
  );
}
