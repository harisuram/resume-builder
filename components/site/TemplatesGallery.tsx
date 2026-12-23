"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { TEMPLATES, type LayoutKind, type TemplateTheme } from "@/components/templates/shared/theme";
import { COUNTRY_REGIONS } from "@/components/templates/shared/countryTemplates";
import { TemplateGrid } from "./TemplateGrid";

type LayoutFilter = "all" | LayoutKind;

const FILTERS: { id: LayoutFilter; label: string; short: string }[] = [
  { id: "all", label: "All", short: "All" },
  { id: "single", label: "Single column", short: "Single" },
  { id: "sidebar", label: "Sidebar", short: "Sidebar" },
  { id: "asymmetric", label: "Two column", short: "Two-col" },
  { id: "labeled", label: "Labeled", short: "Labeled" },
];

/** "all", or a COUNTRY_REGIONS id. */
type CountryFilter = string;

function inCountry(templates: TemplateTheme[], country: CountryFilter) {
  if (country === "all") return templates;
  const ids = COUNTRY_REGIONS.find((region) => region.id === country)?.templateIds ?? [];
  return templates.filter((template) => ids.includes(template.id));
}

function inLayout(templates: TemplateTheme[], layout: LayoutFilter) {
  return layout === "all" ? templates : templates.filter((template) => template.layout === layout);
}

export function TemplatesGallery() {
  const [filter, setFilter] = useState<LayoutFilter>("all");
  const [country, setCountry] = useState<CountryFilter>("all");

  // The two filters narrow together: country first, so the layout counts
  // say what each layout pill would show for the chosen country.
  const forCountry = useMemo(() => inCountry(TEMPLATES, country), [country]);
  const visible = useMemo(() => inLayout(forCountry, filter), [forCountry, filter]);
  const region = COUNTRY_REGIONS.find((r) => r.id === country) ?? null;
  const layoutName = FILTERS.find((option) => option.id === filter)?.label.toLowerCase();

  return (
    <>
      <div className="mt-8 flex flex-col gap-3 sm:mt-10 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
            {visible.length} {visible.length === 1 ? "template" : "templates"}
          </p>
          <label className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-[var(--color-ink-soft)]">
            Country
            <select
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              className="min-w-0 max-w-[16rem] truncate rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] py-2 pl-3 pr-8 text-[12.5px] font-medium text-[var(--color-ink)] transition hover:border-[var(--color-accent)]/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
            >
              <option value="all">All countries</option>
              {COUNTRY_REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <Link
            href={region ? `/templates/by-country#${region.slug}` : "/templates/by-country"}
            className="text-[12.5px] font-medium text-[var(--color-accent)] hover:underline"
          >
            {region ? `Tips for ${region.label}` : "Templates by country"}
          </Link>
        </div>
        <div
          role="group"
          aria-label="Filter by layout"
          className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {FILTERS.map((option) => {
            const active = filter === option.id;
            const count = inLayout(forCountry, option.id).length;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                aria-label={`${option.label}, ${count} templates`}
                onClick={() => setFilter(option.id)}
                className={`shrink-0 rounded-full px-3 py-2 text-[12.5px] font-medium transition duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
                  active
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)] shadow-cta"
                    : "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]/35 hover:text-[var(--color-ink)]"
                }`}
              >
                <span className="sm:hidden">{option.short}</span>
                <span className="hidden sm:inline">{option.label}</span>
                <span className={`ml-1.5 tabular-nums ${active ? "text-[var(--color-accent-ink)]/80" : "text-[var(--color-ink-faint)]"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length > 0 ? (
        <TemplateGrid templates={visible} />
      ) : (
        <div className="mt-6 rounded-2xl border border-dashed border-[var(--color-border)] px-5 py-10 text-center text-[13.5px] text-[var(--color-ink-soft)]">
          No {layoutName} templates for {region?.label}.{" "}
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="font-medium text-[var(--color-accent)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            Show every layout
          </button>
        </div>
      )}

      <p className="mt-8 text-center text-[13px] text-[var(--color-ink-soft)] sm:mt-10">
        Tap a sheet for a closer look, or hit Use template to open it in the builder.
      </p>
    </>
  );
}
