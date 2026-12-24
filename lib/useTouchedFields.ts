"use client";

import { useCallback, useState } from "react";
import { useFieldAttention } from "./fieldAttention";

/** Blur-driven "has the user left this field" flags, keyed by a string so
 * list sections can use `"${index}.company"` without a typed union per form.
 * Once errors are revealed (after an import, or from the download warning)
 * every field shows its error without being left first. */
export function useTouchedFields() {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const revealed = useFieldAttention((s) => s.revealed);

  const touch = useCallback((field: string) => {
    return () => setTouched((current) => (current[field] ? current : { ...current, [field]: true }));
  }, []);

  const errorFor = useCallback(
    (field: string, message?: string) => (touched[field] || revealed ? message : undefined),
    [touched, revealed],
  );

  return { touch, errorFor };
}
